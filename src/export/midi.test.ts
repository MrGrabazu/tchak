import { describe, expect, it } from 'vitest';
import { PPQ, createPattern, createProject, setHit, type Pattern, type Project } from '../model';
import {
  DRUM_CHANNEL,
  NOTE_LENGTH,
  canExport,
  exportMidi,
  humanizeNote,
  type MidiExportOptions,
} from './midi';
import { META, readSmf, type SmfEvent } from './smf';

const SIXTEENTH = PPQ / 4;

function withHits(pattern: Pattern, hits: [string, number, 'ghost' | 'normal' | 'accent'][]) {
  return hits.reduce((p, [element, tick, level]) => setHit(p, element, tick, level), pattern);
}

/** Verse (4/4, 1 bar): kick on 1, snare on 2. Bridge (6/8, 1 bar): kick on 1. */
function demoProject(): Project {
  const project = createProject({ name: 'Demo' });
  const verse = withHits(createPattern({ name: 'Verse', bars: 1 }), [
    ['kick', 0, 'accent'],
    ['snare', PPQ, 'normal'],
  ]);
  const bridge = withHits(createPattern({ name: 'Bridge', bars: 1, timeSignature: [6, 8] }), [
    ['kick', 0, 'ghost'],
  ]);
  return {
    ...project,
    tempo: 120,
    patterns: [verse, bridge],
    song: [
      { patternId: verse.id, repeat: 2 },
      { patternId: bridge.id, repeat: 1 },
    ],
  };
}

const song: MidiExportOptions = { scope: { kind: 'song' }, swing: false, drumTrackName: 'Drums' };

function read(project: Project, options: MidiExportOptions = song) {
  return readSmf(exportMidi(project, options));
}

const isMeta = (type: number) => (e: SmfEvent) => e.data[0] === 0xff && e.data[1] === type;
const noteOns = (track: SmfEvent[]) =>
  track
    .filter((e) => e.data[0] === (0x90 | DRUM_CHANNEL))
    .map((e) => ({ tick: e.tick, note: e.data[1], velocity: e.data[2] }));

