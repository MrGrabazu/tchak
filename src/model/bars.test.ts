import { describe, expect, it } from 'vitest';
import { barRange, clearRange, copyRange, pasteClip, slicePattern } from './bars';
import { createPattern, setHit } from './project';
import { PPQ } from './time';

const BAR = 4 * PPQ;

/** 4 bars of 4/4: kick on 1 of every bar, snare on 2 of bar 2 (index 1). */
function fourBars() {
  let p = createPattern({ bars: 4 });
  for (let b = 0; b < 4; b++) p = setHit(p, 'kick', b * BAR, 'normal');
  return setHit(p, 'snare', BAR + PPQ, 'accent');
}

describe('barRange', () => {
  it('spans whole bars, in any order, inside the pattern', () => {
    const p = fourBars();
    expect(barRange(p, 1, 2)).toEqual([BAR, 3 * BAR]);
    expect(barRange(p, 2, 1)).toEqual([BAR, 3 * BAR]);
    expect(barRange(p, 3, 9)).toEqual([3 * BAR, 4 * BAR]);
  });
});

describe('copy, clear and paste', () => {
  it('copies hits relative to the start', () => {
    expect(copyRange(fourBars(), BAR, 2 * BAR)).toEqual({
      length: BAR,
      hits: [
        { element: 'kick', tick: 0, velocity: 'normal' },
        { element: 'snare', tick: PPQ, velocity: 'accent' },
      ],
    });
  });

  it('clears a range', () => {
    const p = clearRange(fourBars(), BAR, 2 * BAR);
    expect(p.hits.map((h) => h.tick)).toEqual([0, 2 * BAR, 3 * BAR]);
  });

  it('pastes over what was there', () => {
    const p = fourBars();
    const pasted = pasteClip(p, copyRange(p, BAR, 2 * BAR), 3 * BAR);
    expect(pasted.hits.filter((h) => h.tick >= 3 * BAR)).toEqual([
      { element: 'kick', tick: 3 * BAR, velocity: 'normal' },
      { element: 'snare', tick: 3 * BAR + PPQ, velocity: 'accent' },
    ]);
    expect(pasted.hits).toHaveLength(6);
  });

  it('drops what goes past the end', () => {
    const p = fourBars();
    const twoBars = copyRange(p, 0, 2 * BAR);
    const pasted = pasteClip(p, twoBars, 3 * BAR);
    expect(pasted.hits.every((h) => h.tick < 4 * BAR)).toBe(true);
    expect(pasted.hits.filter((h) => h.tick >= 3 * BAR)).toHaveLength(1);
  });
});

describe('slicePattern', () => {
  it('keeps the selected bars only, from tick 0', () => {
    const slice = slicePattern(fourBars(), 1, 2);
    expect(slice.bars).toBe(2);
    expect(slice.hits.map((h) => h.tick)).toEqual([0, PPQ, BAR]);
  });
});
