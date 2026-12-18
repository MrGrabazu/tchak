/**
 * What the native engine plays, compiled from a playback snapshot: the musical rules (song
 * order, swing, metronome, mute/solo, count-in) stay here, in `schedule.ts`; the engine only
 * receives events in ticks, as `[tick, sound, velocity]`.
 */
import {
  collectEvents,
  countInEvents,
  countInLength,
  layout,
  type ScheduledEvent,
} from './schedule';
import { soundOfClick, synthSoundOf, type SoundOf } from './synthBank';
import type { PlaybackSnapshot } from './types';

/** `[tick, sound index, MIDI velocity]` */
export type EngineEvent = [number, number, number];

export interface EngineProgram {
  tempo: number;
  /** Length of one run of the sequence, in ticks. */
  total: number;
  looping: boolean;
  events: EngineEvent[];
}

/** Metronome clicks play at full level: their loudness is in the click sounds. */
const CLICK_VELOCITY = 127;

function toEngine(events: ScheduledEvent[], s: PlaybackSnapshot, soundOf: SoundOf): EngineEvent[] {
  const kit = new Map(s.kit.map((e) => [e.id, e]));
  return events.flatMap((e): EngineEvent[] => {
    if (e.kind === 'click') return [[e.tick, soundOfClick(e.level), CLICK_VELOCITY]];
    const element = kit.get(e.element);
    return element ? [[e.tick, soundOf(element), e.velocity]] : [];
  });
}

/** @param soundOf which sound each element plays (depends on the kit in use) */
export function compileProgram(
  s: PlaybackSnapshot,
  soundOf: SoundOf = synthSoundOf,
): EngineProgram {
  const { total } = layout(s);
  return {
    tempo: s.tempo,
    total,
    looping: s.loop,
    events: total > 0 ? toEngine(collectEvents(s, 0, total), s, soundOf) : [],
  };
}

/** Clicks of a count-in of `bars` bars (negative ticks) and its length in ticks. */
export function compileCountIn(
  s: PlaybackSnapshot,
  bars: number,
): { events: EngineEvent[]; ticks: number } {
  const ticks = countInLength(s, bars);
  return { events: toEngine(countInEvents(s, bars, -ticks, 0), s, synthSoundOf), ticks };
}
