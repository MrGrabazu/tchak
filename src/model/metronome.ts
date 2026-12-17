import { PPQ, beatTicks, isCompound, ticksPerBar, unitTicks } from './time';
import type { Pattern, Tick, TimeSignature } from './types';

/**
 * Metronome and tempo display rules (validated 2026-12-17):
 * - Simple meters (x/4): one click per beat.
 * - Compound meters (6/8, 9/8, 12/8): one click per dotted quarter by default, tempo shown in
 *   dotted quarters; "click every eighth" clicks each eighth with the beats accented.
 * - Odd x/8 meters (5/8, 7/8…): one click per eighth, accent on each group start (2+2+3…).
 */

/** Default grouping of the bar's units. */
export function defaultGrouping(ts: TimeSignature): number[] {
  const [beats, unit] = ts;
  if (unit !== 8) return Array.from({ length: beats }, () => 1);
  if (isCompound(ts)) return Array.from({ length: beats / 3 }, () => 3);
  if (beats <= 3) return [beats];
  // Odd meters: groups of 2, ending with a 3 when the count is odd (5 → 2+3, 7 → 2+2+3).
  const groups = Array.from({ length: Math.floor(beats / 2) }, () => 2);
  if (beats % 2 === 1) groups[groups.length - 1] = 3;
  return groups;
}

export function isValidGrouping(grouping: readonly number[], ts: TimeSignature): boolean {
  return (
    grouping.length > 0 &&
    grouping.every((g) => Number.isInteger(g) && g > 0) &&
    grouping.reduce((a, b) => a + b, 0) === ts[0]
  );
}

export function patternGrouping(p: Pick<Pattern, 'timeSignature' | 'grouping'>): number[] {
  return p.grouping && isValidGrouping(p.grouping, p.timeSignature)
    ? [...p.grouping]
    : defaultGrouping(p.timeSignature);
}

/** Strong = first beat of the bar, medium = start of a group, weak = any other click. */
export type ClickLevel = 'strong' | 'medium' | 'weak';

export interface Click {
  tick: Tick;
  level: ClickLevel;
}

/** Metronome clicks of one bar, relative to the bar start. */
export function barClicks(
  ts: TimeSignature,
  grouping: readonly number[],
  clickEveryEighth: boolean,
): Click[] {
  const unit = unitTicks(ts);
  const groupStarts = new Set<Tick>();
  let pos = 0;
  for (const g of grouping) {
    groupStarts.add(pos * unit);
    pos += g;
  }
  const level = (tick: Tick): ClickLevel =>
    tick === 0 ? 'strong' : groupStarts.has(tick) ? 'medium' : 'weak';

  let step: Tick;
  if (ts[1] !== 8) step = beatTicks(ts);
  else if (isCompound(ts) && !clickEveryEighth) step = beatTicks(ts);
  else step = unit;

  const clicks: Click[] = [];
  for (let tick = 0; tick < ticksPerBar(ts); tick += step) {
    clicks.push({ tick, level: level(tick) });
  }
  // In simple x/4 meters every click is a group start: keep only the downbeat as accented.
  return ts[1] === 8
    ? clicks
    : clicks.map((c) => ({ ...c, level: c.tick === 0 ? 'strong' : 'weak' }));
}

/** Tempo as shown to the user, in the meter's beat unit (dotted quarter in 6/8). */
export function displayTempo(tempo: number, ts: TimeSignature): number {
  return (tempo * PPQ) / beatTicks(ts);
}

/** Inverse of `displayTempo`: converts a tempo typed by the user to quarter notes per minute. */
export function tempoFromDisplay(display: number, ts: TimeSignature): number {
  return (display * beatTicks(ts)) / PPQ;
}

/** Symbol of the beat unit shown next to the tempo: ♩, ♩. or ♪. */
export function beatUnitSymbol(ts: TimeSignature): string {
  const beat = beatTicks(ts);
  if (beat === PPQ) return '♩';
  if (beat === (PPQ * 3) / 2) return '♩.';
  if (beat === PPQ / 2) return '♪';
  if (beat === PPQ * 2) return '𝅗𝅥';
  return '♩';
}
