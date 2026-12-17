/**
 * Tchak data model.
 *
 * Hits are positioned in *ticks* (PPQ = 960 ticks per quarter note), not in grid cells:
 * the grid is only a view. This lets a pattern mix subdivisions (a sextuplet fill inside a
 * 16th-note groove), lets the grid change without breaking anything, and keeps off-grid
 * positions (partial quantization, "keep the feel").
 *
 * The model holds no user-facing text: built-in names are translated by the UI.
 */

/** Position inside a pattern, in ticks from the start of the pattern. */
export type Tick = number;

/** The three stroke levels a drummer thinks in. */
export type VelocityLevel = 'ghost' | 'normal' | 'accent';

/** A level, or a raw MIDI velocity 1–127 (electronic kit input, phase 2). */
export type Velocity = VelocityLevel | number;

/** [beats per bar, beat unit] — e.g. [4, 4], [6, 8], [7, 8]. */
export type TimeSignature = readonly [number, number];

export interface KitElement {
  /** Stable id: "kick", "snare", "hh_closed"… Built-in ids are translated by the UI. */
  id: string;
  /** User-given name. When absent, the UI shows the translated built-in name. */
  name?: string;
  /** General MIDI note (channel 10). */
  midiNote: number;
  /** Physical key (`KeyboardEvent.code`, e.g. "KeyF"): same position on AZERTY and QWERTY. */
  key?: string;
  visible: boolean;
}

export interface Hit {
  /** `KitElement.id` */
  element: string;
  tick: Tick;
  velocity: Velocity;
}

export interface Pattern {
  id: string;
  /** User-given name: "Verse", "Fill 1"… */
  name: string;
  bars: number;
  timeSignature: TimeSignature;
  /**
   * Editing grid resolution, in cells per quarter note: 2 = 8ths, 3 = 8th triplets,
   * 4 = 16ths, 6 = 16th sextuplets, 8 = 32nds. Display setting only.
   */
  gridDivision: number;
  /**
   * How the bar's units are grouped, e.g. [2, 2, 3] for a 7/8 felt as 2+2+3.
   * Sums to the time signature's numerator. Absent = default grouping (`defaultGrouping`).
   */
  grouping?: number[];
  /** Sorted by tick, then by element. */
  hits: Hit[];
}

export interface SongSection {
  patternId: string;
  repeat: number;
}

/** MIDI velocities for the three stroke levels. */
export interface VelocityMap {
  ghost: number;
  normal: number;
  accent: number;
}

export interface Project {
  name: string;
  /**
   * Absolute speed, in quarter notes per minute. The UI shows it in the pattern's beat unit
   * (dotted quarter in 6/8, eighth in 7/8): see `displayTempo`.
   */
  tempo: number;
  /** 0 = straight, 100 = full triplet feel. */
  swing: number;
  /** Which notes the swing pairs up: 8ths or 16ths. */
  swingUnit: 8 | 16;
  velocities: VelocityMap;
  kit: KitElement[];
  patterns: Pattern[];
  song: SongSection[];
}
