import { describe, expect, it } from 'vitest';
import { BUILT_IN_ELEMENTS, DEFAULT_VELOCITIES, PPQ } from '../model';
import {
  barsBefore,
  elementFamily,
  formatDuration,
  hitHeight,
  patternColour,
  PATTERN_COLOURS,
  patternSeconds,
  patternSummary,
  positionParts,
  scoreCursor,
  SUMMARY_FAMILIES,
  timingZone,
  velocityZones,
} from './labels';

describe('elementFamily', () => {
  it('gives each built-in element its family', () => {
    expect(elementFamily({ id: 'crash', midiNote: 49 })).toBe('brass');
    expect(elementFamily({ id: 'ride_bell', midiNote: 53 })).toBe('brass');
    expect(elementFamily({ id: 'hh_pedal', midiNote: 44 })).toBe('patina');
    expect(elementFamily({ id: 'tom_floor', midiNote: 43 })).toBe('steel');
    expect(elementFamily({ id: 'rimshot', midiNote: 37 })).toBe('skin');
    expect(elementFamily({ id: 'kick', midiNote: 36 })).toBe('ember');
  });

  it('knows every built-in element by its id, whatever its note', () => {
    for (const id of BUILT_IN_ELEMENTS) {
      expect(elementFamily({ id, midiNote: 0 })).not.toBeUndefined();
    }
    expect(elementFamily({ id: 'snare', midiNote: 49 })).toBe('skin');
  });

  it('uses the General MIDI note for imported elements', () => {
    expect(elementFamily({ id: 'note_57', midiNote: 57 })).toBe('brass');
    expect(elementFamily({ id: 'note_35', midiNote: 35 })).toBe('ember');
    expect(elementFamily({ id: 'note_48', midiNote: 48 })).toBe('steel');
  });

  it('falls back to skin for unknown notes', () => {
    expect(elementFamily({ id: 'note_76', midiNote: 76 })).toBe('skin');
  });
});

describe('patternColour', () => {
  it('cycles through the colours', () => {
    expect(patternColour(0)).toBe(PATTERN_COLOURS[0]);
    expect(patternColour(PATTERN_COLOURS.length + 1)).toBe(PATTERN_COLOURS[1]);
    expect(patternColour(-1)).toBe(PATTERN_COLOURS[PATTERN_COLOURS.length - 1]);
  });
});

describe('hitHeight', () => {
  it('has no height of its own for a level', () => {
    expect(hitHeight('accent')).toBeNull();
  });

  it('scales a raw MIDI velocity', () => {
    expect(hitHeight(127)).toBe(1);
    expect(hitHeight(64)).toBe(0.5);
  });

  it('keeps very soft hits visible', () => {
    expect(hitHeight(1)).toBe(0.15);
  });
});

describe('positionParts', () => {
  it('counts bars, beats and sixteenths from 1', () => {
    expect(positionParts(0, [4, 4])).toEqual([1, 1, 1]);
    expect(positionParts(PPQ + PPQ / 4, [4, 4])).toEqual([1, 2, 2]);
    expect(positionParts(4 * PPQ + 3 * PPQ + (3 * PPQ) / 4, [4, 4])).toEqual([2, 4, 4]);
  });

  it('counts dotted quarter beats in compound meters', () => {
    // 6/8: two beats of six sixteenths.
    expect(positionParts((3 * PPQ) / 2 + (5 * PPQ) / 4, [6, 8])).toEqual([1, 2, 6]);
  });

  it('never goes below 1.1.1', () => {
    expect(positionParts(-10, [4, 4])).toEqual([1, 1, 1]);
  });
});

