/**
 * Drum notation: turns a pattern's hits (ticks) into written bars (note values, rests,
 * tuplets), shared by the score view (VexFlow) and the MusicXML export.
 *
 * Conventions (percussion staff, as in most drum methods):
 * - two voices: hands (stems up) and feet (kick, hi-hat pedal; stems down);
 * - staff positions written as treble-clef pitches: kick F4, snare C5, toms E5 / D5 / A4,
 *   hi-hat G5 (x), ride F5 (x), crash A5 (x), hi-hat pedal D4 (x);
 * - hits are shown on the pattern's grid (off-grid hits are moved to the nearest cell);
 * - rhythms are written beat by beat, so beats always start with a new note or rest.
 */
import {
  DEFAULT_KIT,
  PPQ,
  beatTicks,
  isBuiltInElement,
  isCompound,
  patternLength,
  ticksPerBar,
  unitTicks,
  velocityLevel,
  type KitElement,
  type Pattern,
  type TimeSignature,
  type VelocityMap,
} from '../model';

export type Notehead = 'normal' | 'x' | 'circle-x' | 'diamond' | 'triangle';
export type DrumVoice = 'hands' | 'feet';

export interface StaffPosition {
  /** Written pitch of the staff position (treble clef): "C", "D"… */
  step: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
  octave: number;
  head: Notehead;
  voice: DrumVoice;
  /** Open hi-hat: a small circle above the note. */
  open?: boolean;
}

const POSITIONS: Record<string, StaffPosition> = {
  crash: { step: 'A', octave: 5, head: 'x', voice: 'hands' },
  ride: { step: 'F', octave: 5, head: 'x', voice: 'hands' },
  ride_bell: { step: 'F', octave: 5, head: 'diamond', voice: 'hands' },
  hh_open: { step: 'G', octave: 5, head: 'x', voice: 'hands', open: true },
  hh_closed: { step: 'G', octave: 5, head: 'x', voice: 'hands' },
  hh_pedal: { step: 'D', octave: 4, head: 'x', voice: 'feet' },
  tom_high: { step: 'E', octave: 5, head: 'normal', voice: 'hands' },
  tom_mid: { step: 'D', octave: 5, head: 'normal', voice: 'hands' },
  tom_floor: { step: 'A', octave: 4, head: 'normal', voice: 'hands' },
  snare: { step: 'C', octave: 5, head: 'normal', voice: 'hands' },
  rimshot: { step: 'C', octave: 5, head: 'circle-x', voice: 'hands' },
  kick: { step: 'F', octave: 4, head: 'normal', voice: 'feet' },
};

/** General MIDI notes of other drums, written like the closest built-in element. */
const GM_LIKE: Record<number, string> = {
  35: 'kick',
  40: 'snare',
  41: 'tom_floor',
  45: 'tom_mid',
  48: 'tom_high',
  52: 'crash',
  55: 'crash',
  57: 'crash',
  59: 'ride',
};

/** Where an element is written. Unknown percussion goes above the staff, triangle head. */
export function staffPosition(element: Pick<KitElement, 'id' | 'midiNote'>): StaffPosition {
  if (isBuiltInElement(element.id)) return POSITIONS[element.id]!;
  const like =
    DEFAULT_KIT.find((e) => e.midiNote === element.midiNote)?.id ?? GM_LIKE[element.midiNote];
  return (like && POSITIONS[like]) || { step: 'B', octave: 5, head: 'triangle', voice: 'hands' };
}

export interface NotationHit {
  element: string;
  position: StaffPosition;
  accent: boolean;
  ghost: boolean;
}

export interface NotationEvent {
  /** Start, in ticks from the start of the bar. */
  tick: number;
  /** Real length, in ticks. */
  ticks: number;
  /** Written note value: 1 = whole, 2 = half, 4 = quarter, 8, 16, 32, 64. */
  value: number;
  dots: 0 | 1;
  /** Struck elements; empty = rest. */
  hits: NotationHit[];
  /** Index of the beat (rhythm group) the event belongs to. */
  group: number;
  /** Written as a tuplet (3 in the time of 2). */
  tuplet: boolean;
  /** Whole-bar rest. */
  measureRest?: boolean;
}

export interface NotationBar {
  timeSignature: TimeSignature;
  /** Length of the bar, in ticks. */
  ticks: number;
  /**
   * Notes per tuplet bracket (3 for triplets, 6 for sextuplets) on a triplet grid, else 0.
   * Only the beats whose events have `tuplet` are written as tuplets.
   */
  tupletSize: number;
  hands: NotationEvent[];
  feet: NotationEvent[];
}

/** A 32nd note: positions on this step are written without tuplets. */
const STRAIGHT_STEP = PPQ / 8;

/** Written values from longest to shortest, in ticks: plain and dotted. */
const VALUES: { value: number; dots: 0 | 1; ticks: number }[] = [1, 2, 4, 8, 16, 32, 64]
  .flatMap((value) => {
    const ticks = (PPQ * 4) / value;
    return [
      { value, dots: 1 as const, ticks: ticks * 1.5 },
      { value, dots: 0 as const, ticks },
    ];
  })
  .sort((a, b) => b.ticks - a.ticks);

/** Splits a written length into note values, longest first (the rest become rests). */
export function splitWritten(ticks: number): { value: number; dots: 0 | 1; ticks: number }[] {
  const out: { value: number; dots: 0 | 1; ticks: number }[] = [];
  let left = ticks;
  while (left > 0) {
    const fit = VALUES.find((v) => v.ticks <= left + 1e-6);
    if (!fit) break; // shorter than a 64th: dropped (never happens on a supported grid)
    out.push(fit);
    left -= fit.ticks;
  }
  return out;
}

