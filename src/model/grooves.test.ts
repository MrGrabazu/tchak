import { describe, expect, it } from 'vitest';
import { GROOVES, basicRockGroove, grooveCells, groovePattern } from './grooves';
import { isBuiltInElement } from './kit';
import { createPattern } from './project';
import { PPQ, gridStep, ticksPerBar } from './time';

describe('starter grooves', () => {
  it.each(GROOVES.map((g) => [g.id, g] as const))('%s is well written', (_, groove) => {
    const cells = (groove.bars * ticksPerBar(groove.timeSignature)) / gridStep(groove.gridDivision);
    for (const [element, row] of Object.entries(groove.rows)) {
      expect(isBuiltInElement(element)).toBe(true);
      expect(grooveCells(row)).toHaveLength(cells);
      expect(grooveCells(row).every((c) => 'Xxg-'.includes(c))).toBe(true);
    }
  });

  it('have unique ids', () => {
    expect(new Set(GROOVES.map((g) => g.id)).size).toBe(GROOVES.length);
  });

  it('make a two-bar pattern, the groove played twice', () => {
    const p = groovePattern(GROOVES[0], 'Rock');
    expect(p.name).toBe('Rock');
    expect(p.bars).toBe(2);
    const bar = 4 * PPQ;
    const firstBar = p.hits.filter((h) => h.tick < bar);
    const secondBar = p.hits
      .filter((h) => h.tick >= bar)
      .map((h) => ({ ...h, tick: h.tick - bar }));
    expect(secondBar).toEqual(firstBar);
  });

  it('take the meter of the groove', () => {
    const blues = GROOVES.find((g) => g.id === 'blues128')!;
    expect(groovePattern(blues, 'Blues').timeSignature).toEqual([12, 8]);
  });
});

describe('basicRockGroove', () => {
  it('plays hi-hat 8ths, kick on 1, 3 and the "and" of 3, snare on 2 and 4', () => {
    const p = basicRockGroove(createPattern({ bars: 1 }));
    const ticks = (element: string) => p.hits.filter((h) => h.element === element);
    expect(ticks('hh_closed').map((h) => [h.tick / (PPQ / 2), h.velocity])).toEqual([
      [0, 'accent'],
      [1, 'normal'],
      [2, 'accent'],
      [3, 'normal'],
      [4, 'accent'],
      [5, 'normal'],
      [6, 'accent'],
      [7, 'normal'],
    ]);
    expect(ticks('kick').map((h) => h.tick / PPQ)).toEqual([0, 2, 2.5]);
    expect(ticks('snare').map((h) => [h.tick / PPQ, h.velocity])).toEqual([
      [1, 'accent'],
      [3, 'accent'],
    ]);
  });
});
