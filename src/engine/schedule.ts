import {
  applySwing,
  barClicks,
  patternGrouping,
  patternLength,
  ticksPerBar,
  velocityToMidi,
  type ClickLevel,
} from '../model';
import type { PlaybackSnapshot } from './types';

export type ScheduledEvent =
  | { kind: 'hit'; tick: number; element: string; velocity: number }
  | { kind: 'click'; tick: number; level: ClickLevel };

/**
 * Events to play between two positions on the looping timeline, in absolute ticks
 * (tick 0 = start of the first loop; tick `n × pattern length` = start of loop n).
 * Swing is applied to hits, never to metronome clicks. Result is sorted by tick.
 *
 * @param from inclusive
 * @param to exclusive
 */
export function collectEvents(s: PlaybackSnapshot, from: number, to: number): ScheduledEvent[] {
  const length = patternLength(s.pattern);
  if (to <= from || length <= 0) return [];

  const inKit = new Set(s.kit.map((e) => e.id));
  const hits = s.pattern.hits
    .filter((h) => inKit.has(h.element))
    .map((h) => ({
      offset: applySwing(h.tick, s.swing, s.swingUnit, length),
      element: h.element,
      velocity: velocityToMidi(h.velocity, s.velocities),
    }));

  const barLength = ticksPerBar(s.pattern.timeSignature);
  const clicks = s.metronome.enabled
    ? Array.from({ length: s.pattern.bars }).flatMap((_, bar) =>
        barClicks(
          s.pattern.timeSignature,
          patternGrouping(s.pattern),
          s.metronome.clickEveryEighth,
        ).map((c) => ({ ...c, offset: bar * barLength + c.tick })),
      )
    : [];

  const events: ScheduledEvent[] = [];
  for (let loop = Math.floor(from / length); loop * length < to; loop++) {
    const start = loop * length;
    for (const h of hits) {
      const tick = start + h.offset;
      if (tick >= from && tick < to) {
        events.push({ kind: 'hit', tick, element: h.element, velocity: h.velocity });
      }
    }
    for (const c of clicks) {
      const tick = start + c.offset;
      if (tick >= from && tick < to) events.push({ kind: 'click', tick, level: c.level });
    }
  }
  return events.sort((a, b) => a.tick - b.tick);
}
