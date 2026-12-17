import { DEFAULT_VELOCITIES } from './kit';
import { PPQ, patternLength } from './time';
import type {
  Hit,
  KitElement,
  Pattern,
  Project,
  SongSection,
  Velocity,
  VelocityMap,
} from './types';

/** `.tchak` file format version. Bump it (with a migration) on every breaking change. */
export const FORMAT_VERSION = 1;
export const FILE_EXTENSION = 'tchak';

interface TchakFile {
  app: 'tchak';
  format: number;
  project: Project;
}

export function serializeProject(project: Project): string {
  const file: TchakFile = { app: 'tchak', format: FORMAT_VERSION, project };
  return JSON.stringify(file, null, 2);
}

/** Why a file could not be opened. The UI translates it (`fileError.<code>`). */
export type TchakFileErrorCode = 'invalidJson' | 'notTchak' | 'newerFormat' | 'corrupt';

export class TchakFileError extends Error {
  override name = 'TchakFileError';
  constructor(
    readonly code: TchakFileErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Reads a `.tchak` file. Throws `TchakFileError` when the content is not recognized.
 *
 * The project is checked field by field, so a damaged file is refused here instead of
 * breaking the editor later. Optional settings missing from the file get their defaults.
 */
export function parseProject(text: string): Project {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new TchakFileError('invalidJson', 'File is not valid JSON');
  }
  if (!isRecord(data) || data.app !== 'tchak' || typeof data.format !== 'number') {
    throw new TchakFileError('notTchak', 'File is not a Tchak project');
  }
  if (data.format > FORMAT_VERSION) {
    throw new TchakFileError(
      'newerFormat',
      `Project format ${data.format} is newer than supported format ${FORMAT_VERSION}`,
    );
  }
  return readProject(data.project);
}

// ---------- validation ----------

class Corrupt extends Error {}

function fail(what: string): never {
  throw new Corrupt(what);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isPositiveInt = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0;

function record(v: unknown, what: string): Record<string, unknown> {
  return isRecord(v) ? v : fail(what);
}

function list(v: unknown, what: string): unknown[] {
  return Array.isArray(v) ? v : fail(what);
}

function string(v: unknown, what: string): string {
  return typeof v === 'string' ? v : fail(what);
}

function readVelocity(v: unknown): Velocity {
  if (v === 'ghost' || v === 'normal' || v === 'accent') return v;
  if (isNumber(v) && v >= 1 && v <= 127) return v;
  return fail('velocity');
}

function readHit(v: unknown, length: number): Hit {
  const h = record(v, 'hit');
  const tick = h.tick;
  if (!Number.isInteger(tick) || (tick as number) < 0 || (tick as number) >= length) fail('tick');
  return {
    element: string(h.element, 'hit element'),
    tick: tick as number,
    velocity: readVelocity(h.velocity),
  };
}

function readPattern(v: unknown): Pattern {
  const p = record(v, 'pattern');
  const ts = list(p.timeSignature, 'time signature');
  const [beats, unit] = ts;
  if (
    ts.length !== 2 ||
    !isPositiveInt(beats) ||
    !(unit === 2 || unit === 4 || unit === 8 || unit === 16)
  ) {
    fail('time signature');
  }
  if (!isPositiveInt(p.bars)) fail('bars');
  if (!isPositiveInt(p.gridDivision) || PPQ % (p.gridDivision as number) !== 0) fail('grid');
  const pattern: Pattern = {
    id: string(p.id, 'pattern id'),
    name: string(p.name, 'pattern name'),
    bars: p.bars as number,
    timeSignature: [beats as number, unit as number],
    gridDivision: p.gridDivision as number,
    hits: [],
  };
  if (p.grouping !== undefined) {
    const grouping = list(p.grouping, 'grouping');
    if (!grouping.every(isPositiveInt)) fail('grouping');
    pattern.grouping = grouping as number[];
  }
  const length = patternLength(pattern);
  pattern.hits = list(p.hits, 'hits').map((h) => readHit(h, length));
  return pattern;
}

function readKitElement(v: unknown): KitElement {
  const e = record(v, 'kit element');
  const note = e.midiNote;
  if (!Number.isInteger(note) || (note as number) < 0 || (note as number) > 127) fail('MIDI note');
  const element: KitElement = {
    id: string(e.id, 'kit element id'),
    midiNote: note as number,
    visible: e.visible !== false,
  };
  if (e.name !== undefined) element.name = string(e.name, 'kit element name');
  if (e.key !== undefined) element.key = string(e.key, 'key');
  return element;
}

function readSection(v: unknown): SongSection {
  const s = record(v, 'song section');
  if (!isPositiveInt(s.repeat)) fail('repeat');
  return { patternId: string(s.patternId, 'section pattern'), repeat: s.repeat as number };
}

function readVelocities(v: unknown): VelocityMap {
  if (v === undefined) return { ...DEFAULT_VELOCITIES };
  const m = record(v, 'velocities');
  const level = (x: unknown) => (isNumber(x) && x >= 1 && x <= 127 ? x : fail('velocities'));
  return { ghost: level(m.ghost), normal: level(m.normal), accent: level(m.accent) };
}

function readProject(v: unknown): Project {
  try {
    const p = record(v, 'project');
    if (!isNumber(p.tempo) || p.tempo <= 0) fail('tempo');
    const patterns = list(p.patterns, 'patterns').map(readPattern);
    if (patterns.length === 0) fail('no pattern');
    const ids = new Set(patterns.map((x) => x.id));
    if (ids.size !== patterns.length) fail('duplicate pattern id');
    const swing = p.swing === undefined ? 0 : p.swing;
    if (!isNumber(swing) || swing < 0 || swing > 100) fail('swing');
    const swingUnit = p.swingUnit === undefined ? 16 : p.swingUnit;
    if (swingUnit !== 8 && swingUnit !== 16) fail('swing unit');
    return {
      name: string(p.name ?? '', 'project name'),
      tempo: p.tempo,
      swing,
      swingUnit,
      velocities: readVelocities(p.velocities),
      kit: list(p.kit, 'kit').map(readKitElement),
      patterns,
      // A section whose pattern is gone cannot be played or shown: drop it.
      song: list(p.song, 'song')
        .map(readSection)
        .filter((s) => ids.has(s.patternId)),
    };
  } catch (e) {
    if (e instanceof Corrupt) {
      throw new TchakFileError('corrupt', `Project is incomplete or corrupt (${e.message})`);
    }
    throw e;
  }
}
