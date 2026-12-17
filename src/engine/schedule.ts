import {
  applySwing,
  barClicks,
  beatTicks,
  patternGrouping,
  patternLength,
  ticksPerBar,
  velocityToMidi,
  type ClickLevel,
  type Pattern,
} from '../model';
import type { PlaybackPosition, PlaybackSnapshot } from './types';

export type ScheduledEvent =
  | { kind: 'hit'; tick: number; element: string; velocity: number }
  | { kind: 'click'; tick: number; level: ClickLevel };

/** One pass of a pattern on the timeline. */
export interface Occurrence {
  sectionIndex: number;
  repeatIndex: number;
  pattern: Pattern;
  /** Start on the timeline, in ticks. */
  start: number;
  length: number;
  /** See `SequenceItem.offset`. */
  offset: number;
}

/** Every pattern pass of the sequence, in order, and the total length of one run. */
export function layout(s: PlaybackSnapshot): { occurrences: Occurrence[]; total: number } {
  const occurrences: Occurrence[] = [];
  let start = 0;
  s.sequence.forEach((item, sectionIndex) => {
    const length = patternLength(item.pattern);
    for (let repeatIndex = 0; repeatIndex < item.repeat; repeatIndex++) {
      occurrences.push({
        sectionIndex,
        repeatIndex,
        pattern: item.pattern,
        start,
        length,
        offset: item.offset ?? 0,
      });
      start += length;
    }
  });
  return { occurrences, total: start };
}

export function isAudible(s: Pick<PlaybackSnapshot, 'muted' | 'solo'>, element: string): boolean {
  return s.solo.length > 0 ? s.solo.includes(element) : !s.muted.includes(element);
}

/** Events of one pass of a pattern, relative to its start. */
function patternEvents(pattern: Pattern, s: PlaybackSnapshot): ScheduledEvent[] {
  const length = patternLength(pattern);
  const inKit = new Set(s.kit.map((e) => e.id));
  const events: ScheduledEvent[] = pattern.hits
    .filter((h) => inKit.has(h.element) && isAudible(s, h.element))
    .map((h) => ({
      kind: 'hit' as const,
      tick: applySwing(h.tick, s.swing, s.swingUnit, length),
      element: h.element,
      velocity: velocityToMidi(h.velocity, s.velocities),
    }));

  if (s.metronome.enabled) {
    const bar = ticksPerBar(pattern.timeSignature);
    const clicks = barClicks(
      pattern.timeSignature,
      patternGrouping(pattern),
      s.metronome.clickEveryEighth,
    );
    for (let b = 0; b < pattern.bars; b++) {
      for (const c of clicks)
        events.push({ kind: 'click', tick: b * bar + c.tick, level: c.level });
    }
  }
  return events;
}

/**
 * Events to play between two positions on the timeline, in absolute ticks
 * (tick 0 = start of the sequence; when looping, tick `n × total` = start of run n).
 * Swing is applied to hits, never to metronome clicks. Result is sorted by tick.
 *
 * @param from inclusive
 * @param to exclusive
 */
export function collectEvents(s: PlaybackSnapshot, from: number, to: number): ScheduledEvent[] {
  const { occurrences, total } = layout(s);
  if (to <= from || total <= 0) return [];

  const cache = new Map<Pattern, ScheduledEvent[]>();
  const eventsOf = (p: Pattern) => {
    let events = cache.get(p);
    if (!events) {
      events = patternEvents(p, s);
      cache.set(p, events);
    }
    return events;
  };

  const result: ScheduledEvent[] = [];
  const firstRun = s.loop ? Math.floor(from / total) : 0;
  const lastRun = s.loop ? Math.ceil(to / total) : 0;
  for (let run = firstRun; run <= lastRun; run++) {
    for (const occ of occurrences) {
      const start = run * total + occ.start;
      if (start >= to || start + occ.length <= from) continue;
      for (const e of eventsOf(occ.pattern)) {
        const tick = start + e.tick;
        if (tick >= from && tick < to) result.push({ ...e, tick });
      }
    }
  }
  return result.sort((a, b) => a.tick - b.tick);
}

/** Meter of the count-in: the first pattern's. */
function countInPattern(s: PlaybackSnapshot): Pattern | undefined {
  return s.sequence[0]?.pattern;
}

/** Length of a count-in of `bars` bars before the sequence, in ticks. */
export function countInLength(s: PlaybackSnapshot, bars: number): number {
  const pattern = countInPattern(s);
  return pattern && bars > 0 ? bars * ticksPerBar(pattern.timeSignature) : 0;
}

/**
 * Metronome clicks of the count-in, between two positions (negative ticks: the count-in ends
 * at tick 0). They play even when the metronome is off.
 */
export function countInEvents(
  s: PlaybackSnapshot,
  bars: number,
  from: number,
  to: number,
): ScheduledEvent[] {
  const pattern = countInPattern(s);
  const length = countInLength(s, bars);
  if (!pattern || length === 0) return [];
  const bar = ticksPerBar(pattern.timeSignature);
  const clicks = barClicks(
    pattern.timeSignature,
    patternGrouping(pattern),
    s.metronome.clickEveryEighth,
  );
  const result: ScheduledEvent[] = [];
  for (let b = 0; b < bars; b++) {
    for (const c of clicks) {
      const tick = -length + b * bar + c.tick;
      if (tick >= from && tick < to) result.push({ kind: 'click', tick, level: c.level });
    }
  }
  return result;
}

/** Beat being counted in at a (negative) tick: 1-based, out of the beats of the count-in. */
export function countInBeat(
  s: PlaybackSnapshot,
  bars: number,
  tick: number,
): { beat: number; beats: number } | null {
  const pattern = countInPattern(s);
  const length = countInLength(s, bars);
  if (!pattern || tick >= 0 || tick < -length) return null;
  const beat = beatTicks(pattern.timeSignature);
  return { beat: Math.floor((tick + length) / beat) + 1, beats: Math.round(length / beat) };
}

/** Playhead position for an absolute tick, or null past the end of a non-looping sequence. */
export function locate(s: PlaybackSnapshot, tick: number): PlaybackPosition | null {
  const { occurrences, total } = layout(s);
  if (total <= 0 || tick < 0 || (!s.loop && tick >= total)) return null;
  const t = tick % total;
  const occ = occurrences.find((o) => t >= o.start && t < o.start + o.length);
  if (!occ) return null;
  return {
    sectionIndex: occ.sectionIndex,
    repeatIndex: occ.repeatIndex,
    patternId: occ.pattern.id,
    patternTick: t - occ.start + occ.offset,
  };
}
