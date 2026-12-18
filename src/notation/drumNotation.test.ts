import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VELOCITIES,
  PPQ,
  createDefaultKit,
  createPattern,
  setHit,
  type Pattern,
  type Velocity,
} from '../model';
import {
  notateBar,
  notatePattern,
  splitWritten,
  staffPosition,
  type NotationEvent,
} from './drumNotation';

const kit = createDefaultKit();
const S = PPQ / 4; // a 16th

/** "value[.]" of each event, rests marked with "r": e.g. ["8", "16r", "4."]. */
const rhythm = (events: NotationEvent[]) =>
  events.map((e) => `${e.value}${e.dots ? '.' : ''}${e.hits.length ? '' : 'r'}`);

function bar(hits: [string, number, Velocity?][], ts: [number, number] = [4, 4], grid = 4) {
  return notateBar(
    hits.map(([element, tick, velocity = 'normal']) => ({ element, tick, velocity })),
    ts,
    grid,
    kit,
    DEFAULT_VELOCITIES,
  );
}

describe('staffPosition', () => {
  it('writes the kit on the usual drum staff', () => {
    expect(staffPosition({ id: 'kick', midiNote: 36 })).toMatchObject({
      step: 'F',
      octave: 4,
      voice: 'feet',
    });
    expect(staffPosition({ id: 'snare', midiNote: 38 })).toMatchObject({ step: 'C', octave: 5 });
    expect(staffPosition({ id: 'hh_open', midiNote: 46 })).toMatchObject({ head: 'x', open: true });
    expect(staffPosition({ id: 'hh_pedal', midiNote: 44 }).voice).toBe('feet');
  });

  it('places other elements by their MIDI note', () => {
    expect(staffPosition({ id: 'note_35', midiNote: 35 }).step).toBe('F');
    expect(staffPosition({ id: 'my_snare', midiNote: 38 }).step).toBe('C');
    expect(staffPosition({ id: 'note_56', midiNote: 56 }).head).toBe('triangle');
  });
});

describe('splitWritten', () => {
  it('uses dotted values and fills the rest', () => {
    expect(splitWritten(PPQ).map((v) => v.value)).toEqual([4]);
    expect(splitWritten(S * 3)).toMatchObject([{ value: 8, dots: 1 }]);
    expect(splitWritten(S * 5).map((v) => [v.value, v.dots])).toEqual([
      [4, 0],
      [16, 0],
    ]);
  });
});

describe('notateBar', () => {
  it('writes a rock groove: 8th-note hi-hat, kick and snare in two voices', () => {
    const hits: [string, number][] = [];
    for (let i = 0; i < 8; i += 1) hits.push(['hh_closed', i * 2 * S]);
    hits.push(
      ['kick', 0],
      ['snare', PPQ],
      ['kick', PPQ * 2],
      ['kick', PPQ * 2 + 2 * S],
      ['snare', PPQ * 3],
    );
    const b = bar(hits);
    expect(rhythm(b.hands)).toEqual(Array(8).fill('8'));
    expect(b.hands[2]!.hits.map((h) => h.element)).toEqual(['snare', 'hh_closed']);
    expect(rhythm(b.feet)).toEqual(['4', '4r', '8', '8', '4r']);
    expect(b.tupletSize).toBe(0);
  });

  it('writes 16th rhythms with dots and rests inside each beat', () => {
    const b = bar([
      ['snare', 0],
      ['snare', S * 3],
      ['snare', PPQ + S],
    ]);
    expect(rhythm(b.hands)).toEqual(['8.', '16', '16r', '8.', '4r', '4r']);
    expect(b.hands.map((e) => e.group)).toEqual([0, 0, 1, 1, 2, 3]);
  });

  it('writes a whole-bar rest for an empty voice', () => {
    const b = bar([['snare', 0]]);
    expect(b.feet).toEqual([expect.objectContaining({ measureRest: true, ticks: PPQ * 4 })]);
  });

  it('marks accents and ghost notes', () => {
    const b = bar([
      ['snare', 0, 'accent'],
      ['snare', PPQ, 'ghost'],
      ['snare', PPQ * 2, 110],
    ]);
    const snares = b.hands.filter((e) => e.hits.length).map((e) => e.hits[0]!);
    expect(snares.map((h) => [h.accent, h.ghost])).toEqual([
      [true, false],
      [false, true],
      [true, false],
    ]);
  });

  it('writes triplet grids as tuplets in 4/4', () => {
    const b = bar(
      [
        ['ride', 0],
        ['ride', (PPQ * 2) / 3],
        ['ride', PPQ],
      ],
      [4, 4],
      3,
    );
    expect(b.tupletSize).toBe(3);
    // Swing ride: quarter + eighth under a triplet, then a new beat.
    expect(rhythm(b.hands).slice(0, 3)).toEqual(['4', '8', '4']);
    expect(b.hands[1]).toMatchObject({ tick: (PPQ * 2) / 3, ticks: PPQ / 3, tuplet: true });
    expect(b.hands[2]).toMatchObject({ tick: PPQ, ticks: PPQ, tuplet: false });
  });

  it('groups 6/8 by dotted quarters', () => {
    const b = bar(
      [
        ['kick', 0],
        ['snare', PPQ * 1.5],
      ],
      [6, 8],
      2,
    );
    expect(rhythm(b.hands)).toEqual(['4.r', '4.']);
    expect(rhythm(b.feet)).toEqual(['4.', '4.r']);
  });

  it('moves off-grid hits to the nearest cell', () => {
    const b = bar([['snare', PPQ - 20]]);
    expect(b.hands.find((e) => e.hits.length)?.tick).toBe(PPQ);
  });
});

describe('notatePattern', () => {
  it('writes every bar of the pattern', () => {
    let p: Pattern = createPattern({ bars: 2 });
    p = setHit(p, 'kick', PPQ * 4, 'normal');
    const bars = notatePattern(p, kit, DEFAULT_VELOCITIES);
    expect(bars).toHaveLength(2);
    expect(bars[0]!.feet[0]!.measureRest).toBe(true);
    expect(bars[1]!.feet[0]!.hits[0]!.element).toBe('kick');
  });
});
