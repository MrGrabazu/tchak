import { describe, expect, it } from 'vitest';
import { applySwing } from './swing';
import { PPQ } from './time';

const BAR = 4 * PPQ;
const SIXTEENTH = PPQ / 4;
const EIGHTH = PPQ / 2;

describe('applySwing', () => {
  it('does nothing at 0 %', () => {
    expect(applySwing(SIXTEENTH, 0, 16, BAR)).toBe(SIXTEENTH);
  });

  it('never moves notes on the beat', () => {
    expect(applySwing(0, 100, 16, BAR)).toBe(0);
    expect(applySwing(EIGHTH, 100, 16, BAR)).toBe(EIGHTH);
    expect(applySwing(PPQ, 100, 8, BAR)).toBe(PPQ);
  });

  it('moves the off-beat 16th to the last triplet third at 100 %', () => {
    expect(applySwing(SIXTEENTH, 100, 16, BAR)).toBeCloseTo((EIGHTH * 2) / 3);
  });

  it('moves the off-beat 8th to the last triplet third at 100 %', () => {
    expect(applySwing(EIGHTH, 100, 8, BAR)).toBeCloseTo((PPQ * 2) / 3);
  });

  it('moves halfway at 50 %', () => {
    const straight = EIGHTH;
    const triplet = (PPQ * 2) / 3;
    expect(applySwing(EIGHTH, 50, 8, BAR)).toBeCloseTo((straight + triplet) / 2);
  });

  it('keeps notes in order', () => {
    const ticks = [0, 60, 120, 240, 300, 420, 479];
    const swung = ticks.map((t) => applySwing(t, 80, 8, BAR));
    expect([...swung].sort((a, b) => a - b)).toEqual(swung);
  });

  it('leaves a pair cut by the end of the pattern straight', () => {
    const sevenEight = 7 * EIGHTH; // the last 8th has no partner
    const lastEighth = 6 * EIGHTH;
    expect(applySwing(lastEighth + 100, 100, 8, sevenEight)).toBe(lastEighth + 100);
  });
});
