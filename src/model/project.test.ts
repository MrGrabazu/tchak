import { describe, expect, it } from 'vitest';
import { BUILT_IN_ELEMENTS, DEFAULT_KIT, DEFAULT_VELOCITIES } from './kit';
import {
  createPattern,
  createProject,
  cycleHit,
  duplicatePattern,
  findHit,
  resizePattern,
  setHit,
  setHitVelocity,
  velocityToMidi,
} from './project';
import { PPQ } from './time';

describe('setHitVelocity', () => {
  const pattern = setHit(setHit(createPattern(), 'snare', PPQ, 'accent'), 'kick', 0, 'normal');

  it('turns a level into a raw MIDI velocity', () => {
    const next = setHitVelocity(pattern, 'snare', PPQ, 99.6);
    expect(findHit(next, 'snare', PPQ)?.velocity).toBe(100);
    expect(findHit(next, 'kick', 0)?.velocity).toBe('normal');
    expect(next.hits.map((h) => h.element)).toEqual(pattern.hits.map((h) => h.element));
  });

  it('keeps the velocity between 1 and 127', () => {
    expect(findHit(setHitVelocity(pattern, 'snare', PPQ, 300), 'snare', PPQ)?.velocity).toBe(127);
    expect(findHit(setHitVelocity(pattern, 'snare', PPQ, -4), 'snare', PPQ)?.velocity).toBe(1);
  });

  it('changes nothing without a hit, or with the same velocity', () => {
    expect(setHitVelocity(pattern, 'snare', 0, 64)).toBe(pattern);
    expect(setHitVelocity(pattern, 'snare', PPQ, Number.NaN)).toBe(pattern);
    const raw = setHitVelocity(pattern, 'snare', PPQ, 64);
    expect(setHitVelocity(raw, 'snare', PPQ, 64)).toBe(raw);
  });

  it('does not change the original pattern', () => {
    setHitVelocity(pattern, 'snare', PPQ, 10);
    expect(findHit(pattern, 'snare', PPQ)?.velocity).toBe('accent');
  });
});

describe('default kit', () => {
  it('uses the General MIDI notes from the design doc', () => {
    const notes = Object.fromEntries(DEFAULT_KIT.map((e) => [e.id, e.midiNote]));
    expect(notes).toEqual({
      kick: 36,
      snare: 38,
      rimshot: 37,
      hh_closed: 42,
      hh_pedal: 44,
      hh_open: 46,
      tom_high: 50,
      tom_mid: 47,
      tom_floor: 43,
      crash: 49,
      ride: 51,
      ride_bell: 53,
    });
  });

  it('has unique ids, notes and keys', () => {
    const unique = (xs: unknown[]) => new Set(xs).size === xs.length;
    expect(unique(DEFAULT_KIT.map((e) => e.id))).toBe(true);
    expect(unique(DEFAULT_KIT.map((e) => e.midiNote))).toBe(true);
    expect(unique(DEFAULT_KIT.map((e) => e.key))).toBe(true);
  });

  it('only contains built-in elements (translated by the UI)', () => {
    expect(DEFAULT_KIT.map((e) => e.id).sort()).toEqual([...BUILT_IN_ELEMENTS].sort());
    expect(DEFAULT_KIT.every((e) => e.name === undefined)).toBe(true);
  });
});

describe('hits', () => {
  it('places, replaces and removes a hit', () => {
    let p = createPattern();
    p = setHit(p, 'snare', PPQ, 'normal');
    expect(findHit(p, 'snare', PPQ)?.velocity).toBe('normal');
    p = setHit(p, 'snare', PPQ, 'accent');
    expect(p.hits).toHaveLength(1);
    expect(findHit(p, 'snare', PPQ)?.velocity).toBe('accent');
    p = setHit(p, 'snare', PPQ, null);
    expect(p.hits).toHaveLength(0);
  });

  it('does not mutate the original pattern', () => {
    const p = createPattern();
    setHit(p, 'kick', 0, 'normal');
    expect(p.hits).toHaveLength(0);
  });

  it('keeps hits sorted by position', () => {
    let p = createPattern();
    p = setHit(p, 'kick', 2 * PPQ, 'normal');
    p = setHit(p, 'kick', 0, 'normal');
    p = setHit(p, 'hh_closed', 0, 'normal');
    expect(p.hits.map((h) => [h.tick, h.element])).toEqual([
      [0, 'hh_closed'],
      [0, 'kick'],
      [2 * PPQ, 'kick'],
    ]);
  });

  it('rejects a hit outside the pattern', () => {
    const p = createPattern({ bars: 1 });
    expect(() => setHit(p, 'kick', 4 * PPQ, 'normal')).toThrow(RangeError);
    expect(() => setHit(p, 'kick', -1, 'normal')).toThrow(RangeError);
  });

  it('cycles on click: normal → accent → ghost → empty', () => {
    let p = createPattern();
    const seq = [];
    for (let i = 0; i < 4; i++) {
      p = cycleHit(p, 'snare', 0);
      seq.push(findHit(p, 'snare', 0)?.velocity ?? null);
    }
    expect(seq).toEqual(['normal', 'accent', 'ghost', null]);
  });

  it('accepts off-grid positions and mixed subdivisions', () => {
    let p = createPattern({ gridDivision: 4 });
    p = setHit(p, 'tom_high', 3 * PPQ + PPQ / 6, 'normal'); // sextuplet
    p = setHit(p, 'snare', 2 * PPQ + 13, 'ghost'); // played slightly late
    expect(p.hits).toHaveLength(2);
  });
});

describe('patterns', () => {
  it('drops hits past the end when shortened', () => {
    let p = createPattern({ bars: 2 });
    p = setHit(p, 'kick', 0, 'normal');
    p = setHit(p, 'kick', 5 * PPQ, 'normal');
    expect(resizePattern(p, 1).hits).toHaveLength(1);
  });

  it('duplicates a pattern right after the original', () => {
    const project = createProject();
    const first = project.patterns[0]!;
    const next = duplicatePattern(project, first.id);
    expect(next.patterns).toHaveLength(2);
    expect(next.patterns[1]!.name).toBe('Verse (copy)');
    expect(next.patterns[1]!.id).not.toBe(first.id);
  });

  it('uses the name given by the UI for the copy', () => {
    const project = createProject({ firstPatternName: 'Groove A' });
    const next = duplicatePattern(project, project.patterns[0]!.id, 'Groove A (alt)');
    expect(next.patterns[1]!.name).toBe('Groove A (alt)');
  });
});

describe('velocities', () => {
  it('converts levels and clamps raw values', () => {
    expect(velocityToMidi('ghost', DEFAULT_VELOCITIES)).toBe(40);
    expect(velocityToMidi('accent', DEFAULT_VELOCITIES)).toBe(120);
    expect(velocityToMidi(200, DEFAULT_VELOCITIES)).toBe(127);
    expect(velocityToMidi(0, DEFAULT_VELOCITIES)).toBe(1);
  });
});
