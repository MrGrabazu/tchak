import { createDefaultKit, DEFAULT_VELOCITIES } from './kit';
import { gridStep, patternLength } from './time';
import type {
  Hit,
  Pattern,
  Project,
  Tick,
  TimeSignature,
  Velocity,
  VelocityLevel,
  VelocityMap,
} from './types';

/**
 * Pure operations on the model: they never mutate their arguments and always return new
 * objects (ready for the store's undo/redo).
 *
 * Names passed in (patterns, projects) are user data: the UI supplies them already translated.
 */

let idCounter = 0;
export function newId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

export interface PatternOptions {
  name?: string;
  bars?: number;
  timeSignature?: TimeSignature;
  gridDivision?: number;
}

export function createPattern(opts: PatternOptions = {}): Pattern {
  return {
    id: newId('pattern'),
    name: opts.name ?? 'Pattern 1',
    bars: opts.bars ?? 1,
    timeSignature: opts.timeSignature ?? [4, 4],
    gridDivision: opts.gridDivision ?? 4,
    hits: [],
  };
}

export interface ProjectOptions {
  name?: string;
  firstPatternName?: string;
}

export function createProject(opts: ProjectOptions = {}): Project {
  const pattern = createPattern({ name: opts.firstPatternName ?? 'Verse', bars: 2 });
  return {
    name: opts.name ?? 'Untitled',
    tempo: 96,
    swing: 0,
    swingUnit: 16,
    velocities: { ...DEFAULT_VELOCITIES },
    kit: createDefaultKit(),
    patterns: [pattern],
    song: [{ patternId: pattern.id, repeat: 1 }],
  };
}

function compareHits(a: Hit, b: Hit): number {
  return a.tick - b.tick || a.element.localeCompare(b.element);
}

export function findHit(pattern: Pattern, element: string, tick: Tick): Hit | undefined {
  return pattern.hits.find((h) => h.element === element && h.tick === tick);
}

/** Places (or replaces) a hit; `velocity = null` removes it. */
export function setHit(
  pattern: Pattern,
  element: string,
  tick: Tick,
  velocity: Velocity | null,
): Pattern {
  if (tick < 0 || tick >= patternLength(pattern)) {
    throw new RangeError(`Tick ${tick} is outside pattern "${pattern.name}"`);
  }
  const others = pattern.hits.filter((h) => !(h.element === element && h.tick === tick));
  const hits = velocity === null ? others : [...others, { element, tick, velocity }];
  return { ...pattern, hits: hits.sort(compareHits) };
}

/**
 * The hit shown in a grid cell: the one exactly on the cell, otherwise the first one within
 * half a cell (off-grid hits recorded live, or placed with another grid).
 */
export function hitInCell(
  pattern: Pattern,
  element: string,
  cell: number,
  gridDivision = pattern.gridDivision,
): Hit | undefined {
  const step = gridStep(gridDivision);
  const tick = cell * step;
  return (
    findHit(pattern, element, tick) ??
    pattern.hits.find(
      (h) => h.element === element && h.tick >= tick - step / 2 && h.tick < tick + step / 2,
    )
  );
}

/**
 * Sets the raw MIDI velocity (rounded, kept in 1–127) of an existing hit (velocity lane).
 * Returns the pattern itself when there is no such hit or nothing changes.
 */
export function setHitVelocity(
  pattern: Pattern,
  element: string,
  tick: Tick,
  velocity: number,
): Pattern {
  const index = pattern.hits.findIndex((h) => h.element === element && h.tick === tick);
  const hit = pattern.hits[index];
  if (!hit || !Number.isFinite(velocity)) return pattern;
  const value = Math.min(127, Math.max(1, Math.round(velocity)));
  if (hit.velocity === value) return pattern;
  const hits = [...pattern.hits];
  hits[index] = { ...hit, velocity: value };
  return { ...pattern, hits };
}

/** Mouse click cycle: empty → normal → accent → ghost → empty. */
export const CLICK_CYCLE: Record<VelocityLevel | 'none', VelocityLevel | null> = {
  none: 'normal',
  normal: 'accent',
  accent: 'ghost',
  ghost: null,
};

export function cycleHit(pattern: Pattern, element: string, tick: Tick): Pattern {
  const current = findHit(pattern, element, tick)?.velocity;
  const level: VelocityLevel | 'none' =
    current === undefined ? 'none' : typeof current === 'number' ? 'normal' : current;
  return setHit(pattern, element, tick, CLICK_CYCLE[level]);
}

/** Changes a pattern's length; hits past the new end are dropped. */
export function resizePattern(pattern: Pattern, bars: number, timeSignature?: TimeSignature) {
  const next = { ...pattern, bars, timeSignature: timeSignature ?? pattern.timeSignature };
  const end = patternLength(next);
  return { ...next, hits: pattern.hits.filter((h) => h.tick < end) };
}

/**
 * Copies a pattern (new id) and inserts it right after the original.
 * @param name Name of the copy (translated by the UI). Defaults to "<name> (copy)".
 */
export function duplicatePattern(project: Project, patternId: string, name?: string): Project {
  const index = project.patterns.findIndex((p) => p.id === patternId);
  const source = project.patterns[index];
  if (!source) throw new Error(`Pattern not found: ${patternId}`);
  const copy: Pattern = {
    ...source,
    id: newId('pattern'),
    name: name ?? `${source.name} (copy)`,
    hits: source.hits.map((h) => ({ ...h })),
  };
  const patterns = [...project.patterns];
  patterns.splice(index + 1, 0, copy);
  return { ...project, patterns };
}

/** Stroke level closest to a velocity (raw velocities from an electronic kit included). */
export function velocityLevel(v: Velocity, map: VelocityMap): VelocityLevel {
  if (typeof v !== 'number') return v;
  const levels: VelocityLevel[] = ['ghost', 'normal', 'accent'];
  return levels.reduce((best, l) => (Math.abs(map[l] - v) < Math.abs(map[best] - v) ? l : best));
}

/** MIDI velocity 1–127 of a hit. */
export function velocityToMidi(v: Velocity, map: VelocityMap): number {
  const raw = typeof v === 'number' ? v : map[v];
  return Math.min(127, Math.max(1, Math.round(raw)));
}
