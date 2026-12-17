import type { KitElement, VelocityMap } from './types';

/** Ids of the built-in kit elements. The UI translates them (`kit.<id>`). */
export const BUILT_IN_ELEMENTS = [
  'crash',
  'ride',
  'ride_bell',
  'hh_open',
  'hh_closed',
  'hh_pedal',
  'tom_high',
  'tom_mid',
  'tom_floor',
  'snare',
  'rimshot',
  'kick',
] as const;

export type BuiltInElementId = (typeof BUILT_IN_ELEMENTS)[number];

/**
 * Default General MIDI kit, in grid display order (cymbals on top).
 *
 * Keys are physical codes (`KeyboardEvent.code`); AZERTY labels in the comments.
 * Home row: left hand Q S D F G (crash, hi-hats, snare, rim), right hand H J K L M ù.
 * To be validated by playing.
 */
export const DEFAULT_KIT: readonly KitElement[] = [
  { id: 'crash', midiNote: 49, key: 'KeyA', visible: true }, // Q
  { id: 'ride', midiNote: 51, key: 'Semicolon', visible: true }, // M
  { id: 'ride_bell', midiNote: 53, key: 'Quote', visible: true }, // ù
  { id: 'hh_open', midiNote: 46, key: 'KeyD', visible: true }, // D
  { id: 'hh_closed', midiNote: 42, key: 'KeyS', visible: true }, // S
  { id: 'hh_pedal', midiNote: 44, key: 'KeyV', visible: true }, // V
  { id: 'tom_high', midiNote: 50, key: 'KeyK', visible: true }, // K
  { id: 'tom_mid', midiNote: 47, key: 'KeyL', visible: true }, // L
  { id: 'tom_floor', midiNote: 43, key: 'KeyH', visible: true }, // H
  { id: 'snare', midiNote: 38, key: 'KeyF', visible: true }, // F
  { id: 'rimshot', midiNote: 37, key: 'KeyG', visible: true }, // G
  { id: 'kick', midiNote: 36, key: 'KeyJ', visible: true }, // J
];

export const DEFAULT_VELOCITIES: VelocityMap = { ghost: 40, normal: 90, accent: 120 };

export function createDefaultKit(): KitElement[] {
  return DEFAULT_KIT.map((e) => ({ ...e }));
}

export function isBuiltInElement(id: string): id is BuiltInElementId {
  return (BUILT_IN_ELEMENTS as readonly string[]).includes(id);
}
