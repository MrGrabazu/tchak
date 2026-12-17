import type { KitElement, Pattern, Tick, Velocity, VelocityMap } from '../model';

/** One entry of what is played: a pattern, repeated. */
export interface SequenceItem {
  pattern: Pattern;
  repeat: number;
}

/** Everything the engine needs to play. Replaced as a whole on every change. */
export interface PlaybackSnapshot {
  /** Played in order: the whole song, or just the pattern being edited. */
  sequence: SequenceItem[];
  /** Start again at the end of the sequence. */
  loop: boolean;
  kit: KitElement[];
  /** Quarter notes per minute. */
  tempo: number;
  swing: number;
  swingUnit: 8 | 16;
  velocities: VelocityMap;
  metronome: MetronomeSettings;
  /** Element ids that are silent. */
  muted: string[];
  /** When not empty, only these element ids are heard. */
  solo: string[];
}

export interface MetronomeSettings {
  enabled: boolean;
  /** In compound meters (6/8, 12/8): click every eighth instead of every dotted quarter. */
  clickEveryEighth: boolean;
}

/** Where the playhead is. */
export interface PlaybackPosition {
  /** Index in `PlaybackSnapshot.sequence`. */
  sectionIndex: number;
  /** Which repeat of that section (0-based). */
  repeatIndex: number;
  patternId: string;
  /** Position inside the pattern. */
  patternTick: Tick;
}

/**
 * Playback engine. Implemented with Web Audio for now; a Rust engine (cpal) will implement the
 * same interface later.
 */
export interface Engine {
  /** Sets what to play. Can be called while playing: the change is heard immediately. */
  load(snapshot: PlaybackSnapshot): void;
  /** Starts playing the sequence from its beginning. */
  play(): Promise<void>;
  stop(): void;
  readonly playing: boolean;
  /** Plays one sound right away (when clicking in the grid). */
  preview(element: string, velocity: Velocity): void;
  /** Called on every animation frame with the playhead position, or null when stopped. */
  onPosition(listener: (position: PlaybackPosition | null) => void): () => void;
  /** Called when playback starts or stops (including at the end of a non-looping song). */
  onPlayingChange(listener: (playing: boolean) => void): () => void;
}
