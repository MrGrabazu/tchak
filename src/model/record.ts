import { setHit } from './project';
import { gridStep, quantize, tickSeconds } from './time';
import type { Pattern, Tick, Velocity } from './types';

/**
 * Live recording into a looping pattern.
 *
 * While recording, the pattern loops: absolute tick `n × length` is the start of pass n.
 * Before tick 0 comes the count-in (negative ticks).
 */

export interface LiveHitPlace {
  /** Which pass of the loop the hit belongs to (0 = first pass after the count-in). */
  pass: number;
  /** Position inside the pattern. */
  tick: Tick;
}

/**
 * Where a hit played live lands in the pattern.
 *
 * A hit snapped past the end of the loop belongs to the start of the next pass, so a slightly
 * early downbeat (even at the end of the count-in) lands on beat 1.
 *
 * @param absTick timeline position heard when the key was pressed (may be negative)
 * @param strength 0 = keep the timing as played, 1 = snap to the grid
 * @returns null for hits too early (during the count-in)
 */
export function placeLiveHit(
  absTick: number,
  length: Tick,
  gridDivision: number,
  strength: number,
): LiveHitPlace | null {
  if (length <= 0 || !Number.isFinite(absTick)) return null;
  let pass = Math.floor(absTick / length);
  let tick = quantize(absTick - pass * length, gridDivision, strength);
  if (tick >= length) {
    tick -= length;
    pass += 1;
  }
  return pass < 0 ? null : { pass, tick };
}

/**
 * How far a hit played live was from the nearest grid line, before quantization, in ticks:
 * negative = early, positive = late (early/late indicator of the take bar).
 *
 * @param absTick timeline position heard when the key was pressed (may be negative)
 */
export function liveHitOffset(absTick: number, gridDivision: number): Tick {
  if (!Number.isFinite(absTick)) return 0;
  const step = gridStep(gridDivision);
  return absTick - Math.round(absTick / step) * step;
}

/** A tick offset in milliseconds at a tempo (quarter notes per minute). */
export function ticksToMs(ticks: Tick, tempo: number): number {
  return ticks * tickSeconds(tempo) * 1000;
}

/**
 * Adds a recorded hit. With `replaceElement`, the element's other hits are removed first
 * (replace mode, first time the element is played in a take).
 */
export function recordHit(
  pattern: Pattern,
  element: string,
  tick: Tick,
  velocity: Velocity,
  replaceElement: boolean,
): Pattern {
  const base = replaceElement
    ? { ...pattern, hits: pattern.hits.filter((h) => h.element !== element) }
    : pattern;
  return setHit(base, element, tick, velocity);
}
