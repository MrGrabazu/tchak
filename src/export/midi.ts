import {
  PPQ,
  applySwing,
  beatTicks,
  patternLength,
  velocityToMidi,
  type Pattern,
  type Project,
  type TimeSignature,
} from '../model';
import { META, writeSmf, type SmfEvent } from './smf';

/** General MIDI drums: channel 10 (9 when counting from 0). */
export const DRUM_CHANNEL = 9;
const NOTE_ON = 0x90 | DRUM_CHANNEL;
const NOTE_OFF = 0x80 | DRUM_CHANNEL;

/** Drum notes are short: a 32nd note, or less when the same note comes back sooner. */
export const NOTE_LENGTH = PPQ / 8;

/** What to export: the whole song, or one pattern played once. */
export type MidiScope = { kind: 'song' } | { kind: 'pattern'; patternId: string };

export interface MidiExportOptions {
  scope: MidiScope;
  /** Bake the project's swing into the note positions (what playback sounds like). */
  swing: boolean;
  /** Name of the drum track (translated by the UI). */
  drumTrackName: string;
  /** Small random changes of timing and velocity, so the part sounds less mechanical. */
  humanize?: HumanizeOptions;
}

export interface HumanizeOptions {
  /** Largest timing change, in milliseconds (either way). */
  timingMs: number;
  /** Largest velocity change (either way). */
  velocity: number;
  /** Random numbers in [0, 1). Defaults to `Math.random`; tests pass a fixed sequence. */
  random?: () => number;
}

/**
 * Random amount in [-1, 1], more often small than large (sum of two uniform numbers), so most
 * notes move a little and few move the most.
 */
function wobble(random: () => number): number {
  return random() + random() - 1;
}

/** Applies humanize to one note. Notes never move before the start of the file. */
export function humanizeNote(
  note: { tick: number; velocity: number },
  options: HumanizeOptions,
  tempo: number,
): { tick: number; velocity: number } {
  const random = options.random ?? Math.random;
  const ticksPerMs = (tempo * PPQ) / 60_000;
  const shift = Math.round(wobble(random) * options.timingMs * ticksPerMs);
  const velocity = Math.round(note.velocity + wobble(random) * options.velocity);
  return {
    tick: Math.max(0, note.tick + shift),
    velocity: Math.min(127, Math.max(1, velocity)),
  };
}

interface Section {
  pattern: Pattern;
  repeat: number;
}

function sections(project: Project, scope: MidiScope): Section[] {
  const byId = new Map(project.patterns.map((p) => [p.id, p]));
  if (scope.kind === 'pattern') {
    const pattern = byId.get(scope.patternId);
    if (!pattern) throw new Error(`Pattern not found: ${scope.patternId}`);
    return [{ pattern, repeat: 1 }];
  }
  return project.song.flatMap((s) => {
    const pattern = byId.get(s.patternId);
    return pattern ? [{ pattern, repeat: s.repeat }] : [];
  });
}

/** True when there is something to export for this scope. */
export function canExport(project: Project, scope: MidiScope): boolean {
  try {
    return sections(project, scope).length > 0;
  } catch {
    return false;
  }
}

function utf8(text: string): number[] {
  return [...new TextEncoder().encode(text)];
}

function tempoEvent(tempo: number): number[] {
  const microsPerQuarter = Math.round(60_000_000 / tempo);
  return [
    0xff,
    META.tempo,
    (microsPerQuarter >> 16) & 0xff,
    (microsPerQuarter >> 8) & 0xff,
    microsPerQuarter & 0xff,
  ];
}

function timeSignatureEvent(ts: TimeSignature): number[] {
  const [beats, unit] = ts;
  const unitPower = Math.round(Math.log2(unit));
  // MIDI clocks (24 per quarter note) per metronome click: one click per beat.
  const clocksPerClick = Math.round((beatTicks(ts) * 24) / PPQ);
  return [0xff, META.timeSignature, beats, unitPower, clocksPerClick, 8];
}

const sameSignature = (a: TimeSignature, b: TimeSignature) => a[0] === b[0] && a[1] === b[1];

interface Note {
  tick: number;
  note: number;
  velocity: number;
}

/**
 * Builds a Type 1 MIDI file: track 1 holds the tempo and time signatures, track 2 the drums on
 * channel 10. Mute and solo are listening settings: every kit element is exported.
 */
export function exportMidi(project: Project, options: MidiExportOptions): Uint8Array {
  const notesById = new Map(project.kit.map((e) => [e.id, e.midiNote]));
  const conductor: SmfEvent[] = [
    { tick: 0, data: [0xff, META.trackName, ...utf8(project.name)] },
    { tick: 0, data: tempoEvent(project.tempo) },
  ];
  const notes: Note[] = [];

  let start = 0;
  let signature: TimeSignature | null = null;
  for (const { pattern, repeat } of sections(project, options.scope)) {
    if (!signature || !sameSignature(signature, pattern.timeSignature)) {
      signature = pattern.timeSignature;
      conductor.push({ tick: start, data: timeSignatureEvent(signature) });
    }
    const length = patternLength(pattern);
    for (let r = 0; r < repeat; r += 1) {
      for (const hit of pattern.hits) {
        const note = notesById.get(hit.element);
        if (note === undefined) continue;
        const at = options.swing
          ? Math.round(applySwing(hit.tick, project.swing, project.swingUnit, length))
          : hit.tick;
        const played = {
          tick: start + at,
          velocity: velocityToMidi(hit.velocity, project.velocities),
        };
        const { tick, velocity } = options.humanize
          ? humanizeNote(played, options.humanize, project.tempo)
          : played;
        notes.push({ tick, note, velocity });
      }
      start += length;
    }
  }
  const end = start;

  // Note-offs: a short note, cut before the same note is struck again.
  notes.sort((a, b) => a.tick - b.tick || a.note - b.note);
  const drums: (SmfEvent & { off: boolean })[] = [
    { tick: 0, off: false, data: [0xff, META.trackName, ...utf8(options.drumTrackName)] },
  ];
  const nextSameNote = new Map<number, number>();
  for (let i = notes.length - 1; i >= 0; i -= 1) {
    const n = notes[i]!;
    const next = nextSameNote.get(n.note);
    if (next === n.tick) continue; // same note twice at the same tick: keep one
    const length = Math.max(1, Math.min(NOTE_LENGTH, (next ?? Infinity) - n.tick));
    drums.push({ tick: n.tick, off: false, data: [NOTE_ON, n.note, n.velocity] });
    drums.push({ tick: n.tick + length, off: true, data: [NOTE_OFF, n.note, 0] });
    nextSameNote.set(n.note, n.tick);
  }
  // At the same tick, note-offs come first so a note never cuts the next one.
  drums.sort((a, b) => a.tick - b.tick || Number(b.off) - Number(a.off));
  const lastTick = drums.reduce((max, e) => Math.max(max, e.tick), end);

  conductor.push({ tick: end, data: [0xff, META.endOfTrack] });
  const drumTrack: SmfEvent[] = drums.map(({ tick, data }) => ({ tick, data }));
  drumTrack.push({ tick: lastTick, data: [0xff, META.endOfTrack] });

  return writeSmf({ format: 1, ppq: PPQ, tracks: [conductor, drumTrack] });
}
