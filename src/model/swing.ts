import { PPQ } from './time';
import type { Tick } from './types';

/**
 * Applies swing to a position.
 *
 * Notes are taken in pairs (two 8ths or two 16ths). At 0 % the pair is straight; at 100 % the
 * second note of the pair lands on the last third (triplet feel). Positions in between are
 * stretched linearly, so off-grid hits move smoothly too. Pairs that are cut by the end of the
 * pattern (odd meters) are left straight.
 *
 * @param amount 0–100
 * @param swingUnit 8 or 16
 * @param patternLength length of the pattern, in ticks
 */
export function applySwing(
  tick: Tick,
  amount: number,
  swingUnit: 8 | 16,
  patternLength: Tick,
): number {
  const a = Math.min(100, Math.max(0, amount)) / 100;
  if (a === 0) return tick;
  const pair = swingUnit === 8 ? PPQ : PPQ / 2;
  const pairStart = Math.floor(tick / pair) * pair;
  if (pairStart + pair > patternLength) return tick;

  const half = pair / 2;
  // Straight = 1/2 of the pair, full swing = 2/3 of the pair.
  const swungHalf = pair * (0.5 + a / 6);
  const t = tick - pairStart;
  const moved =
    t < half ? (t * swungHalf) / half : swungHalf + ((t - half) * (pair - swungHalf)) / half;
  return pairStart + moved;
}
