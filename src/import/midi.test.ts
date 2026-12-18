import { describe, expect, it } from 'vitest';
import { exportMidi } from '../export/midi';
import { META, SmfError, writeSmf, type SmfEvent } from '../export/smf';
import {
  PPQ,
  createDefaultKit,
  createPattern,
  createProject,
  setHit,
  type Pattern,
  type Project,
} from '../model';
import {
  addImport,
  guessGridDivision,
  projectFromImport,
  importMidiPart,
  mapNotes,
  midiNoteElementId,
  readMidiPart,
  type MidiImportOptions,
} from './midi';

const BAR = PPQ * 4;
const options: MidiImportOptions = { barsPerPattern: 1, patternName: (i) => `Part ${i + 1}` };

/** One-track file at 480 PPQ (a common DAW setting) with the given events. */
function file(events: SmfEvent[], ppq = 480): Uint8Array {
  return writeSmf({ format: 0, ppq, tracks: [events.sort((a, b) => a.tick - b.tick)] });
}

const on = (tick: number, note: number, velocity = 100, channel = 9): SmfEvent => ({
  tick,
  data: [0x90 | channel, note, velocity],
});

describe('readMidiPart', () => {
  it('reads tempo, time signature, name and drum notes, scaled to 960 PPQ', () => {
    const part = readMidiPart(
      file([
        { tick: 0, data: [0xff, META.trackName, ...[...'Groove'].map((c) => c.charCodeAt(0))] },
        { tick: 0, data: [0xff, META.tempo, 0x07, 0xa1, 0x20] }, // 500 000 µs = 120 bpm
        { tick: 0, data: [0xff, META.timeSignature, 3, 2, 24, 8] }, // 3/4
        on(0, 36),
        on(480, 38, 64),
        { tick: 480, data: [0x99, 38, 0] }, // note-on with velocity 0 = note-off
      ]),
    );
    expect(part.name).toBe('Groove');
    expect(part.tempo).toBe(120);
    expect(part.tempoChanges).toBe(0);
    expect(part.signatures).toEqual([{ tick: 0, timeSignature: [3, 4] }]);
    expect(part.notes).toEqual([
      { tick: 0, note: 36, velocity: 100 },
      { tick: PPQ, note: 38, velocity: 64 },
    ]);
    expect(part.drumChannel).toBe(true);
  });

  it('defaults to 120 bpm in 4/4 and counts tempo changes', () => {
    expect(readMidiPart(file([on(0, 36)]))).toMatchObject({
      tempo: 120,
      tempoChanges: 0,
      signatures: [{ tick: 0, timeSignature: [4, 4] }],
    });
    const part = readMidiPart(
      file([
        { tick: 0, data: [0xff, META.tempo, 0x09, 0x27, 0xc0] }, // 100 bpm
        { tick: 1920, data: [0xff, META.tempo, 0x07, 0xa1, 0x20] }, // 120 bpm
        on(0, 36),
      ]),
    );
    expect(part.tempo).toBe(100);
    expect(part.tempoChanges).toBe(1);
  });

  it('keeps only channel 10 when it has notes, otherwise reads every channel', () => {
    const mixed = readMidiPart(file([on(0, 36), on(0, 60, 100, 0)]));
    expect(mixed.notes.map((n) => n.note)).toEqual([36]);
    const noDrums = readMidiPart(file([on(0, 36, 100, 0), on(480, 38, 100, 1)]));
    expect(noDrums.drumChannel).toBe(false);
    expect(noDrums.notes.map((n) => n.note)).toEqual([36, 38]);
  });

  it('refuses files that are not MIDI', () => {
    expect(() => readMidiPart(new TextEncoder().encode('hello'))).toThrow(SmfError);
  });
});

describe('mapNotes', () => {
  it('uses the exact note, then the General MIDI equivalent, then adds an element', () => {
    const { kit, elementFor, added } = mapNotes([36, 40, 56, 36], createDefaultKit());
    expect(elementFor.get(36)).toBe('kick');
    expect(elementFor.get(40)).toBe('snare');
    expect(elementFor.get(56)).toBe(midiNoteElementId(56));
    expect(added).toEqual([56]);
    expect(kit.at(-1)).toEqual({ id: 'note_56', midiNote: 56, visible: true });
  });

  it('follows a kit whose notes were changed', () => {
    const kit = createDefaultKit().map((e) => (e.id === 'snare' ? { ...e, midiNote: 40 } : e));
    expect(mapNotes([40], kit).elementFor.get(40)).toBe('snare');
  });
});

describe('guessGridDivision', () => {
  it('finds 16ths, triplets and sextuplets', () => {
    expect(guessGridDivision([{ tick: 0 }, { tick: 240 }, { tick: 720 }])).toBe(4);
    expect(guessGridDivision([{ tick: 0 }, { tick: 640 }])).toBe(3);
    expect(guessGridDivision([{ tick: 0 }, { tick: 160 }])).toBe(6);
    expect(guessGridDivision([])).toBe(4);
  });

  it('picks the closest grid for a part played live', () => {
    expect(guessGridDivision([{ tick: 5 }, { tick: 238 }, { tick: 484 }])).toBe(4);
  });
});

