/**
 * The native audio engine (Rust, `src-tauri/src/engine`), seen from the page.
 *
 * The page compiles what to play (`program.ts`) and sends it; the audio thread plays every
 * event at its exact frame and owns the clock. The playhead comes back as `engine-position`
 * events (the tick heard, 60 times a second). Pads of the electronic kit are played by the
 * engine directly, without going through the page.
 */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { velocityToMidi, type Velocity } from '../model';
import { compileCountIn, compileProgram } from './program';
import { countInBeat, layout, locate } from './schedule';
import { renderSynthBank, soundOfElement } from './synthBank';
import type { CountIn, Engine, PlaybackPosition, PlaybackSnapshot, PlayOptions } from './types';

export interface EngineInfo {
  device: string;
  sampleRate: number;
  channels: number;
}

export interface EngineStatus {
  sampleRate: number;
  blockFrames: number;
  outputLatencyMs: number;
}

export class RustEngine implements Engine {
  readonly kind = 'native';
  readonly playsPads = true;

  private snapshot: PlaybackSnapshot | null = null;
  private isPlaying = false;
  private countInBars = 0;
  private countingIn = false;
  /** Program and transport commands are sent one after the other, in order. */
  private queue: Promise<unknown> = Promise.resolve();
  private programDirty = false;
  private padElements: readonly (string | null)[] = [];
  private readonly positionListeners = new Set<(p: PlaybackPosition | null) => void>();
  private readonly playingListeners = new Set<(playing: boolean) => void>();
  private readonly countInListeners = new Set<(countIn: CountIn | null) => void>();

  private constructor(readonly info: EngineInfo) {}

  /** Starts the native engine with the built-in sounds. Rejects when no audio output works. */
  static async start(): Promise<RustEngine> {
    const info = await invoke<EngineInfo>('engine_start');
    const engine = new RustEngine(info);
    const bank = await renderSynthBank(info.sampleRate);
    await invoke('engine_load_sounds', bank);
    await listen<number | null>('engine-position', (e) => engine.onEnginePosition(e.payload));
    await listen<boolean>('engine-stopped', (e) => e.payload && engine.onSongEnded());
    return engine;
  }

  get playing(): boolean {
    return this.isPlaying;
  }

  status(): Promise<EngineStatus> {
    return invoke<EngineStatus>('engine_status');
  }

  private send(command: string, args?: Record<string, unknown>): Promise<unknown> {
    this.queue = this.queue
      .then(() => invoke(command, args))
      .catch((e: unknown) => console.error(`Audio engine: ${command} failed`, e));
    return this.queue;
  }

  load(snapshot: PlaybackSnapshot): void {
    const kitChanged = snapshot.kit !== this.snapshot?.kit;
    this.snapshot = snapshot;
    if (kitChanged && this.padElements.length > 0) this.sendPads();
    // Several changes in a row (dragging a slider) are sent once, with the latest state.
    if (this.programDirty) return;
    this.programDirty = true;
    queueMicrotask(() => {
      this.programDirty = false;
      if (this.snapshot)
        void this.send('engine_program', { program: compileProgram(this.snapshot) });
    });
  }

  async play(options: PlayOptions = {}): Promise<void> {
    const s = this.snapshot;
    if (this.isPlaying || !s) return;
    this.countInBars = options.countInBars ?? 0;
    const countIn = compileCountIn(s, this.countInBars);
    this.isPlaying = true;
    for (const listener of this.playingListeners) listener(true);
    // The latest program first, then play.
    await this.send('engine_program', { program: compileProgram(s) });
    await this.send('engine_play', { countIn: countIn.events, countInTicks: countIn.ticks });
  }

  stop(): void {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    void this.send('engine_stop');
    this.emitPosition(null);
    this.emitCountIn(null);
    for (const listener of this.playingListeners) listener(false);
  }

  private soundOf(element: string): number | null {
    const kitElement = this.snapshot?.kit.find((e) => e.id === element);
    return kitElement ? soundOfElement(kitElement) : null;
  }

  preview(element: string, velocity: Velocity): void {
    void this.strike(element, velocity, performance.now());
  }

  async strike(
    element: string,
    velocity: Velocity,
    eventTimeStamp: number,
  ): Promise<number | null> {
    const sound = this.soundOf(element);
    if (sound === null || !this.snapshot) return null;
    // Not queued: a live hit must not wait behind a program being sent.
    const tick = await invoke<number | null>('engine_hit', {
      sound,
      velocity: velocityToMidi(velocity, this.snapshot.velocities),
      ageMs: Math.max(0, performance.now() - eventTimeStamp),
    }).catch(() => null);
    return this.isPlaying ? tick : null;
  }

  setPadElements(elements: readonly (string | null)[]): void {
    this.padElements = elements;
    this.sendPads();
  }

  private sendPads(): void {
    const sounds = this.padElements.map((element) => (element ? this.soundOf(element) : null));
    void invoke('engine_pad_sounds', { sounds }).catch(() => {});
  }

  onPosition(listener: (position: PlaybackPosition | null) => void): () => void {
    this.positionListeners.add(listener);
    return () => this.positionListeners.delete(listener);
  }

  onPlayingChange(listener: (playing: boolean) => void): () => void {
    this.playingListeners.add(listener);
    return () => this.playingListeners.delete(listener);
  }

  onCountIn(listener: (countIn: CountIn | null) => void): () => void {
    this.countInListeners.add(listener);
    return () => this.countInListeners.delete(listener);
  }

  private onEnginePosition(tick: number | null): void {
    const s = this.snapshot;
    if (!this.isPlaying || !s || tick === null) return;
    if (tick < 0) {
      this.emitPosition(null);
      this.emitCountIn(countInBeat(s, this.countInBars, tick));
    } else {
      this.emitCountIn(null);
      this.emitPosition(!s.loop && tick >= layout(s).total ? null : locate(s, tick));
    }
  }

  /**
   * The engine stopped by itself at the end of a song that does not loop. (Its notice of a
   * stop asked by the page is ignored: it may arrive after playback was started again.)
   */
  private onSongEnded(): void {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    this.emitPosition(null);
    this.emitCountIn(null);
    for (const listener of this.playingListeners) listener(false);
  }

  private emitPosition(position: PlaybackPosition | null): void {
    for (const listener of this.positionListeners) listener(position);
  }

  private emitCountIn(countIn: CountIn | null): void {
    if (countIn === null && !this.countingIn) return;
    this.countingIn = countIn !== null;
    for (const listener of this.countInListeners) listener(countIn);
  }
}
