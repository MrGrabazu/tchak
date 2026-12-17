import type { Pattern, Tick, TimeSignature } from './types';

/**
 * Ticks per quarter note. 960 is divisible by 2, 3, 4, 5, 6, 8, 10, 12, 15, 16, 20, 24, 32…
 * so every common subdivision lands on an integer.
 */
export const PPQ = 960;

/** Length of the time signature's unit (denominator) in ticks: 4 → quarter, 8 → eighth. */
export function unitTicks([, unit]: TimeSignature): Tick {
  return (PPQ * 4) / unit;
}

export function ticksPerBar(ts: TimeSignature): Tick {
  return ts[0] * unitTicks(ts);
}

export function patternLength(p: Pick<Pattern, 'bars' | 'timeSignature'>): Tick {
  return p.bars * ticksPerBar(p.timeSignature);
}

/** Compound meter (6/8, 9/8, 12/8): the beat is a dotted quarter. */
export function isCompound([beats, unit]: TimeSignature): boolean {
  return unit === 8 && beats % 3 === 0 && beats > 3;
}

/** Length of one beat (for bar numbering and the metronome). */
export function beatTicks(ts: TimeSignature): Tick {
  return isCompound(ts) ? unitTicks(ts) * 3 : unitTicks(ts);
}

export function beatsPerBar(ts: TimeSignature): number {
  return ticksPerBar(ts) / beatTicks(ts);
}

/** Size of one grid cell, in ticks. */
export function gridStep(gridDivision: number): Tick {
  const step = PPQ / gridDivision;
  if (!Number.isInteger(step) || step <= 0) {
    throw new RangeError(`Unsupported grid division: ${gridDivision} per quarter note`);
  }
  return step;
}

/** Number of grid cells in the pattern. */
export function gridCells(p: Pick<Pattern, 'bars' | 'timeSignature' | 'gridDivision'>): number {
  return Math.ceil(patternLength(p) / gridStep(p.gridDivision));
}

export function cellToTick(cell: number, gridDivision: number): Tick {
  return cell * gridStep(gridDivision);
}

/** Nearest grid cell to a tick. */
export function tickToCell(tick: Tick, gridDivision: number): number {
  return Math.round(tick / gridStep(gridDivision));
}

/**
 * Snaps a tick to the grid.
 * @param strength 0 = leave it, 1 = snap fully; in between = "keep the feel".
 */
export function quantize(tick: Tick, gridDivision: number, strength = 1): Tick {
  const s = Math.min(1, Math.max(0, strength));
  const target = cellToTick(tickToCell(tick, gridDivision), gridDivision);
  return Math.round(tick + (target - tick) * s);
}

/** Duration of one tick in seconds at the given tempo (quarter note = 1 beat). */
export function tickSeconds(tempo: number): number {
  return 60 / tempo / PPQ;
}