describe('importMidiPart', () => {
  function groove(fill = false): Pattern {
    let p = createPattern({ bars: 1 });
    for (let i = 0; i < 8; i += 1) p = setHit(p, 'hh_closed', i * (PPQ / 2), 'normal');
    p = setHit(p, 'kick', 0, 'normal');
    p = setHit(p, 'snare', PPQ, 'normal');
    if (fill) p = setHit(p, 'tom_high', PPQ * 3, 'accent');
    return p;
  }

  function songFile(): Uint8Array {
    const a = groove();
    const b = groove(true);
    const project: Project = {
      ...createProject(),
      patterns: [a, b],
      song: [
        { patternId: a.id, repeat: 3 },
        { patternId: b.id, repeat: 1 },
        { patternId: a.id, repeat: 2 },
      ],
    };
    return exportMidi(project, { scope: { kind: 'song' }, swing: false, drumTrackName: 'D' });
  }

  it('turns repeated bars into one pattern with repeats', () => {
    const part = readMidiPart(songFile());
    const result = importMidiPart(part, createDefaultKit(), options);
    expect(result.patterns.map((p) => p.name)).toEqual(['Part 1', 'Part 2']);
    const [a, b] = result.patterns;
    expect(result.song).toEqual([
      { patternId: a!.id, repeat: 3 },
      { patternId: b!.id, repeat: 1 },
      { patternId: a!.id, repeat: 2 },
    ]);
    expect(a!.hits).toHaveLength(10);
    expect(a!.hits[0]).toEqual({ element: 'hh_closed', tick: 0, velocity: 90 });
    expect(b!.hits.some((h) => h.element === 'tom_high' && h.velocity === 120)).toBe(true);
    expect(result.addedNotes).toEqual([]);
  });

  it('groups bars into longer patterns', () => {
    const part = readMidiPart(songFile());
    const two = importMidiPart(part, createDefaultKit(), { ...options, barsPerPattern: 2 });
    // Bars: A A | A B | A A → three blocks, the first and last are the same.
    expect(two.patterns).toHaveLength(2);
    expect(two.song.map((s) => s.repeat)).toEqual([1, 1, 1]);
    expect(two.song[0]!.patternId).toBe(two.song[2]!.patternId);

    const all = importMidiPart(part, createDefaultKit(), { ...options, barsPerPattern: 'all' });
    expect(all.patterns).toHaveLength(1);
    expect(all.patterns[0]!.bars).toBe(6);
    expect(all.song).toEqual([{ patternId: all.patterns[0]!.id, repeat: 1 }]);
  });

  it('starts a new pattern when the time signature changes', () => {
    const part = readMidiPart(
      file(
        [
          { tick: 0, data: [0xff, META.timeSignature, 4, 2, 24, 8] },
          { tick: BAR, data: [0xff, META.timeSignature, 6, 3, 36, 8] },
          on(0, 36),
          on(BAR, 36),
          on(BAR + PPQ * 3, 36),
        ],
        PPQ,
      ),
    );
    const result = importMidiPart(part, createDefaultKit(), { ...options, barsPerPattern: 4 });
    expect(result.patterns.map((p) => [p.timeSignature, p.bars])).toEqual([
      [[4, 4], 1],
      [[6, 8], 2],
    ]);
    expect(result.patterns[1]!.hits.map((h) => h.tick)).toEqual([0, PPQ * 3]);
  });

  it('adds to a project or makes a new one', () => {
    const imported = importMidiPart(readMidiPart(songFile()), createDefaultKit(), options);
    const project = { ...createProject(), patterns: [{ ...createPattern(), name: 'Part 1' }] };
    const merged = addImport(project, imported);
    expect(merged.patterns.map((p) => p.name)).toEqual(['Part 1', 'Part 1 2', 'Part 2']);
    expect(merged.song.slice(project.song.length)).toEqual(imported.song);
    expect(merged.kit).toEqual(project.kit);

    const fresh = projectFromImport(imported, { name: 'Song', tempo: 140 });
    expect(fresh).toMatchObject({ name: 'Song', tempo: 140, swing: 0, song: imported.song });
    expect(fresh.patterns).toBe(imported.patterns);
  });

  it('adds unknown notes to the kit and merges doubled notes', () => {
    const part = readMidiPart(file([on(0, 38, 80), on(0, 40, 110), on(480, 56)]));
    const result = importMidiPart(part, createDefaultKit(), options);
    expect(result.addedNotes).toEqual([56]);
    expect(result.patterns[0]!.hits).toEqual([
      { element: 'snare', tick: 0, velocity: 110 },
      { element: 'note_56', tick: PPQ, velocity: 100 },
    ]);
  });
});
