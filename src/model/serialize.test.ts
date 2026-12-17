import { describe, expect, it } from 'vitest';
import { createProject, setHit } from './project';
import { FORMAT_VERSION, TchakFileError, parseProject, serializeProject } from './serialize';

function errorCode(text: string) {
  try {
    parseProject(text);
  } catch (e) {
    return e instanceof TchakFileError ? e.code : 'unexpected error';
  }
  return 'no error';
}

describe('.tchak file', () => {
  it('round-trips without loss', () => {
    const project = createProject({ name: 'Demo' });
    project.patterns[0] = setHit(project.patterns[0]!, 'kick', 0, 'accent');
    expect(parseProject(serializeProject(project))).toEqual(project);
  });

  it('writes the format version', () => {
    const data = JSON.parse(serializeProject(createProject()));
    expect(data).toMatchObject({ app: 'tchak', format: FORMAT_VERSION });
  });

  it('rejects non-JSON content', () => {
    expect(errorCode('not json')).toBe('invalidJson');
  });

  it('rejects another kind of file', () => {
    expect(errorCode('{"hello": 1}')).toBe('notTchak');
  });

  it('rejects a newer format', () => {
    const text = JSON.stringify({ app: 'tchak', format: FORMAT_VERSION + 1, project: {} });
    expect(errorCode(text)).toBe('newerFormat');
  });

  it('rejects an incomplete project', () => {
    const text = JSON.stringify({ app: 'tchak', format: 1, project: { name: 'x' } });
    expect(errorCode(text)).toBe('corrupt');
  });
});
