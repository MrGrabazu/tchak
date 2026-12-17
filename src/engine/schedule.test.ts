import { describe, expect, it } from 'vitest';
import { createPattern, createProject, PPQ, setHit, type Pattern } from '../model';
import {
  collectEvents,
  countInBeat,
  countInEvents,
  countInLength,
  isAudible,
  layout,
  locate,
} from './schedule';
import type { PlaybackSnapshot } from './types';

const BAR = 4 * PPQ;

function groove(): Pattern {
  let pattern = createPattern({ bars: 1 });
  pattern = setHit(pattern, 'kick', 0, 'accent');
  pattern = setHit(pattern, 'snare', PPQ, 'normal');
  pattern = setHit(pattern, 'hh_closed', PPQ / 4, 'ghost');
  return pattern;
}

function snapshot(overrides: Partial<PlaybackSnapshot> = {}): PlaybackSnapshot {
  const project = createProject();
  return {
    sequence: [{ pattern: groove(), repeat: 1 }],
    loop: true,
    kit: project.kit,
    tempo: 120,
    swing: 0,
    swingUnit: 16,
    velocities: project.velocities,
    metronome: { enabled: false, clickEveryEighth: false },
    muted: [],
    solo: [],
    ...overrides,
  };
}

const hitTicks = (s: PlaybackSnapshot, from: number, to: number) =>
  collectEvents(s, from, to).map((e) => e.tick);

describe('count-in', () => {
  it('lasts whole bars of the first pattern', () => {
    expect(countInLength(snapshot(), 1)).toBe(BAR);
    expect(countInLength(snapshot(), 0)).toBe(0);
    const sixEight = { pattern: createPattern({ timeSignature: [6, 8] }), repeat: 1 };
    expect(countInLength(snapshot({ sequence: [sixEight] }), 2)).toBe(2 * 3 * PPQ);
  });

  it('clicks every beat before tick 0, even with the metronome off', () => {
    expect(countInEvents(snapshot(), 1, -BAR, 0)).toEqual([
      { kind: 'click', tick: -BAR, level: 'strong' },
      { kind: 'click', tick: -3 * PPQ, level: 'weak' },
      { kind: 'click', tick: -2 * PPQ, level: 'weak' },
      { kind: 'click', tick: -PPQ, level: 'weak' },
    ]);
  });

  it('returns only the clicks in range', () => {
    expect(countInEvents(snapshot(), 1, -2 * PPQ, 0).map((e) => e.tick)).toEqual([-2 * PPQ, -PPQ]);
  });

  it('tells which beat is being counted', () => {
    const s = snapshot();
    expect(countInBeat(s, 1, -BAR)).toEqual({ beat: 1, beats: 4 });
    expect(countInBeat(s, 1, -10)).toEqual({ beat: 4, beats: 4 });
    expect(countInBeat(s, 1, 0)).toBeNull();
    expect(countInBeat(s, 1, -BAR - 1)).toBeNull();
  });
});

describe('collectEvents — one looping pattern', () => {
  it('returns the hits in range with MIDI velocities', () => {
    expect(collectEvents(snapshot(), 0, BAR)).toEqual([
      { kind: 'hit', tick: 0, element: 'kick', velocity: 120 },
      { kind: 'hit', tick: PPQ / 4, element: 'hh_closed', velocity: 40 },
      { kind: 'hit', tick: PPQ, element: 'snare', velocity: 90 },
    ]);
  });

  it('treats "from" as inclusive and "to" as exclusive', () => {
    expect(hitTicks(snapshot(), PPQ, PPQ + 1)).toEqual([PPQ]);
    expect(hitTicks(snapshot(), 0, PPQ)).toEqual([0, PPQ / 4]);
  });

  it('loops the pattern', () => {
    expect(hitTicks(snapshot(), BAR, 2 * BAR)).toEqual([BAR, BAR + PPQ / 4, BAR + PPQ]);
  });

  it('handles a window spanning the loop point', () => {
    expect(hitTicks(snapshot(), BAR - 10, BAR + 10)).toEqual([BAR]);
  });

  it('adds metronome clicks when enabled', () => {
    const metronome = { enabled: true, clickEveryEighth: false };
    const clicks = collectEvents(snapshot({ metronome }), 0, BAR).filter((e) => e.kind === 'click');
    expect(clicks.map((c) => c.tick)).toEqual([0, PPQ, 2 * PPQ, 3 * PPQ]);
  });

  it('swings hits but not clicks', () => {
    const metronome = { enabled: true, clickEveryEighth: false };
    const events = collectEvents(snapshot({ swing: 100, metronome }), 0, PPQ);
    const hh = events.find((e) => e.kind === 'hit' && e.element === 'hh_closed');
    expect(hh?.tick).toBeCloseTo(PPQ / 3);
    expect(events.filter((e) => e.kind === 'click').map((e) => e.tick)).toEqual([0]);
  });

  it('skips hits of elements not in the kit', () => {
    const s = snapshot();
    const item = s.sequence[0]!;
    item.pattern = setHit(item.pattern, 'cowbell', 0, 'normal');
    expect(collectEvents(s, 0, 1).map((e) => e.kind === 'hit' && e.element)).toEqual(['kick']);
  });

  it('returns nothing for an empty window or an empty sequence', () => {
    expect(collectEvents(snapshot(), 100, 100)).toEqual([]);
    expect(collectEvents(snapshot({ sequence: [] }), 0, BAR)).toEqual([]);
  });
});

