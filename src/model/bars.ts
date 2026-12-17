import { patternLength, ticksPerBar } from './time';
import type { Hit, Pattern, Tick } from './types';

/**
 * Pure operations on ranges of bars: copy, cut, paste, clear, and the slice played when
 * looping a selection.
 */

/** Copied bars: hits relative to the start of the copy. */
export interface BarClip {
  length: Tick;
  hits: Hit[];
}

/** First tick (inclusive) and last tick (exclusive) of bars `from`…`to` (0-based, inclusive). */
export function barRange(pattern: Pattern, from: number, to: number): [Tick, Tick] {
  const bar = ticksPerBar(pattern.timeSignature);
  const first = Math.max(0, Math.min(from, to));
  const last = Math.min(pattern.bars - 1, Math.max(from, to));
  return [first * bar, (last + 1) * bar];
}

const sortHits = (hits: Hit[]) =>
  hits.sort((a, b) => a.tick - b.tick || a.element.localeCompare(b.element));

export function copyRange(pattern: Pattern, start: Tick, end: Tick): BarClip {
  return {
    length: end - start,
    hits: pattern.hits
      .filter((h) => h.tick >= start && h.tick < end)
      .map((h) => ({ ...h, tick: h.tick - start })),
  };
}

export function clearRange(pattern: Pattern, start: Tick, end: Tick): Pattern {
  const hits = pattern.hits.filter((h) => h.tick < start || h.tick >= end);
  return hits.length === pattern.hits.length ? pattern : { ...pattern, hits };
}

/**
 * Pastes a clip at `at`, replacing what was there over the clip's length. What would go past
 * the end of the pattern is dropped.
 */
export function pasteClip(pattern: Pattern, clip: BarClip, at: Tick): Pattern {
  const length = patternLength(pattern);
  const end = Math.min(length, at + clip.length);
  const kept = pattern.hits.filter((h) => h.tick < at || h.tick >= end);
  const pasted = clip.hits.map((h) => ({ ...h, tick: h.tick + at })).filter((h) => h.tick < end);
  return { ...pattern, hits: sortHits([...kept, ...pasted]) };
}

/** Bars `from`…`to` as a pattern of their own (same id), to loop a selection. */
export function slicePattern(pattern: Pattern, from: number, to: number): Pattern {
  const [start, end] = barRange(pattern, from, to);
  const bars = Math.round((end - start) / ticksPerBar(pattern.timeSignature));
  return { ...pattern, bars, hits: copyRange(pattern, start, end).hits };
}