describe('patternSummary', () => {
  const kit = [
    { id: 'crash', midiNote: 49 },
    { id: 'hh_closed', midiNote: 42 },
    { id: 'snare', midiNote: 38 },
    { id: 'kick', midiNote: 36 },
  ];
  const pattern = {
    bars: 1,
    timeSignature: [4, 4] as const,
    hits: [
      { element: 'kick', tick: 0, velocity: 'normal' as const },
      { element: 'hh_closed', tick: 0, velocity: 'ghost' as const },
      { element: 'hh_closed', tick: PPQ / 4, velocity: 'accent' as const },
      { element: 'snare', tick: PPQ, velocity: 120 },
      { element: 'unknown', tick: 3 * PPQ, velocity: 'normal' as const },
    ],
  };

  it('has one lane per family, cymbals on top and the kick at the bottom', () => {
    const lanes = patternSummary(pattern, kit, DEFAULT_VELOCITIES, 4);
    expect(lanes).toHaveLength(SUMMARY_FAMILIES.length);
    expect(SUMMARY_FAMILIES[0]).toBe('brass');
    expect(lanes[4]).toEqual([2, 0, 0, 0]); // kick
    expect(lanes[0]).toEqual([0, 0, 0, 0]); // crash
  });

  it('keeps the strongest hit of each slot', () => {
    const lanes = patternSummary(pattern, kit, DEFAULT_VELOCITIES, 4);
    expect(lanes[1]).toEqual([3, 0, 0, 0]); // ghost then accent in the first beat
    expect(lanes[3]).toEqual([0, 3, 0, 2]); // raw 120 = accent; unknown element = skin
  });

  it('spreads the hits over the columns', () => {
    const lanes = patternSummary(pattern, kit, DEFAULT_VELOCITIES, 16);
    expect(lanes[1]?.slice(0, 2)).toEqual([1, 3]);
    expect(lanes[1]).toHaveLength(16);
  });
});

describe('timingZone', () => {
  it('reads tight, close or off on both sides', () => {
    expect(timingZone(0)).toBe('tight');
    expect(timingZone(-8)).toBe('tight');
    expect(timingZone(15)).toBe('close');
    expect(timingZone(-21)).toBe('off');
  });
});

describe('formatDuration', () => {
  it('writes minutes and seconds', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65.4)).toBe('1:05');
    expect(formatDuration(600)).toBe('10:00');
  });
});

describe('patternSeconds', () => {
  it('lasts the bars at the tempo', () => {
    expect(patternSeconds({ bars: 2, timeSignature: [4, 4] }, 120)).toBeCloseTo(4);
    expect(patternSeconds({ bars: 1, timeSignature: [6, 8] }, 60)).toBeCloseTo(3);
  });
});

describe('velocityZones', () => {
  it('splits halfway between the levels', () => {
    const [low, high] = velocityZones({ ghost: 30, normal: 90, accent: 120 });
    expect(low).toBeCloseTo(60 / 127);
    expect(high).toBeCloseTo(105 / 127);
  });
});

describe('scoreCursor', () => {
  const boxes = [
    { x: 80, width: 200, y: 10, height: 120 },
    { x: 300, width: 100, y: 10, height: 120 },
  ];

  it('moves across the bar in proportion', () => {
    expect(scoreCursor(boxes, 0, 4 * PPQ)).toEqual({ x: 80, width: 0, y: 10, height: 120 });
    expect(scoreCursor(boxes, 4 * PPQ + 2 * PPQ, 4 * PPQ)?.x).toBe(350);
  });

  it('is null outside the score', () => {
    expect(scoreCursor(boxes, 8 * PPQ, 4 * PPQ)).toBeNull();
    expect(scoreCursor(boxes, -1, 4 * PPQ)).toBeNull();
    expect(scoreCursor([], 0, 4 * PPQ)).toBeNull();
  });
});

describe('barsBefore', () => {
  const song = [
    { pattern: { bars: 2 }, repeat: 1 },
    { pattern: { bars: 2 }, repeat: 4 },
    { pattern: { bars: 4 }, repeat: 2 },
  ];

  it('adds up the sections before', () => {
    expect(barsBefore(song, 0, 0)).toBe(0);
    expect(barsBefore(song, 2, 0)).toBe(10);
  });

  it('adds the repeats already played', () => {
    expect(barsBefore(song, 1, 3)).toBe(8);
  });
});