interface Layout {
  /** Grid used for the notation, in cells per quarter note. */
  division: number;
  /** Rhythm group (beat) length, in ticks. */
  group: number;
  tupletSize: number;
}

/**
 * How a bar is written. Triplet grids are written as tuplets in x/4 and x/2 only; in other
 * meters (6/8, 7/8…) they are shown on the 16th grid.
 */
function layout(ts: TimeSignature, gridDivision: number): Layout {
  const triplets = gridDivision % 3 === 0;
  const quarterBeats = ts[1] <= 4;
  if (triplets && quarterBeats) {
    return { division: gridDivision, group: PPQ, tupletSize: gridDivision === 6 ? 6 : 3 };
  }
  const division = triplets ? 4 : gridDivision;
  const group = isCompound(ts) || ts[1] <= 4 ? beatTicks(ts) : unitTicks(ts);
  return { division, group, tupletSize: 0 };
}

const levelOf = (v: Parameters<typeof velocityLevel>[0], map: VelocityMap) => velocityLevel(v, map);

/** Writes one bar of hits (ticks from the start of the bar). */
export function notateBar(
  hits: readonly { element: string; tick: number; velocity: Parameters<typeof velocityLevel>[0] }[],
  ts: TimeSignature,
  gridDivision: number,
  kit: readonly KitElement[],
  velocities: VelocityMap,
): NotationBar {
  const { division, group, tupletSize } = layout(ts, gridDivision);
  const barTicks = ticksPerBar(ts);
  const cell = PPQ / division;
  const cells = Math.round(barTicks / cell);
  const byId = new Map(kit.map((e) => [e.id, e]));

  // Hits per voice and cell (one per element, the strongest level wins).
  const rank = { ghost: 0, normal: 1, accent: 2 } as const;
  const voices: Record<DrumVoice, Map<number, Map<string, NotationHit>>> = {
    hands: new Map(),
    feet: new Map(),
  };
  for (const hit of hits) {
    const element = byId.get(hit.element);
    if (!element) continue;
    const position = staffPosition(element);
    const at = Math.min(cells - 1, Math.round(hit.tick / cell));
    const level = levelOf(hit.velocity, velocities);
    const slot = voices[position.voice].get(at) ?? new Map<string, NotationHit>();
    const existing = slot.get(element.id);
    const existingLevel = existing
      ? existing.accent
        ? 'accent'
        : existing.ghost
          ? 'ghost'
          : 'normal'
      : null;
    if (!existingLevel || rank[level] > rank[existingLevel]) {
      slot.set(element.id, {
        element: element.id,
        position,
        accent: level === 'accent',
        ghost: level === 'ghost',
      });
    }
    voices[position.voice].set(at, slot);
  }

  const cellsPerGroup = Math.round(group / cell);
  const groups = Math.ceil(cells / cellsPerGroup);

  const writeVoice = (voice: DrumVoice): NotationEvent[] => {
    const slots = voices[voice];
    if (slots.size === 0) {
      return [
        {
          tick: 0,
          ticks: barTicks,
          value: 1,
          dots: 0,
          hits: [],
          group: 0,
          tuplet: false,
          measureRest: true,
        },
      ];
    }
    const events: NotationEvent[] = [];
    for (let g = 0; g < groups; g += 1) {
      const first = g * cellsPerGroup;
      const last = Math.min(cells, first + cellsPerGroup);
      const onsets = [...slots.keys()].filter((c) => c >= first && c < last).sort((a, b) => a - b);
      const bounds = [first, ...onsets.filter((c) => c > first), last];
      // A beat is a tuplet only when a hit falls between the straight 32nd positions
      // (a lone hit on the beat stays a plain quarter note).
      const tuplet =
        tupletSize > 0 && onsets.some((c) => ((c - first) * cell) % STRAIGHT_STEP !== 0);
      const written = (ticks: number) => (tuplet ? (ticks * 3) / 2 : ticks);
      const actual = (ticks: number) => (tuplet ? (ticks * 2) / 3 : ticks);
      for (let i = 0; i < bounds.length - 1; i += 1) {
        const from = bounds[i]!;
        const to = bounds[i + 1]!;
        const struck = [...(slots.get(from)?.values() ?? [])].sort(
          (a, b) => positionOrder(a.position) - positionOrder(b.position),
        );
        let tick = from * cell;
        splitWritten(written((to - from) * cell)).forEach((piece, n) => {
          const ticks = actual(piece.ticks);
          events.push({
            tick,
            ticks,
            value: piece.value,
            dots: piece.dots,
            hits: n === 0 ? struck : [],
            group: g,
            tuplet,
          });
          tick += ticks;
        });
      }
    }
    return events;
  };

  return {
    timeSignature: ts,
    ticks: barTicks,
    tupletSize,
    hands: writeVoice('hands'),
    feet: writeVoice('feet'),
  };
}

/** Lowest staff position first (chord order). */
function positionOrder(p: StaffPosition): number {
  return p.octave * 7 + 'CDEFGAB'.indexOf(p.step);
}

/** Every bar of a pattern. */
export function notatePattern(
  pattern: Pattern,
  kit: readonly KitElement[],
  velocities: VelocityMap,
): NotationBar[] {
  const barTicks = ticksPerBar(pattern.timeSignature);
  const end = patternLength(pattern);
  const bars: NotationBar[] = [];
  for (let start = 0; start < end; start += barTicks) {
    const hits = pattern.hits
      .filter((h) => h.tick >= start && h.tick < start + barTicks)
      .map((h) => ({ ...h, tick: h.tick - start }));
    bars.push(notateBar(hits, pattern.timeSignature, pattern.gridDivision, kit, velocities));
  }
  return bars;
}
