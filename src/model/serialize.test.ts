import { describe, expect, it } from 'vitest';
import { DEFAULT_VELOCITIES } from './kit';
import { createProject, setHit } from './project';
import { FORMAT_VERSION, TchakFileError, parseProject, serializeProject } from './serialize';

/** A project as parsed JSON: the tests damage it freely, whatever its shape. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RawProject = Record<string, any>;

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

  describe('damaged content', () => {
    /** A valid file, with one change made to its project. */
    function damaged(change: (project: RawProject) => void) {
      const project = createProject();
      project.patterns[0] = setHit(project.patterns[0]!, 'kick', 0, 'normal');
      const data = JSON.parse(serializeProject(project));
      change(data.project);
      return JSON.stringify(data);
    }

    it.each<[string, (p: RawProject) => void]>([
      ['no pattern', (p) => (p.patterns = [])],
      ['a negative tempo', (p) => (p.tempo = -5)],
      ['an unknown time signature unit', (p) => (p.patterns[0].timeSignature = [4, 5])],
      ['zero bars', (p) => (p.patterns[0].bars = 0)],
      ['a grid that does not divide a beat', (p) => (p.patterns[0].gridDivision = 7)],
      ['a hit past the end of its pattern', (p) => (p.patterns[0].hits[0].tick = 999_999)],
      ['an unknown velocity', (p) => (p.patterns[0].hits[0].velocity = 'loud')],
      ['a MIDI note out of range', (p) => (p.kit[0].midiNote = 200)],
      ['a repeat of zero', (p) => (p.song[0].repeat = 0)],
      ['the same pattern id twice', (p) => p.patterns.push(p.patterns[0])],
      ['a swing over 100', (p) => (p.swing = 150)],
    ])('rejects %s', (_, change) => {
      expect(errorCode(damaged(change))).toBe('corrupt');
    });

    it('fills in missing optional settings', () => {
      const text = damaged((p) => {
        delete p.swing;
        delete p.swingUnit;
        delete p.velocities;
      });
      expect(parseProject(text)).toMatchObject({
        swing: 0,
        swingUnit: 16,
        velocities: DEFAULT_VELOCITIES,
      });
    });

    it('drops song sections whose pattern is missing', () => {
      const text = damaged((p) => p.song.push({ patternId: 'gone', repeat: 2 }));
      expect(parseProject(text).song).toHaveLength(1);
    });
  });
});
