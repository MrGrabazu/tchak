import { describe, expect, it } from 'vitest';
import { META, SmfError, encodeVarLen, readSmf, writeSmf, type Smf } from './smf';

describe('variable-length numbers', () => {
  it.each([
    [0, [0x00]],
    [0x40, [0x40]],
    [0x7f, [0x7f]],
    [0x80, [0x81, 0x00]],
    [0x2000, [0xc0, 0x00]],
    [0x3fff, [0xff, 0x7f]],
    [0x4000, [0x81, 0x80, 0x00]],
    [0x0fffffff, [0xff, 0xff, 0xff, 0x7f]],
  ])('encodes %i', (value, bytes) => {
    expect(encodeVarLen(value)).toEqual(bytes);
  });

  it('rejects negative and too large values', () => {
    expect(() => encodeVarLen(-1)).toThrow(RangeError);
    expect(() => encodeVarLen(0x10000000)).toThrow(RangeError);
  });
});

describe('MIDI file', () => {
  const smf: Smf = {
    format: 1,
    ppq: 960,
    tracks: [
      [
        { tick: 0, data: [0xff, META.tempo, 0x09, 0x89, 0x68] },
        { tick: 3840, data: [0xff, META.endOfTrack] },
      ],
      [
        { tick: 0, data: [0x99, 36, 100] },
        { tick: 120, data: [0x89, 36, 0] },
        { tick: 960, data: [0x99, 38, 90] },
        { tick: 1080, data: [0x89, 38, 0] },
        { tick: 1080, data: [0xff, META.endOfTrack] },
      ],
    ],
  };

  it('starts with a valid header', () => {
    const bytes = writeSmf(smf);
    expect([...bytes.subarray(0, 14)]).toEqual([
      ...[0x4d, 0x54, 0x68, 0x64], // MThd
      ...[0, 0, 0, 6],
      ...[0, 1], // format 1
      ...[0, 2], // 2 tracks
      ...[0x03, 0xc0], // 960 ticks per quarter
    ]);
  });

  it('reads back what it wrote', () => {
    expect(readSmf(writeSmf(smf))).toEqual(smf);
  });

  it('adds the end of track when missing', () => {
    const read = readSmf(
      writeSmf({ format: 0, ppq: 96, tracks: [[{ tick: 5, data: [0x99, 1, 2] }]] }),
    );
    expect(read.tracks[0]).toEqual([
      { tick: 5, data: [0x99, 1, 2] },
      { tick: 5, data: [0xff, META.endOfTrack] },
    ]);
  });

  it('refuses unsorted events', () => {
    const bad: Smf = {
      format: 0,
      ppq: 96,
      tracks: [
        [
          { tick: 10, data: [0x99, 1, 2] },
          { tick: 5, data: [0x89, 1, 0] },
        ],
      ],
    };
    expect(() => writeSmf(bad)).toThrow(RangeError);
  });

  it('reads running status', () => {
    const track = [0x00, 0x99, 36, 100, 0x10, 38, 90, 0x00, 0xff, 0x2f, 0x00];
    const bytes = Uint8Array.from([
      ...[0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96],
      ...[0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, track.length],
      ...track,
    ]);
    expect(readSmf(bytes).tracks[0]).toEqual([
      { tick: 0, data: [0x99, 36, 100] },
      { tick: 16, data: [0x99, 38, 90] },
      { tick: 16, data: [0xff, META.endOfTrack] },
    ]);
  });

  it('rejects files that are not MIDI', () => {
    expect(() => readSmf(new TextEncoder().encode('hello world, not midi'))).toThrow(SmfError);
  });

  it('rejects truncated files', () => {
    expect(() => readSmf(writeSmf(smf).subarray(0, 30))).toThrow(SmfError);
  });
});
