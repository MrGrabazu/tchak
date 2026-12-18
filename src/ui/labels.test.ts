import { describe, expect, it } from 'vitest';
import { BUILT_IN_ELEMENTS, PPQ } from '../model';
import {
  barsBefore,
  elementFamily,
  hitHeight,
  patternColour,
  PATTERN_COLOURS,
  positionParts,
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
