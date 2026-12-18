import type { KitElement, Pattern, Tick, Velocity, VelocityMap } from '../model';

/** One entry of what is played: a pattern, repeated. */
export interface SequenceItem {
  pattern: Pattern;
  repeat: number;
  /**
   * When `pattern` is a slice of a longer pattern (looping a selection of bars): where the
   * slice starts in the original. Added to the reported position, so the playhead shows in
   * the right place.
   */
  offset?: Tick;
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

export interface PlayOptions {
  /** Bars of metronome before the sequence starts (live recording). */
  countInBars?: number;
}

/** Count-in in progress: beat `beat` of `beats`. */
export interface CountIn {
  beat: number;
  beats: number;
}

/**
 * Playback engine: the native engine (Rust, `RustEngine`) in the desktop app, Web Audio
 * (`WebAudioEngine`) in a browser or when the native engine cannot start.
 */
export interface Engine {
  /** Which engine is playing (shown in the settings). */
  readonly kind: 'native' | 'web';
  /** Sets what to play. Can be called while playing: the change is heard immediately. */
  load(snapshot: PlaybackSnapshot): void;
  /** Starts playing the sequence from its beginning (after the count-in, if any). */
  play(options?: PlayOptions): Promise<void>;
  stop(): void;
  readonly playing: boolean;
  /** Plays one sound right away (when clicking in the grid). */
  preview(element: string, velocity: Velocity): void;
  /** Called on every animation frame with the playhead position, or null when stopped. */
  onPosition(listener: (position: PlaybackPosition | null) => void): () => void;
  /** Called when playback starts or stops (including at the end of a non-looping song). */
  onPlayingChange(listener: (playing: boolean) => void): () => void;
  /** Called on every animation frame during the count-in, then once with null. */
  onCountIn(listener: (countIn: CountIn | null) => void): () => void;
  /**
   * Plays a hit struck live (key, pad) and resolves to the timeline position (absolute ticks,
   * negative during the count-in) of what was coming out of the speakers when it was struck
   * (`eventTimeStamp`, an `Event.timeStamp`), or null when not playing. Used to record hits
   * where the player heard them.
   */
  strike(element: string, velocity: Velocity, eventTimeStamp: number): Promise<number | null>;
  /**
   * True when the engine plays the electronic kit's pads itself (no round trip through the
   * page); `setPadElements` tells it which element each MIDI note plays.
   */
  readonly playsPads: boolean;
  /** Element played by each MIDI note (128 entries, null = none). */
  setPadElements(elements: readonly (string | null)[]): void;
}
