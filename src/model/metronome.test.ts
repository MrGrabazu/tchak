import { describe, expect, it } from 'vitest';
import {
  barClicks,
  beatUnitSymbol,
  defaultGrouping,
  displayTempo,
  isValidGrouping,
  patternGrouping,
  tempoFromDisplay,
} from './metronome';
import { PPQ } from './time';

describe('defaultGrouping', () => {
  it('groups simple meters by beat', () => {
    expect(defaultGrouping([4, 4])).toEqual([1, 1, 1, 1]);
    expect(defaultGrouping([3, 4])).toEqual([1, 1, 1]);
  });

  it('groups compound meters by three', () => {
    expect(defaultGrouping([6, 8])).toEqual([3, 3]);
    expect(defaultGrouping([12, 8])).toEqual([3, 3, 3, 3]);
  });

  it('groups odd meters by two, ending with a three', () => {
    expect(defaultGrouping([5, 8])).toEqual([2, 3]);
    expect(defaultGrouping([7, 8])).toEqual([2, 2, 3]);
    expect(defaultGrouping([3, 8])).toEqual([3]);
  });

  it('always sums to the numerator', () => {
    for (const n of [2, 3, 4, 5, 6, 7, 9, 11, 12, 13]) {
      expect(isValidGrouping(defaultGrouping([n, 8]), [n, 8])).toBe(true);
    }
  });
});

describe('patternGrouping', () => {
  it('uses a valid custom grouping', () => {
    expect(patternGrouping({ timeSignature: [7, 8], grouping: [3, 2, 2] })).toEqual([3, 2, 2]);
  });

  it('ignores a grouping that does not fit the meter', () => {
    expect(patternGrouping({ timeSignature: [7, 8], grouping: [3, 3] })).toEqual([2, 2, 3]);
  });
});

describe('barClicks', () => {
  const levels = (clicks: { level: string }[]) => clicks.map((c) => c.level[0]).join('');

  it('clicks every quarter in 4/4, downbeat accented', () => {
    const clicks = barClicks([4, 4], [1, 1, 1, 1], false);
    expect(clicks.map((c) => c.tick)).toEqual([0, PPQ, 2 * PPQ, 3 * PPQ]);
    expect(levels(clicks)).toBe('swww');
  });

  it('clicks every dotted quarter in 6/8 by default', () => {
    const clicks = barClicks([6, 8], [3, 3], false);
    expect(clicks.map((c) => c.tick)).toEqual([0, 1.5 * PPQ]);
    expect(levels(clicks)).toBe('sm');
  });

  it('clicks every eighth in 6/8 on request, beats accented', () => {
    const clicks = barClicks([6, 8], [3, 3], true);
    expect(clicks).toHaveLength(6);
    expect(levels(clicks)).toBe('swwmww');
  });

  it('clicks every eighth in 7/8 with group accents', () => {
    expect(levels(barClicks([7, 8], [2, 2, 3], false))).toBe('swmwmww');
  });
});

describe('tempo display', () => {
  it('shows quarter notes in 4/4', () => {
    expect(displayTempo(96, [4, 4])).toBe(96);
    expect(beatUnitSymbol([4, 4])).toBe('♩');
  });

  it('shows dotted quarters in 6/8', () => {
    expect(displayTempo(90, [6, 8])).toBe(60);
    expect(tempoFromDisplay(60, [6, 8])).toBe(90);
    expect(beatUnitSymbol([6, 8])).toBe('♩.');
  });

  it('shows eighths in 7/8', () => {
    expect(displayTempo(100, [7, 8])).toBe(200);
    expect(beatUnitSymbol([7, 8])).toBe('♪');
  });
});
