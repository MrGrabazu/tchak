import { describe, expect, it } from 'vitest';
import { createProject } from './project';
import {
  addPattern,
  addSection,
  deletePattern,
  moveElement,
  moveItem,
  moveSection,
  removeSection,
  renamePattern,
  setElementVisible,
  setSectionRepeat,
  showAllElements,
  uniquePatternName,
} from './song';

function twoPatterns() {
  const project = addPattern(createProject(), 'Chorus');
  const [verse, chorus] = project.patterns;
  return { project, verse: verse!, chorus: chorus! };
}

describe('moveItem', () => {
  it('moves an item to the given index', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  });

  it('ignores invalid indexes', () => {
    expect(moveItem(['a', 'b'], 0, 5)).toEqual(['a', 'b']);
    expect(moveItem(['a', 'b'], -1, 0)).toEqual(['a', 'b']);
  });
});

describe('patterns', () => {
  it('adds a pattern shaped like another one', () => {
    const base = createProject();
    const like = { ...base.patterns[0]!, bars: 3, timeSignature: [6, 8] as const };
    const project = addPattern(base, 'Bridge', like);
    expect(project.patterns[1]).toMatchObject({
      name: 'Bridge',
      bars: 3,
      timeSignature: [6, 8],
      hits: [],
    });
  });

  it('renames a pattern, ignoring blank names', () => {
    const { project, chorus } = twoPatterns();
    expect(renamePattern(project, chorus.id, '  Refrain ').patterns[1]!.name).toBe('Refrain');
    expect(renamePattern(project, chorus.id, '   ')).toBe(project);
  });

  it('deletes a pattern and its song sections', () => {
    const { project, verse, chorus } = twoPatterns();
    const withSong = addSection(addSection(project, chorus.id), verse.id);
    const next = deletePattern(withSong, chorus.id);
    expect(next.patterns.map((p) => p.id)).toEqual([verse.id]);
    expect(next.song.map((s) => s.patternId)).toEqual([verse.id, verse.id]);
  });

  it('never deletes the last pattern', () => {
    const project = createProject();
    expect(deletePattern(project, project.patterns[0]!.id)).toBe(project);
  });

  it('finds an unused name', () => {
    const project = addPattern(createProject(), 'Pattern 2');
    expect(uniquePatternName(project, (n) => `Pattern ${n}`)).toBe('Pattern 3');
  });
});

describe('song', () => {
  it('adds sections at the end or at an index', () => {
    const { project, verse, chorus } = twoPatterns();
    let next = addSection(project, chorus.id);
    next = addSection(next, chorus.id, 0);
    expect(next.song.map((s) => s.patternId)).toEqual([chorus.id, verse.id, chorus.id]);
  });

  it('ignores an unknown pattern', () => {
    const project = createProject();
    expect(addSection(project, 'nope')).toBe(project);
  });

  it('removes and moves sections', () => {
    const { project, verse, chorus } = twoPatterns();
    let next = addSection(project, chorus.id); // [verse, chorus]
    next = moveSection(next, 1, 0);
    expect(next.song.map((s) => s.patternId)).toEqual([chorus.id, verse.id]);
    next = removeSection(next, 0);
    expect(next.song.map((s) => s.patternId)).toEqual([verse.id]);
    expect(removeSection(next, 7)).toBe(next);
  });

  it('clamps the number of repeats', () => {
    const project = createProject();
    expect(setSectionRepeat(project, 0, 4).song[0]!.repeat).toBe(4);
    expect(setSectionRepeat(project, 0, 0).song[0]!.repeat).toBe(1);
    expect(setSectionRepeat(project, 0, 500).song[0]!.repeat).toBe(64);
    expect(setSectionRepeat(project, 3, 2)).toBe(project);
  });
});

describe('kit rows', () => {
  it('hides and shows elements', () => {
    let project = setElementVisible(createProject(), 'ride_bell', false);
    project = setElementVisible(project, 'hh_pedal', false);
    expect(project.kit.filter((e) => !e.visible).map((e) => e.id)).toEqual([
      'ride_bell',
      'hh_pedal',
    ]);
    expect(showAllElements(project).kit.every((e) => e.visible)).toBe(true);
  });

  it('reorders elements', () => {
    const project = createProject();
    const last = project.kit.length - 1;
    const next = moveElement(project, last, 0);
    expect(next.kit[0]!.id).toBe('kick');
    expect(next.kit).toHaveLength(project.kit.length);
  });
});
