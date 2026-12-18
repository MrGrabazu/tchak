import { describe, expect, it } from 'vitest';
import { createPattern, createProject, PPQ, setHit } from '../model';
import { compileCountIn, compileProgram } from './program';
import {
  CLICK_BASE,
  encodeBank,
  sampledSoundOf,
  soundOfClick,
  synthSoundOf as soundOfElement,
  SYNTH_VOICES,
} from './synthBank';
import type { PlaybackSnapshot } from './types';

function snapshot(overrides: Partial<PlaybackSnapshot> = {}): PlaybackSnapshot {
  const project = createProject();
  let pattern = createPattern({ bars: 1 });
  pattern = setHit(pattern, 'kick', 0, 'accent');
  pattern = setHit(pattern, 'snare', PPQ, 'normal');
  return {
    sequence: [{ pattern, repeat: 2 }],
    loop: false,
    kit: project.kit,
    tempo: 100,
    swing: 0,
    swingUnit: 16,
    velocities: project.velocities,
    metronome: { enabled: false, clickEveryEighth: false },
    muted: [],
    solo: [],
    ...overrides,
  };
}

const kick = soundOfElement({ id: 'kick', midiNote: 36 });
const snare = soundOfElement({ id: 'snare', midiNote: 38 });

describe('compileProgram', () => {
  it('lists every hit of one run with its sound and velocity', () => {
    const program = compileProgram(snapshot());
    expect(program).toMatchObject({ tempo: 100, total: 8 * PPQ, looping: false });
    expect(program.events).toEqual([
      [0, kick, 120],
      [PPQ, snare, 90],
      [4 * PPQ, kick, 120],
      [5 * PPQ, snare, 90],
    ]);
  });

  it('includes the metronome and leaves muted elements out', () => {
    const program = compileProgram(
      snapshot({ metronome: { enabled: true, clickEveryEighth: false }, muted: ['snare'] }),
    );
    expect(program.events.filter(([, sound]) => sound === snare)).toEqual([]);
    expect(program.events.filter(([, sound]) => sound === soundOfClick('strong'))).toHaveLength(2);
  });

  it('plays custom elements with the closest synthesized voice', () => {
    expect(soundOfElement({ id: 'note_35', midiNote: 35 })).toBe(kick);
    expect(soundOfElement({ id: 'note_56', midiNote: 56 })).toBe(SYNTH_VOICES.indexOf('perc'));
  });

  it('plays MIDI notes with a sampled kit, and keeps the synthesized clicks', () => {
    const program = compileProgram(
      snapshot({ metronome: { enabled: true, clickEveryEighth: false } }),
      sampledSoundOf,
    );
    expect(program.events.filter(([, sound]) => sound < CLICK_BASE)).toEqual([
      [0, 36, 120],
      [PPQ, 38, 90],
      [4 * PPQ, 36, 120],
      [5 * PPQ, 38, 90],
    ]);
    expect(program.events.some(([, sound]) => sound === CLICK_BASE)).toBe(true);
  });

  it('is empty for an empty sequence', () => {
    expect(compileProgram(snapshot({ sequence: [] })).events).toEqual([]);
  });
});

describe('compileCountIn', () => {
  it('clicks every beat of the bars before the start', () => {
    const { events, ticks } = compileCountIn(snapshot(), 1);
    expect(ticks).toBe(4 * PPQ);
    expect(events.map(([tick]) => tick)).toEqual([-4 * PPQ, -3 * PPQ, -2 * PPQ, -PPQ]);
    expect(events[0]![1]).toBe(soundOfClick('strong'));
  });
});

describe('encodeBank', () => {
  it('writes the binary format the engine reads', () => {
    const bytes = encodeBank([{ curve: 1.4, samples: Float32Array.from([0.5, -0.25]) }]);
    const view = new DataView(bytes.buffer);
    expect(bytes.length).toBe(4 + 36 + 8);
    expect(view.getUint32(0, true)).toBe(1);
    expect(view.getFloat32(4, true)).toBeCloseTo(1.4);
    expect(view.getUint32(36, true)).toBe(2); // frames
    expect(view.getFloat32(40, true)).toBe(0.5);
    expect(view.getFloat32(44, true)).toBe(-0.25);
  });
});
