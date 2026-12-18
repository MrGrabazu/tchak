import { describe, expect, it } from 'vitest';
import { createDefaultKit } from '../model';
import { elementForMidiNote, notesForElement, parseMidiHit } from './midiMap';

const kit = createDefaultKit();

describe('elementForMidiNote', () => {
  it('maps the notes most modules send', () => {
    expect(elementForMidiNote(36, kit, {})?.id).toBe('kick');
    expect(elementForMidiNote(40, kit, {})?.id).toBe('rimshot');
    expect(elementForMidiNote(26, kit, {})?.id).toBe('hh_open');
    expect(elementForMidiNote(58, kit, {})?.id).toBe('tom_floor');
    expect(elementForMidiNote(100, kit, {})).toBeUndefined();
  });

  it('uses the kit notes for elements outside the default map', () => {
    const withCowbell = [...kit, { id: 'note_56', midiNote: 56, visible: true }];
    expect(elementForMidiNote(56, withCowbell, {})?.id).toBe('note_56');
  });

  it('follows the learned notes first, and ignores notes set to null', () => {
    expect(elementForMidiNote(40, kit, { 40: 'snare' })?.id).toBe('snare');
    expect(elementForMidiNote(100, kit, { 100: 'crash' })?.id).toBe('crash');
    expect(elementForMidiNote(36, kit, { 36: null })).toBeUndefined();
    // An element that is not in this project's kit plays nothing.
    expect(elementForMidiNote(36, kit, { 36: 'note_56' })).toBeUndefined();
  });
});

describe('notesForElement', () => {
  it('lists every note that plays an element', () => {
    expect(notesForElement('kick', kit, {})).toEqual([35, 36]);
    expect(notesForElement('kick', kit, { 35: null, 100: 'kick' })).toEqual([36, 100]);
  });
});

describe('parseMidiHit', () => {
  it('reads note-ons on any channel', () => {
    expect(parseMidiHit([0x99, 38, 100])).toEqual({ note: 38, velocity: 100 });
    expect(parseMidiHit([0x90, 36, 1])).toEqual({ note: 36, velocity: 1 });
  });

  it('ignores note-offs, controllers and short messages', () => {
    expect(parseMidiHit([0x99, 38, 0])).toBeNull();
    expect(parseMidiHit([0x89, 38, 64])).toBeNull();
    expect(parseMidiHit([0xb9, 4, 127])).toBeNull();
    expect(parseMidiHit([0x99, 38])).toBeNull();
  });
});
