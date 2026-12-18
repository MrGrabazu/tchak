import { describe, expect, it } from 'vitest';
import { createPattern, setHit } from './project';
import { liveHitOffset, placeLiveHit, recordHit, ticksToMs } from './record';
import { PPQ } from './time';

const BAR = 4 * PPQ; // one bar of 4/4
const SIXTEENTH = PPQ / 4;

describe('placeLiveHit', () => {
  it('snaps a hit to the nearest grid cell', () => {
    expect(placeLiveHit(PPQ + 50, BAR, 4, 1)).toEqual({ pass: 0, tick: PPQ });
    expect(placeLiveHit(PPQ + 200, BAR, 4, 1)).toEqual({ pass: 0, tick: PPQ + SIXTEENTH });
  });

  it('keeps part of the feel with a partial strength', () => {
    expect(placeLiveHit(PPQ + 40, BAR, 4, 0.5)).toEqual({ pass: 0, tick: PPQ + 20 });
    expect(placeLiveHit(PPQ + 40, BAR, 4, 0)).toEqual({ pass: 0, tick: PPQ + 40 });
  });

  it('counts the passes of the loop', () => {
    expect(placeLiveHit(2 * BAR + PPQ, BAR, 4, 1)).toEqual({ pass: 2, tick: PPQ });
  });

  it('puts an early downbeat on beat 1 of the next pass', () => {
    expect(placeLiveHit(BAR - 30, BAR, 4, 1)).toEqual({ pass: 1, tick: 0 });
  });

  it('puts a downbeat played at the very end of the count-in on beat 1', () => {
    expect(placeLiveHit(-30, BAR, 4, 1)).toEqual({ pass: 0, tick: 0 });
  });

  it('ignores hits during the count-in', () => {
    expect(placeLiveHit(-PPQ, BAR, 4, 1)).toBeNull();
  });

  it('works with triplets', () => {
    expect(placeLiveHit(PPQ / 3 + 10, BAR, 3, 1)).toEqual({ pass: 0, tick: PPQ / 3 });
  });
});

describe('liveHitOffset', () => {
  it('is negative for an early hit and positive for a late one', () => {
    expect(liveHitOffset(PPQ - 30, 4)).toBe(-30);
    expect(liveHitOffset(PPQ + 50, 4)).toBe(50);
    expect(liveHitOffset(PPQ, 4)).toBe(0);
  });

  it('ignores the quantize strength and the passes', () => {
    expect(liveHitOffset(3 * BAR + SIXTEENTH + 12, 4)).toBe(12);
  });

  it('measures an early downbeat at the end of the count-in', () => {
    expect(liveHitOffset(-20, 4)).toBe(-20);
  });

  it('follows the grid', () => {
    expect(liveHitOffset(PPQ / 3 + 10, 3)).toBe(10);
  });
});

describe('ticksToMs', () => {
  it('converts at the tempo', () => {
    // 120 quarter notes per minute: a quarter note lasts 500 ms.
    expect(ticksToMs(PPQ, 120)).toBeCloseTo(500);
    expect(ticksToMs(-PPQ / 10, 120)).toBeCloseTo(-50);
  });
});

describe('recordHit', () => {
  const pattern = [
    ['hh_closed', 0],
    ['hh_closed', PPQ],
    ['kick', 0],
  ].reduce(
    (p, [element, tick]) => setHit(p, element as string, tick as number, 'normal'),
    createPattern(),
  );

  it('adds to what is there (overdub)', () => {
    const next = recordHit(pattern, 'hh_closed', 2 * PPQ, 'accent', false);
    expect(next.hits.filter((h) => h.element === 'hh_closed')).toHaveLength(3);
  });

  it('replaces the element and keeps the others (replace)', () => {
    const next = recordHit(pattern, 'hh_closed', 2 * PPQ, 'accent', true);
    expect(next.hits).toEqual([
      { element: 'kick', tick: 0, velocity: 'normal' },
      { element: 'hh_closed', tick: 2 * PPQ, velocity: 'accent' },
    ]);
  });
});
