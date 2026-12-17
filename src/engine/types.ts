import type { KitElement, Pattern, Tick, Velocity, VelocityMap } from '../model';

/** Everything the engine needs to play a pattern. Replaced as a whole on every change. */
export interface PlaybackSnapshot {
  pattern: Pattern;
  kit: KitElement[];
  /** Quarter notes per minute. */
  tempo: number;
  swing: number;
  swingUnit: 8 | 16;
  velocities: VelocityMap;
  metronome: MetronomeSettings;
}

export interface MetronomeSettings {
  enabled: boolean;
  /** In compound meters (6/8, 12/8): click every eighth instead of every dotted quarter. */
  clickEveryEighth: boolean;
}

/**
 * Playback engine. Implemented with Web Audio for now; a Rust engine (cpal) will implement the
 * same interface later.
 */
export interface Engine {
  /** Sets what to play. Can be called while playing: the change is heard immediately. */
  load(snapshot: PlaybackSnapshot): void;
  /** Starts looping the pattern from its beginning. */
  play(): Promise<void>;
  stop(): void;
  readonly playing: boolean;
  /** Plays one sound right away (when clicking in the grid). */
  preview(element: string, velocity: Velocity): void;
  /** Called on every animation frame with the playhead position (pattern ticks), or null. */
  onPosition(listener: (tick: Tick | null) => void): () => void;
}
