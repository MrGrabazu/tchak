import { tickSeconds, velocityToMidi, type Velocity } from '../model';
import { collectEvents, layout, locate } from './schedule';
import { DrumSynth, voiceFor } from './synth';
import type { Engine, PlaybackPosition, PlaybackSnapshot } from './types';

/** How far ahead sounds are scheduled, in seconds. */
const LOOKAHEAD = 0.12;
/** How often the scheduler runs, in milliseconds. */
const SCHEDULER_INTERVAL = 25;
/** Delay between pressing play and the first note, in seconds. */
const START_DELAY = 0.05;
/** Time left for the last sounds to ring before stopping at the end of a song, in seconds. */
const END_TAIL = 0.6;

/**
 * Web Audio engine with a look-ahead scheduler: a timer wakes up every 25 ms and schedules on
 * the audio clock every sound due in the next 120 ms. Timing comes from the audio clock, so it
 * stays accurate even if the timer is late.
 *
 * Positions are absolute ticks on the timeline (see `collectEvents`). The mapping between audio
 * time and ticks is anchored, and re-anchored when the tempo changes.
 */
export class WebAudioEngine implements Engine {
  private audio: { ctx: AudioContext; synth: DrumSynth; master: GainNode } | null = null;
  /** Per-playback output: disconnected on stop so already-scheduled sounds are cut. */
  private bus: GainNode | null = null;
  private snapshot: PlaybackSnapshot | null = null;
  private isPlaying = false;
  private timer: ReturnType<typeof setInterval> | undefined;
  private frame: number | undefined;
  private anchorTime = 0;
  private anchorTick = 0;
  private scheduledUntil = 0;
  private readonly positionListeners = new Set<(p: PlaybackPosition | null) => void>();
  private readonly playingListeners = new Set<(playing: boolean) => void>();

  get playing(): boolean {
    return this.isPlaying;
  }

  load(snapshot: PlaybackSnapshot): void {
    const previous = this.snapshot;
    if (this.isPlaying && previous) {
      if (previous.tempo !== snapshot.tempo) {
        // Keep everything already scheduled; continue from there at the new tempo.
        this.anchorTime = this.timeOf(this.scheduledUntil);
        this.anchorTick = this.scheduledUntil;
      }
      const oldTotal = layout(previous).total;
      const newTotal = layout(snapshot).total;
      if (oldTotal !== newTotal && oldTotal > 0 && newTotal > 0) {
        // Keep the playhead at the same distance from the start of the current run.
        const run = Math.floor(this.scheduledUntil / oldTotal);
        const position = Math.min(this.scheduledUntil - run * oldTotal, newTotal - 1);
        const remapped = (snapshot.loop ? run * newTotal : 0) + position;
        this.anchorTime = this.timeOf(this.scheduledUntil);
        this.anchorTick = remapped;
        this.scheduledUntil = remapped;
      }
    }
    this.snapshot = snapshot;
  }

  async play(): Promise<void> {
    if (this.isPlaying || !this.snapshot) return;
    const { ctx, master } = this.ensureAudio();
    await ctx.resume();
    this.bus = ctx.createGain();
    this.bus.connect(master);
    this.anchorTime = ctx.currentTime + START_DELAY;
    this.anchorTick = 0;
    this.scheduledUntil = 0;
    this.isPlaying = true;
    this.schedule();
    this.timer = setInterval(() => this.schedule(), SCHEDULER_INTERVAL);
    this.frame = requestAnimationFrame(this.tickPosition);
    for (const listener of this.playingListeners) listener(true);
  }

  stop(): void {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    clearInterval(this.timer);
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.bus?.disconnect();
    this.bus = null;
    this.emitPosition(null);
    for (const listener of this.playingListeners) listener(false);
  }

  preview(element: string, velocity: Velocity): void {
    const kitElement = this.snapshot?.kit.find((e) => e.id === element);
    if (!kitElement || !this.snapshot) return;
    const { ctx, synth, master } = this.ensureAudio();
    void ctx.resume();
    const midi = velocityToMidi(velocity, this.snapshot.velocities);
    synth.play(voiceFor(kitElement), ctx.currentTime, midi, master);
  }

  onPosition(listener: (position: PlaybackPosition | null) => void): () => void {
    this.positionListeners.add(listener);
    return () => this.positionListeners.delete(listener);
  }

  onPlayingChange(listener: (playing: boolean) => void): () => void {
    this.playingListeners.add(listener);
    return () => this.playingListeners.delete(listener);
  }

  private ensureAudio() {
    if (!this.audio) {
      const ctx = new AudioContext({ latencyHint: 'interactive' });
      const compressor = ctx.createDynamicsCompressor();
      compressor.connect(ctx.destination);
      const master = ctx.createGain();
      master.gain.value = 0.8;
      master.connect(compressor);
      this.audio = { ctx, synth: new DrumSynth(ctx), master };
    }
    return this.audio;
  }

  private secondsPerTick(): number {
    return tickSeconds(this.snapshot?.tempo ?? 120);
  }

  private timeOf(tick: number): number {
    return this.anchorTime + (tick - this.anchorTick) * this.secondsPerTick();
  }

  private tickAt(time: number): number {
    return this.anchorTick + (time - this.anchorTime) / this.secondsPerTick();
  }

  private schedule(): void {
    const s = this.snapshot;
    if (!this.isPlaying || !s || !this.audio || !this.bus) return;
    const { ctx, synth } = this.audio;
    const until = this.tickAt(ctx.currentTime + LOOKAHEAD);
    if (until <= this.scheduledUntil) return;

    const kit = new Map(s.kit.map((e) => [e.id, e]));
    for (const event of collectEvents(s, this.scheduledUntil, until)) {
      const time = Math.max(ctx.currentTime, this.timeOf(event.tick));
      if (event.kind === 'click') {
        synth.click(event.level, time, this.bus);
      } else {
        const element = kit.get(event.element);
        if (element) synth.play(voiceFor(element), time, event.velocity, this.bus);
      }
    }
    this.scheduledUntil = until;
  }

  private readonly tickPosition = (): void => {
    const s = this.snapshot;
    if (!this.isPlaying || !this.audio || !s) return;
    const { ctx } = this.audio;
    const heardAt = ctx.currentTime - (ctx.outputLatency || 0);
    const tick = this.tickAt(heardAt);

    if (!s.loop && tick >= layout(s).total) {
      this.emitPosition(null);
      // Let the last notes ring, then stop.
      if (heardAt >= this.timeOf(layout(s).total) + END_TAIL) {
        this.stop();
        return;
      }
    } else {
      this.emitPosition(locate(s, tick));
    }
    this.frame = requestAnimationFrame(this.tickPosition);
  };

  private emitPosition(position: PlaybackPosition | null): void {
    for (const listener of this.positionListeners) listener(position);
  }
}
