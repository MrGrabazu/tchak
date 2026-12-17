import { describe, expect, it } from 'vitest';
import {
  PPQ,
  beatTicks,
  beatsPerBar,
  cellToTick,
  gridCells,
  gridStep,
  isCompound,
  patternLength,
  quantize,
  tickToCell,
  ticksPerBar,
} from './time';

describe('time signatures', () => {
  it('computes bar lengths', () => {
    expect(ticksPerBar([4, 4])).toBe(4 * PPQ);
    expect(ticksPerBar([3, 4])).toBe(3 * PPQ);
    expect(ticksPerBar([6, 8])).toBe(3 * PPQ);
    expect(ticksPerBar([7, 8])).toBe(3.5 * PPQ);
    expect(ticksPerBar([12, 8])).toBe(6 * PPQ);
  });

  it('detects compound meters', () => {
    expect(isCompound([6, 8])).toBe(true);
    expect(isCompound([12, 8])).toBe(true);
    expect(isCompound([3, 8])).toBe(false);
    expect(isCompound([7, 8])).toBe(false);
    expect(isCompound([4, 4])).toBe(false);
  });

  it('counts beats: 2 in 6/8, 4 in 12/8, 7 in 7/8', () => {
    expect(beatsPerBar([4, 4])).toBe(4);
    expect(beatsPerBar([6, 8])).toBe(2);
    expect(beatTicks([6, 8])).toBe(1.5 * PPQ);
    expect(beatsPerBar([12, 8])).toBe(4);
    expect(beatsPerBar([7, 8])).toBe(7);
  });

  it('computes pattern length', () => {
    expect(patternLength({ bars: 2, timeSignature: [4, 4] })).toBe(8 * PPQ);
  });
});

describe('grid', () => {
  it('gives whole-tick cells for every common subdivision', () => {
    for (const d of [1, 2, 3, 4, 6, 8, 12, 16]) {
      expect(Number.isInteger(gridStep(d))).toBe(true);
    }
  });

  it('rejects a subdivision that does not divide evenly', () => {
    expect(() => gridStep(7)).toThrow(RangeError);
    expect(() => gridStep(0)).toThrow(RangeError);
  });

  it('counts cells: 2 bars of 4/4 in 16ths = 32', () => {
    expect(gridCells({ bars: 2, timeSignature: [4, 4], gridDivision: 4 })).toBe(32);
    expect(gridCells({ bars: 1, timeSignature: [4, 4], gridDivision: 3 })).toBe(12);
    expect(gridCells({ bars: 1, timeSignature: [6, 8], gridDivision: 2 })).toBe(6);
  });

  it('converts cell ↔ tick', () => {
    expect(cellToTick(3, 4)).toBe(720);
    expect(tickToCell(720, 4)).toBe(3);
    expect(tickToCell(700, 4)).toBe(3);
  });

  it('keeps positions when the grid changes', () => {
    // Beat 2 stays beat 2 in 16ths and in triplets.
    const beat2 = cellToTick(4, 4);
    expect(cellToTick(tickToCell(beat2, 3), 3)).toBe(beat2);
  });
});

describe('quantize', () => {
  it('snaps to the grid at 100 % strength', () => {
    expect(quantize(250, 4)).toBe(240);
    expect(quantize(370, 4)).toBe(480);
  });

  it('does not move at 0 % strength', () => {
    expect(quantize(250, 4, 0)).toBe(250);
  });

  it('keeps the feel with partial strength', () => {
    expect(quantize(260, 4, 0.5)).toBe(250);
  });

  it('snaps to triplets', () => {
    expect(quantize(330, 3)).toBe(320);
  });
});
