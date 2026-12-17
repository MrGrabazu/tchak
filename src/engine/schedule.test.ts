import { describe, expect, it } from 'vitest';
import { createPattern, createProject, PPQ, setHit } from '../model';
import { collectEvents } from './schedule';
import type { PlaybackSnapshot } from './types';

function snapshot(overrides: Partial<PlaybackSnapshot> = {}): PlaybackSnapshot {
  const project = createProject();
  let pattern = createPattern({ bars: 1 });
  pattern = setHit(pattern, 'kick', 0, 'accent');
  pattern = setHit(pattern, 'snare', PPQ, 'normal');
  pattern = setHit(pattern, 'hh_closed', PPQ / 4, 'ghost');
  return {
    pattern,
    kit: project.kit,
    tempo: 120,
    swing: 0,
    swingUnit: 16,
    velocities: project.velocities,
    metronome: { enabled: false, clickEveryEighth: false },
    ...overrides,
  };
}

describe('collectEvents', () => {
  it('returns the hits in range with MIDI velocities', () => {
    const events = collectEvents(snapshot(), 0, 4 * PPQ);
    expect(events).toEqual([
      { kind: 'hit', tick: 0, element: 'kick', velocity: 120 },
      { kind: 'hit', tick: PPQ / 4, element: 'hh_closed', velocity: 40 },
      { kind: 'hit', tick: PPQ, element: 'snare', velocity: 90 },
    ]);
  });

  it('treats "from" as inclusive and "to" as exclusive', () => {
    expect(collectEvents(snapshot(), PPQ, PPQ + 1).map((e) => e.tick)).toEqual([PPQ]);
    expect(collectEvents(snapshot(), 0, PPQ).map((e) => e.tick)).toEqual([0, PPQ / 4]);
  });

  it('loops the pattern', () => {
    const bar = 4 * PPQ;
    const ticks = collectEvents(snapshot(), bar, 2 * bar).map((e) => e.tick);
    expect(ticks).toEqual([bar, bar + PPQ / 4, bar + PPQ]);
  });

  it('handles a window spanning the loop point', () => {
    const bar = 4 * PPQ;
    const ticks = collectEvents(snapshot(), bar - 10, bar + 10).map((e) => e.tick);
    expect(ticks).toEqual([bar]);
  });

  it('adds metronome clicks when enabled', () => {
    const metronome = { enabled: true, clickEveryEighth: false };
    const clicks = collectEvents(snapshot({ metronome }), 0, 4 * PPQ).filter(
      (e) => e.kind === 'click',
    );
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
    s.pattern = setHit(s.pattern, 'cowbell', 0, 'normal');
    expect(collectEvents(s, 0, 1).map((e) => e.kind === 'hit' && e.element)).toEqual(['kick']);
  });

  it('returns nothing for an empty window', () => {
    expect(collectEvents(snapshot(), 100, 100)).toEqual([]);
  });
});
