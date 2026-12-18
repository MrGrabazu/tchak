import type { I18n } from '../i18n/context';
import { midiNoteElementId } from '../import/midi';
import {
  PPQ,
  beatTicks,
  isBuiltInElement,
  ticksPerBar,
  type BuiltInElementId,
  type KitElement,
  type Pattern,
  type TimeSignature,
  type Velocity,
} from '../model';

/** Colour family of a grid row: metal for cymbals and hi-hats, skin for drums, ember for the kick. */
export type ElementFamily = 'brass' | 'patina' | 'steel' | 'skin' | 'ember';

const FAMILY_OF_ELEMENT: Record<BuiltInElementId, ElementFamily> = {
  crash: 'brass',
  ride: 'brass',
  ride_bell: 'brass',
  hh_open: 'patina',
  hh_closed: 'patina',
  hh_pedal: 'patina',
  tom_high: 'steel',
  tom_mid: 'steel',
  tom_floor: 'steel',
  snare: 'skin',
  rimshot: 'skin',
  kick: 'ember',
};

/** General MIDI drum notes of each family (elements added by a MIDI import). */
const FAMILY_NOTES: readonly [ElementFamily, readonly number[]][] = [
  ['ember', [35, 36]],
  ['patina', [42, 44, 46]],
  ['steel', [41, 43, 45, 47, 48, 50]],
  ['brass', [49, 51, 52, 53, 55, 57, 59]],
];

/** Family of a kit element: from its id when built in, else from its General MIDI note. */
export function elementFamily(element: Pick<KitElement, 'id' | 'midiNote'>): ElementFamily {
  if (isBuiltInElement(element.id)) return FAMILY_OF_ELEMENT[element.id];
  return FAMILY_NOTES.find(([, notes]) => notes.includes(element.midiNote))?.[0] ?? 'skin';
}

/** Pattern colours (CSS custom properties), picked by the pattern's position in the list. */
export const PATTERN_COLOURS = [
  'var(--steel)',
  'var(--ember)',
  'var(--lilac)',
  'var(--patina)',
  'var(--brass)',
  'var(--skin)',
] as const;

export function patternColour(index: number): string {
  const count = PATTERN_COLOURS.length;
  return PATTERN_COLOURS[((index % count) + count) % count] ?? PATTERN_COLOURS[0];
}

/**
 * Height of a hit's bar in the grid, from 0 to 1, for a raw MIDI velocity (1–127).
 * Null for a hit stored as a level: its height comes from the level (CSS).
 */
export function hitHeight(velocity: Velocity): number | null {
  if (typeof velocity !== 'number') return null;
  return Math.round(Math.min(1, Math.max(0.15, velocity / 127)) * 100) / 100;
}

/** Bar, beat and sixteenth (all 1-based) of a tick inside a pattern, for the display. */
export function positionParts(tick: number, ts: TimeSignature): [number, number, number] {
  const bar = ticksPerBar(ts);
  const beat = beatTicks(ts);
  const at = Math.max(0, Math.floor(tick));
  const inBar = at % bar;
  return [
    Math.floor(at / bar) + 1,
    Math.floor(inBar / beat) + 1,
    Math.floor((inBar % beat) / (PPQ / 4)) + 1,
  ];
}

/** Bars played before a given repeat of a song section. */
export function barsBefore(
  sequence: readonly { pattern: Pick<Pattern, 'bars'>; repeat: number }[],
  sectionIndex: number,
  repeatIndex: number,
): number {
  let bars = 0;
  for (const item of sequence.slice(0, sectionIndex)) bars += item.pattern.bars * item.repeat;
  return bars + (sequence[sectionIndex]?.pattern.bars ?? 0) * repeatIndex;
}

/** Display name of a kit element: user-given name, else the translated built-in name. */
export function elementName(element: KitElement, t: I18n['t']): string {
  if (element.name) return element.name;
  if (isBuiltInElement(element.id)) return t(`kit.${element.id}`);
  // Added by a MIDI import for a note the kit did not have.
  if (element.id === midiNoteElementId(element.midiNote)) {
    return t('kit.midiNote', { note: element.midiNote });
  }
  return element.id;
}

/** Grid divisions offered in the menus (cells per quarter note). */
export const GRID_DIVISIONS = [2, 3, 4, 6, 8] as const;

/** "1/16", "1/8 triplets"… for a grid division (cells per quarter note). */
export function gridDivisionLabel(division: number, t: I18n['t']): string {
  const known = GRID_DIVISIONS.find((d) => d === division);
  return known === undefined ? `1/${division * 4}` : t(`gridDivision.d${known}`);
}

/** Short form of `gridDivisionLabel` ("1/8 T"), for the grid resolution buttons. */
export function gridDivisionShortLabel(division: number, t: I18n['t']): string {
  const known = GRID_DIVISIONS.find((d) => d === division);
  return known === undefined ? `1/${division * 4}` : t(`gridDivisionShort.d${known}`);
}

export function barsLabel(count: number, t: I18n['t']): string {
  return count === 1 ? t('patterns.barsOne') : t('patterns.barsMany', { count });
}

export function patternInfo(pattern: Pattern, t: I18n['t']): string {
  const [beats, unit] = pattern.timeSignature;
  return `${beats}/${unit} · ${barsLabel(pattern.bars, t)}`;
}

/** Drag-and-drop payload types. */
export const DRAG = {
  pattern: 'application/x-tchak-pattern',
  section: 'application/x-tchak-section',
  row: 'application/x-tchak-row',
} as const;
