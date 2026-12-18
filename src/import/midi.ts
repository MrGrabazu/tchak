/**
 * MIDI import: turns a Standard MIDI File (a drum part sent by another musician) into patterns
 * and a song.
 *
 * The part is cut into blocks of a few bars. Identical blocks become the same pattern, and a
 * block played several times in a row becomes one song section with repeats, so a 32-bar part
 * built on a groove and a fill ends up as two or three patterns instead of one long one.
 */
import { META, readSmf } from '../export/smf';
import {
  PPQ,
  createProject,
  gridStep,
  newId,
  ticksPerBar,
  uniqueName,
  type Hit,
  type KitElement,
  type Pattern,
  type Project,
  type SongSection,
  type TimeSignature,
} from '../model';

/** One drum hit read from the file, in Tchak ticks (PPQ = 960). */
export interface MidiNote {
  tick: number;
  note: number;
  velocity: number;
}

/** What the file contains, before it is cut into patterns. */
export interface MidiPart {
  /** Name found in the file (first track name), if any. */
  name: string | null;
  /** First tempo of the file, in quarter notes per minute (120 when the file has none). */
  tempo: number;
  /** Number of tempo changes after the first one: Tchak keeps one tempo, they are dropped. */
  tempoChanges: number;
  /** Time signatures and where they start (sorted, the first one at tick 0). */
  signatures: { tick: number; timeSignature: TimeSignature }[];
  notes: MidiNote[];
  /** False when the file has no notes on channel 10: every channel was read instead. */
  drumChannel: boolean;
}

/** General MIDI drum channel (10, or 9 when counting from 0). */
const DRUM_CHANNEL = 9;
const DEFAULT_TEMPO = 120;

function validSignature(beats: number, unitPower: number): TimeSignature | null {
  const unit = 2 ** unitPower;
  return beats > 0 && [2, 4, 8, 16].includes(unit) ? [beats, unit] : null;
}

/** Reads a MIDI file. Throws `SmfError` when the file cannot be read. */
export function readMidiPart(bytes: Uint8Array): MidiPart {
  const smf = readSmf(bytes);
  const scale = (tick: number) => Math.round((tick * PPQ) / smf.ppq);
  const tempos: { tick: number; tempo: number }[] = [];
  const signatures: MidiPart['signatures'] = [];
  const notes: (MidiNote & { channel: number })[] = [];
  let name: string | null = null;

  for (const track of smf.tracks) {
    for (const { tick, data } of track) {
      const [status = 0, a = 0, b = 0, c = 0] = data;
      if (status === 0xff) {
        const payload = data.slice(2);
        if (a === META.tempo && payload.length === 3) {
          const micros = (payload[0]! << 16) | (payload[1]! << 8) | payload[2]!;
          if (micros > 0) tempos.push({ tick: scale(tick), tempo: 60_000_000 / micros });
        } else if (a === META.timeSignature && payload.length >= 2) {
          const ts = validSignature(b, c);
          if (ts) signatures.push({ tick: scale(tick), timeSignature: ts });
        } else if (a === META.trackName && name === null && payload.length > 0) {
          name = new TextDecoder().decode(Uint8Array.from(payload)).trim() || null;
        }
      } else if ((status & 0xf0) === 0x90 && b > 0) {
        notes.push({ tick: scale(tick), note: a, velocity: b, channel: status & 0x0f });
      }
    }
  }

  tempos.sort((x, y) => x.tick - y.tick);
  signatures.sort((x, y) => x.tick - y.tick);
  if (signatures[0]?.tick !== 0) signatures.unshift({ tick: 0, timeSignature: [4, 4] });
  // Several signatures at the same tick: the last one read wins.
  const uniqueSignatures = signatures.filter((s, i) => signatures[i + 1]?.tick !== s.tick);

  const drumChannel = notes.some((n) => n.channel === DRUM_CHANNEL);
  const kept = drumChannel ? notes.filter((n) => n.channel === DRUM_CHANNEL) : notes;
  const tempo = tempos[0]?.tempo ?? DEFAULT_TEMPO;
  return {
    name,
    tempo: Math.round(tempo * 100) / 100,
    tempoChanges: tempos.filter((t, i) => i > 0 && t.tempo !== tempos[i - 1]!.tempo).length,
    signatures: uniqueSignatures,
    notes: kept
      .map(({ tick, note, velocity }) => ({ tick, note, velocity }))
      .sort((x, y) => x.tick - y.tick || x.note - y.note),
    drumChannel,
  };
}

/** General MIDI notes that have no element of their own in the built-in kit. */
const GM_ALIASES: Record<number, string> = {
  35: 'kick', // acoustic bass drum
  40: 'snare', // electric snare
  41: 'tom_floor', // low floor tom
  45: 'tom_mid', // low tom
  48: 'tom_high', // hi-mid tom
  57: 'crash', // crash 2
  59: 'ride', // ride 2
};

/** Id of the element added to the kit for a note that matches nothing. */
export const midiNoteElementId = (note: number) => `note_${note}`;

/**
 * Kit element for each note of the part: the element with that exact note, else the built-in
 * element it stands for in General MIDI, else a new element added to the kit.
 */
export function mapNotes(
  notes: readonly number[],
  kit: readonly KitElement[],
): { kit: KitElement[]; elementFor: Map<number, string>; added: number[] } {
  const next = [...kit];
  const elementFor = new Map<number, string>();
  const added: number[] = [];
  for (const note of [...new Set(notes)].sort((a, b) => a - b)) {
    const exact = next.find((e) => e.midiNote === note);
    const alias = GM_ALIASES[note];
    const aliased = alias === undefined ? undefined : next.find((e) => e.id === alias);
    const element = exact ?? aliased;
    if (element) {
      elementFor.set(note, element.id);
    } else {
      const id = midiNoteElementId(note);
      next.push({ id, midiNote: note, visible: true });
      elementFor.set(note, id);
      added.push(note);
    }
  }
  return { kit: next, elementFor, added };
}

