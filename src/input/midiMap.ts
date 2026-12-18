/**
 * Electronic drum kit input: which kit element a MIDI note plays.
 *
 * Modules from Roland, Alesis, Yamaha and others send General MIDI notes for the main pads,
 * plus their own notes for rims, edges and bows. The default map covers those common notes;
 * anything else is learned by striking the pad (`MidiOverrides`).
 */
import type { KitElement } from '../model';

/** Note → built-in element, for the notes most modules send. */
export const DEFAULT_MIDI_MAP: Readonly<Record<number, string>> = {
  35: 'kick',
  36: 'kick',
  38: 'snare', // head
  40: 'rimshot', // snare rim (rimshot)
  37: 'rimshot', // cross-stick
  48: 'tom_high', // tom 1 head
  50: 'tom_high', // tom 1 rim
  45: 'tom_mid', // tom 2 head
  47: 'tom_mid', // tom 2 rim
  43: 'tom_floor', // tom 3 head
  58: 'tom_floor', // tom 3 rim
  41: 'tom_floor', // tom 4 / low floor tom
  39: 'tom_floor', // tom 4 rim on some modules
  42: 'hh_closed', // bow, closed
  22: 'hh_closed', // edge, closed
  46: 'hh_open', // bow, open
  26: 'hh_open', // edge, open
  44: 'hh_pedal', // pedal chick
  49: 'crash', // crash 1 bow
  55: 'crash', // crash 1 edge
  57: 'crash', // crash 2 bow
  52: 'crash', // crash 2 edge
  51: 'ride', // bow
  59: 'ride', // edge
  53: 'ride_bell',
};

/**
 * Notes learned or changed by the user: note → element id, or null to ignore the note.
 * Stored as user preferences (same drum kit for every project).
 */
export type MidiOverrides = Readonly<Record<number, string | null>>;

/** The kit element a note plays, or undefined when the note is ignored or unknown. */
export function elementForMidiNote(
  note: number,
  kit: readonly KitElement[],
  overrides: MidiOverrides,
): KitElement | undefined {
  const byId = (id: string | undefined) => (id ? kit.find((e) => e.id === id) : undefined);
  if (note in overrides) return byId(overrides[note] ?? undefined);
  return byId(DEFAULT_MIDI_MAP[note]) ?? kit.find((e) => e.midiNote === note);
}

/** Notes that play an element (default map, kit notes and overrides), sorted. */
export function notesForElement(
  elementId: string,
  kit: readonly KitElement[],
  overrides: MidiOverrides,
): number[] {
  const notes: number[] = [];
  for (let note = 0; note < 128; note += 1) {
    if (elementForMidiNote(note, kit, overrides)?.id === elementId) notes.push(note);
  }
  return notes;
}

/** A struck pad. */
export interface MidiHit {
  note: number;
  /** 1–127 */
  velocity: number;
}

/** The pad hit in a MIDI message, if it is one: a note-on with a velocity, on any channel. */
export function parseMidiHit(data: readonly number[]): MidiHit | null {
  const [status = 0, note = 0, velocity = 0] = data;
  if ((status & 0xf0) !== 0x90 || velocity === 0 || data.length < 3) return null;
  return { note, velocity };
}