describe('MIDI export', () => {
  it('writes a Type 1 file with a tempo track and a drum track', () => {
    const smf = read(demoProject());
    expect(smf.format).toBe(1);
    expect(smf.ppq).toBe(PPQ);
    expect(smf.tracks).toHaveLength(2);
  });

  it('names the tracks', () => {
    const [conductor = [], drums = []] = read(demoProject()).tracks;
    const name = (track: SmfEvent[]) =>
      new TextDecoder().decode(Uint8Array.from(track.find(isMeta(META.trackName))!.data.slice(2)));
    expect(name(conductor)).toBe('Demo');
    expect(name(drums)).toBe('Drums');
  });

  it('writes the tempo in microseconds per quarter note', () => {
    const [conductor = []] = read(demoProject()).tracks;
    // 120 BPM = 500,000 µs per quarter note = 0x07A120
    expect(conductor.find(isMeta(META.tempo))).toEqual({
      tick: 0,
      data: [0xff, META.tempo, 0x07, 0xa1, 0x20],
    });
  });

  it('writes a time signature at each change of meter', () => {
    const [conductor = []] = read(demoProject()).tracks;
    expect(conductor.filter(isMeta(META.timeSignature))).toEqual([
      // 4/4, one click per quarter (24 MIDI clocks)
      { tick: 0, data: [0xff, META.timeSignature, 4, 2, 24, 8] },
      // 6/8 after two bars of 4/4, one click per dotted quarter (36 clocks)
      { tick: 8 * PPQ, data: [0xff, META.timeSignature, 6, 3, 36, 8] },
    ]);
  });

  it('plays the song in order, with repeats, on channel 10', () => {
    const [, drums = []] = read(demoProject()).tracks;
    expect(noteOns(drums)).toEqual([
      { tick: 0, note: 36, velocity: 120 },
      { tick: PPQ, note: 38, velocity: 90 },
      { tick: 4 * PPQ, note: 36, velocity: 120 },
      { tick: 5 * PPQ, note: 38, velocity: 90 },
      { tick: 8 * PPQ, note: 36, velocity: 40 },
    ]);
  });

  it('ends both tracks at the end of the song', () => {
    const [conductor = [], drums = []] = read(demoProject()).tracks;
    const songEnd = 8 * PPQ + 3 * PPQ; // two 4/4 bars + one 6/8 bar
    expect(conductor.at(-1)).toEqual({ tick: songEnd, data: [0xff, META.endOfTrack] });
    expect(drums.at(-1)).toEqual({ tick: songEnd, data: [0xff, META.endOfTrack] });
  });

  it('exports one pattern, played once', () => {
    const project = demoProject();
    const bridge = project.patterns[1]!;
    const smf = read(project, { ...song, scope: { kind: 'pattern', patternId: bridge.id } });
    const [conductor = [], drums = []] = smf.tracks;
    expect(noteOns(drums)).toEqual([{ tick: 0, note: 36, velocity: 40 }]);
    expect(conductor.filter(isMeta(META.timeSignature))).toEqual([
      { tick: 0, data: [0xff, META.timeSignature, 6, 3, 36, 8] },
    ]);
  });

  it('uses the kit note of each element', () => {
    const project = demoProject();
    project.kit = project.kit.map((e) => (e.id === 'snare' ? { ...e, midiNote: 40 } : e));
    const [, drums = []] = read(project).tracks;
    expect(noteOns(drums).map((n) => n.note)).toContain(40);
    expect(noteOns(drums).map((n) => n.note)).not.toContain(38);
  });

  it('ignores hits of elements missing from the kit', () => {
    const project = demoProject();
    project.kit = project.kit.filter((e) => e.id !== 'snare');
    const [, drums = []] = read(project).tracks;
    expect(noteOns(drums).map((n) => n.note)).toEqual([36, 36, 36]);
  });

  it('pairs every note-on with a short note-off', () => {
    const [, drums = []] = read(demoProject()).tracks;
    const offs = drums.filter((e) => e.data[0] === (0x80 | DRUM_CHANNEL));
    expect(offs.map((e) => e.tick)).toEqual(noteOns(drums).map((n) => n.tick + NOTE_LENGTH));
  });

  it('ends a note before the same note is struck again', () => {
    const project = createProject();
    const step = PPQ / 16; // 1/64: shorter than a note
    project.patterns[0] = withHits(project.patterns[0]!, [
      ['snare', 0, 'normal'],
      ['snare', step, 'normal'],
    ]);
    const [, drums = []] = readSmf(
      exportMidi(project, {
        ...song,
        scope: { kind: 'pattern', patternId: project.patterns[0].id },
      }),
    ).tracks;
    const events = drums
      .filter((e) => e.data[0] !== 0xff)
      .map((e) => [e.tick, e.data[0] === (0x90 | DRUM_CHANNEL) ? 'on' : 'off']);
    expect(events).toEqual([
      [0, 'on'],
      [step, 'off'],
      [step, 'on'],
      [step + NOTE_LENGTH, 'off'],
    ]);
  });

  it('bakes the swing in only when asked', () => {
    const project = demoProject();
    project.swing = 100;
    project.swingUnit = 16;
    project.patterns[0] = withHits(project.patterns[0]!, [['hh_closed', SIXTEENTH, 'normal']]);
    project.song = [{ patternId: project.patterns[0].id, repeat: 1 }];
    const hiHat = (swing: boolean) =>
      noteOns(read(project, { ...song, swing }).tracks[1]!).find((n) => n.note === 42)?.tick;
    expect(hiHat(false)).toBe(SIXTEENTH);
    expect(hiHat(true)).toBe(Math.round((PPQ / 2) * (2 / 3))); // last third of the 8th
  });

  it('skips song sections whose pattern no longer exists', () => {
    const project = demoProject();
    project.song = [{ patternId: 'gone', repeat: 3 }, ...project.song];
    const [, drums = []] = read(project).tracks;
    expect(noteOns(drums)[0]?.tick).toBe(0);
  });

  describe('humanize', () => {
    const notes = (project: Project, humanize: MidiExportOptions['humanize']) =>
      noteOns(read(project, { ...song, humanize }).tracks[1]!);

    it('changes nothing with zero amounts', () => {
      const project = demoProject();
      expect(notes(project, { timingMs: 0, velocity: 0 })).toEqual(notes(project, undefined));
    });

    it('moves notes at most by the given amounts', () => {
      const project = demoProject(); // 120 BPM: 1 ms = 1.92 ticks
      const straight = notes(project, undefined);
      for (let run = 0; run < 20; run++) {
        const human = notes(project, { timingMs: 10, velocity: 8 });
        human.forEach((n, i) => {
          const s = straight.find((x) => x.note === n.note && Math.abs(x.tick - n.tick) <= 20);
          expect(s).toBeDefined();
          expect(Math.abs(n.velocity! - straight[i]!.velocity!)).toBeLessThanOrEqual(8);
        });
      }
    });

    it('uses the largest change when the random numbers are at their maximum', () => {
      expect(
        humanizeNote(
          { tick: 1000, velocity: 90 },
          { timingMs: 10, velocity: 8, random: () => 1 },
          120,
        ),
      ).toEqual({ tick: 1000 + Math.round(10 * 1.92), velocity: 98 });
    });

    it('keeps notes at or after the start, and velocities in the MIDI range', () => {
      const low = { timingMs: 50, velocity: 200, random: () => 0 };
      expect(humanizeNote({ tick: 10, velocity: 5 }, low, 120)).toEqual({ tick: 0, velocity: 1 });
      const high = { ...low, random: () => 1 };
      expect(humanizeNote({ tick: 10, velocity: 120 }, high, 120).velocity).toBe(127);
    });
  });

  it('knows when there is nothing to export', () => {
    const project = demoProject();
    expect(canExport(project, { kind: 'song' })).toBe(true);
    expect(canExport({ ...project, song: [] }, { kind: 'song' })).toBe(false);
    expect(canExport(project, { kind: 'pattern', patternId: project.patterns[0]!.id })).toBe(true);
    expect(canExport(project, { kind: 'pattern', patternId: 'gone' })).toBe(false);
  });
});