interface Bar {
  start: number;
  timeSignature: TimeSignature;
}

/**
 * The bars of the part, up to its last note. A time signature that changes in the middle of a
 * bar starts at the next bar.
 */
function barsOf(part: MidiPart): Bar[] {
  const last = part.notes.at(-1)?.tick ?? 0;
  const bars: Bar[] = [];
  let start = 0;
  let index = 0;
  do {
    while (part.signatures[index + 1] && part.signatures[index + 1]!.tick <= start) index += 1;
    const { timeSignature } = part.signatures[index]!;
    bars.push({ start, timeSignature });
    start += ticksPerBar(timeSignature);
  } while (start <= last);
  return bars;
}

/** Grids tried for an imported pattern, the usual ones first. */
const GRID_CANDIDATES = [4, 3, 6, 8] as const;

/** The grid on which the hits land best (exactly, when they were quantized). */
export function guessGridDivision(hits: readonly Pick<Hit, 'tick'>[]): number {
  let best: number = GRID_CANDIDATES[0];
  let bestError = Infinity;
  for (const division of GRID_CANDIDATES) {
    const step = gridStep(division);
    const error = hits.reduce((sum, h) => {
      const offset = h.tick % step;
      return sum + Math.min(offset, step - offset);
    }, 0);
    if (error < bestError) {
      best = division;
      bestError = error;
    }
  }
  return best;
}

export interface MidiImportOptions {
  /** Bars per pattern; `'all'` keeps the whole part in one pattern (per time signature). */
  barsPerPattern: number | 'all';
  /** Name of the n-th pattern created (0-based), translated by the UI. */
  patternName: (index: number) => string;
}

export interface MidiImport {
  /** The kit with the elements added for unknown notes. */
  kit: KitElement[];
  patterns: Pattern[];
  song: SongSection[];
  /** Notes that got a new kit element. */
  addedNotes: number[];
}

/** Cuts the part into patterns and a song. */
export function importMidiPart(
  part: MidiPart,
  kit: readonly KitElement[],
  options: MidiImportOptions,
): MidiImport {
  const {
    kit: nextKit,
    elementFor,
    added,
  } = mapNotes(
    part.notes.map((n) => n.note),
    kit,
  );

  // Blocks: runs of bars with the same time signature, cut every `barsPerPattern` bars.
  const blocks: Bar[][] = [];
  for (const bar of barsOf(part)) {
    const block = blocks.at(-1);
    const sameSignature =
      block &&
      block[0]!.timeSignature[0] === bar.timeSignature[0] &&
      block[0]!.timeSignature[1] === bar.timeSignature[1];
    const full = options.barsPerPattern !== 'all' && block?.length === options.barsPerPattern;
    if (block && sameSignature && !full) block.push(bar);
    else blocks.push([bar]);
  }

  const patterns: Pattern[] = [];
  const byContent = new Map<string, Pattern>();
  const song: SongSection[] = [];
  let noteIndex = 0;
  for (const block of blocks) {
    const first = block[0]!;
    const end = first.start + block.length * ticksPerBar(first.timeSignature);
    const hits = new Map<string, Hit>();
    for (; noteIndex < part.notes.length && part.notes[noteIndex]!.tick < end; noteIndex += 1) {
      const n = part.notes[noteIndex]!;
      if (n.tick < first.start) continue;
      const element = elementFor.get(n.note)!;
      const tick = n.tick - first.start;
      const key = `${element}@${tick}`;
      // Two notes on the same element at the same time (e.g. 38 and 40): keep the louder one.
      const existing = hits.get(key);
      const velocity = Math.max(n.velocity, Number(existing?.velocity ?? 0));
      hits.set(key, { element, tick, velocity });
    }
    const sorted = [...hits.values()].sort(
      (a, b) => a.tick - b.tick || a.element.localeCompare(b.element),
    );
    const content = JSON.stringify([first.timeSignature, block.length, sorted]);

    let pattern = byContent.get(content);
    if (!pattern) {
      pattern = {
        id: newId('pattern'),
        name: options.patternName(patterns.length),
        bars: block.length,
        timeSignature: first.timeSignature,
        gridDivision: guessGridDivision(sorted),
        hits: sorted,
      };
      patterns.push(pattern);
      byContent.set(content, pattern);
    }
    const previous = song.at(-1);
    if (previous?.patternId === pattern.id) previous.repeat += 1;
    else song.push({ patternId: pattern.id, repeat: 1 });
  }

  return { kit: nextKit, patterns, song, addedNotes: added };
}

/**
 * Adds an import to a project: its patterns (renamed if a name is taken) after the existing
 * ones, its sections at the end of the song, and the kit elements it needs.
 */
export function addImport(project: Project, imported: MidiImport): Project {
  const known = new Set(project.kit.map((e) => e.id));
  let next: Project = {
    ...project,
    kit: [...project.kit, ...imported.kit.filter((e) => !known.has(e.id))],
  };
  for (const pattern of imported.patterns) {
    next = {
      ...next,
      patterns: [...next.patterns, { ...pattern, name: uniqueName(next, pattern.name) }],
    };
  }
  return { ...next, song: [...next.song, ...imported.song.map((s) => ({ ...s }))] };
}

/** A new project holding an import. */
export function projectFromImport(
  imported: MidiImport,
  settings: { name: string; tempo: number },
): Project {
  const base = createProject({ name: settings.name });
  return {
    ...base,
    tempo: settings.tempo,
    kit: imported.kit,
    patterns: imported.patterns,
    song: imported.song,
  };
}