describe('collectEvents — song', () => {
  const verse = groove();
  let fill = createPattern({ bars: 1, timeSignature: [3, 4] });
  fill = setHit(fill, 'tom_floor', 0, 'normal');
  const song = (loop: boolean) =>
    snapshot({
      sequence: [
        { pattern: verse, repeat: 2 },
        { pattern: fill, repeat: 1 },
      ],
      loop,
    });

  it('lays out repeats and patterns of different lengths', () => {
    const { occurrences, total } = layout(song(false));
    expect(occurrences.map((o) => [o.sectionIndex, o.repeatIndex, o.start])).toEqual([
      [0, 0, 0],
      [0, 1, BAR],
      [1, 0, 2 * BAR],
    ]);
    expect(total).toBe(2 * BAR + 3 * PPQ);
  });

  it('plays the sections in order', () => {
    const kicksAndToms = collectEvents(song(false), 0, 3 * BAR)
      .filter((e) => e.kind === 'hit' && (e.element === 'kick' || e.element === 'tom_floor'))
      .map((e) => e.tick);
    expect(kicksAndToms).toEqual([0, BAR, 2 * BAR]);
  });

  it('stops at the end when not looping', () => {
    const total = layout(song(false)).total;
    expect(collectEvents(song(false), total, total + BAR)).toEqual([]);
  });

  it('starts again at the end when looping', () => {
    const total = layout(song(true)).total;
    expect(hitTicks(song(true), total, total + 1)).toEqual([total]);
  });

  it('follows each pattern’s own meter for the metronome', () => {
    const metronome = { enabled: true, clickEveryEighth: false };
    const s = { ...song(false), metronome };
    const clicks = collectEvents(s, 2 * BAR, 3 * BAR).filter((e) => e.kind === 'click');
    expect(clicks.map((c) => c.tick - 2 * BAR)).toEqual([0, PPQ, 2 * PPQ]);
  });
});

describe('mute and solo', () => {
  it('silences muted elements', () => {
    const s = snapshot({ muted: ['hh_closed'] });
    expect(collectEvents(s, 0, BAR).map((e) => e.kind === 'hit' && e.element)).toEqual([
      'kick',
      'snare',
    ]);
  });

  it('plays only soloed elements, whatever is muted', () => {
    const s = snapshot({ solo: ['snare'], muted: ['snare'] });
    expect(collectEvents(s, 0, BAR).map((e) => e.kind === 'hit' && e.element)).toEqual(['snare']);
  });

  it('never silences the metronome', () => {
    const metronome = { enabled: true, clickEveryEighth: false };
    const s = snapshot({ solo: ['snare'], metronome });
    expect(collectEvents(s, 0, BAR).filter((e) => e.kind === 'click')).toHaveLength(4);
  });

  it('isAudible', () => {
    expect(isAudible({ muted: [], solo: [] }, 'kick')).toBe(true);
    expect(isAudible({ muted: ['kick'], solo: [] }, 'kick')).toBe(false);
    expect(isAudible({ muted: [], solo: ['snare'] }, 'kick')).toBe(false);
  });
});

describe('locate', () => {
  const verse = groove();
  const chorus = createPattern({ bars: 2 });
  const s = (loop: boolean) =>
    snapshot({
      sequence: [
        { pattern: verse, repeat: 2 },
        { pattern: chorus, repeat: 1 },
      ],
      loop,
    });

  it('reports positions in the original pattern when playing a slice of it', () => {
    const slice = snapshot({ sequence: [{ pattern: verse, repeat: 1, offset: 2 * BAR }] });
    expect(locate(slice, PPQ)?.patternTick).toBe(2 * BAR + PPQ);
  });

  it('finds the section, repeat and position inside the pattern', () => {
    expect(locate(s(false), BAR + 100)).toEqual({
      sectionIndex: 0,
      repeatIndex: 1,
      patternId: verse.id,
      patternTick: 100,
    });
    expect(locate(s(false), 3 * BAR)).toMatchObject({ sectionIndex: 1, patternTick: BAR });
  });

  it('returns null past the end of a non-looping song', () => {
    expect(locate(s(false), 4 * BAR)).toBeNull();
  });

  it('wraps around when looping', () => {
    expect(locate(s(true), 4 * BAR + 10)).toMatchObject({ sectionIndex: 0, patternTick: 10 });
  });

  it('returns null before the start and for an empty sequence', () => {
    expect(locate(s(true), -1)).toBeNull();
    expect(locate(snapshot({ sequence: [] }), 0)).toBeNull();
  });
});
