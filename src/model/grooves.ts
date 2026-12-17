import { createPattern, setHit } from './project';
import { gridStep, ticksPerBar } from './time';
import type { Pattern, TimeSignature, VelocityLevel } from './types';

/**
 * Starter grooves.
 *
 * Each row is written one character per grid cell: `X` accent, `x` normal, `g` ghost note,
 * `-` nothing. Spaces only help reading (one group per beat) and are ignored.
 * The names are translated by the UI (`grooves.<id>`).
 */
export interface Groove {
  id: string;
  timeSignature: TimeSignature;
  /** Cells per quarter note. */
  gridDivision: number;
  /** Length of the written rows, in bars. */
  bars: number;
  rows: Record<string, string>;
}

export const GROOVES = [
  {
    id: 'rock',
    timeSignature: [4, 4],
    gridDivision: 4,
    bars: 1,
    rows: {
      hh_closed: 'X-x- X-x- X-x- X-x-',
      snare: '---- X--- ---- X---',
      kick: 'X--- ---- X-x- ----',
    },
  },
  {
    id: 'halfTime',
    timeSignature: [4, 4],
    gridDivision: 4,
    bars: 1,
    rows: {
      hh_closed: 'X-x- x-x- X-x- x-x-',
      snare: '---- ---- X--- ----',
      kick: 'X--- --x- ---- --x-',
    },
  },
  {
    id: 'funk',
    timeSignature: [4, 4],
    gridDivision: 4,
    bars: 1,
    rows: {
      hh_closed: 'Xxxx Xxxx Xxxx Xxxx',
      snare: '---- X--g -g-- X--g',
      kick: 'X-x- --x- --x- -x--',
    },
  },
  {
    id: 'disco',
    timeSignature: [4, 4],
    gridDivision: 4,
    bars: 1,
    rows: {
      hh_open: '--x- --x- --x- --x-',
      hh_closed: 'x--- x--- x--- x---',
      snare: '---- X--- ---- X---',
      kick: 'x--- x--- x--- x---',
    },
  },
  {
    id: 'shuffle',
    timeSignature: [4, 4],
    gridDivision: 3,
    bars: 1,
    rows: {
      hh_closed: 'X-x X-x X-x X-x',
      snare: '--- X-g --- X-g',
      kick: 'x-- --- x-- ---',
    },
  },
  {
    id: 'bossa',
    timeSignature: [4, 4],
    gridDivision: 4,
    bars: 1,
    rows: {
      ride: 'x-x- x-x- x-x- x-x-',
      rimshot: 'x--x --x- --x- -x--',
      kick: 'x--x x--x x--x x--x',
    },
  },
  {
    id: 'reggae',
    timeSignature: [4, 4],
    gridDivision: 3,
    bars: 1,
    rows: {
      hh_closed: 'x-x x-x x-x x-x',
      rimshot: '--- --- X-- ---',
      kick: '--- --- X-- ---',
    },
  },
  {
    id: 'metal',
    timeSignature: [4, 4],
    gridDivision: 4,
    bars: 1,
    rows: {
      crash: 'X--- ---- ---- ----',
      ride: '---- X--- X--- X---',
      snare: '---- X--- ---- X---',
      kick: 'xxxx xxxx xxxx xxxx',
    },
  },
  {
    id: 'ballad68',
    timeSignature: [6, 8],
    gridDivision: 2,
    bars: 1,
    rows: {
      hh_closed: 'Xxx Xxx',
      snare: '--- X--',
      kick: 'X-- --x',
    },
  },
  {
    id: 'blues128',
    timeSignature: [12, 8],
    gridDivision: 2,
    bars: 1,
    rows: {
      ride: 'Xxx Xxx Xxx Xxx',
      hh_pedal: '--- x-- --- x--',
      snare: '--- X-- --- X--',
      kick: 'x-- --x x-- ---',
    },
  },
] as const satisfies readonly Groove[];

export type GrooveId = (typeof GROOVES)[number]['id'];

const LEVELS: Record<string, VelocityLevel> = { X: 'accent', x: 'normal', g: 'ghost' };

export function grooveById(id: string): Groove | undefined {
  return GROOVES.find((g) => g.id === id);
}

/** Cells of one written row, spaces removed. */
export function grooveCells(row: string): string[] {
  return [...row.replace(/\s/g, '')];
}

/**
 * Writes a groove over a whole pattern (repeated to fill every bar), with the groove's meter
 * and grid. What the pattern had before is replaced.
 */
export function fillWithGroove(pattern: Pattern, groove: Groove): Pattern {
  let p: Pattern = {
    ...pattern,
    timeSignature: groove.timeSignature,
    gridDivision: groove.gridDivision,
    grouping: undefined,
    hits: [],
  };
  const step = gridStep(groove.gridDivision);
  const length = groove.bars * ticksPerBar(groove.timeSignature);
  for (let start = 0; start < pattern.bars * ticksPerBar(groove.timeSignature); start += length) {
    for (const [element, row] of Object.entries(groove.rows)) {
      grooveCells(row).forEach((c, cell) => {
        const level = LEVELS[c];
        const tick = start + cell * step;
        if (level && tick < pattern.bars * ticksPerBar(groove.timeSignature)) {
          p = setHit(p, element, tick, level);
        }
      });
    }
  }
  return p;
}

/** A new pattern playing a groove: two bars for a one-bar groove, room for a fill. */
export function groovePattern(groove: Groove, name: string): Pattern {
  const bars = groove.bars === 1 ? 2 : groove.bars;
  return fillWithGroove(createPattern({ name, bars, timeSignature: groove.timeSignature }), groove);
}

/** Basic rock beat over a whole pattern (the beat a new session starts with). */
export function basicRockGroove(pattern: Pattern): Pattern {
  return fillWithGroove(pattern, GROOVES[0]);
}
