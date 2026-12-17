/**
 * Standard MIDI File (SMF) reading and writing, without any dependency.
 *
 * Events use absolute ticks; the writer turns them into delta-times. Writing is used by the
 * MIDI export; reading checks the export in tests (and will serve MIDI import later).
 */

export interface SmfEvent {
  /** Absolute position, in ticks. */
  tick: number;
  /**
   * Raw event bytes, status byte included (no running status):
   * channel event `[0x99, note, velocity]`, meta event `[0xff, type, ...data]`
   * (without the length), sysex `[0xf0, ...data]`.
   */
  data: number[];
}

export interface Smf {
  /** 0 = one track, 1 = several tracks played together. */
  format: 0 | 1;
  /** Ticks per quarter note. */
  ppq: number;
  tracks: SmfEvent[][];
}

export const META = {
  trackName: 0x03,
  endOfTrack: 0x2f,
  tempo: 0x51,
  timeSignature: 0x58,
} as const;

export class SmfError extends Error {
  override name = 'SmfError';
}

// ---------- writing ----------

/** Variable-length quantity: 7 bits per byte, most significant first. */
export function encodeVarLen(value: number): number[] {
  if (!Number.isInteger(value) || value < 0 || value > 0x0fffffff) {
    throw new RangeError(`Value out of range for a MIDI variable-length number: ${value}`);
  }
  const bytes = [value & 0x7f];
  let rest = value >> 7;
  while (rest > 0) {
    bytes.unshift((rest & 0x7f) | 0x80);
    rest >>= 7;
  }
  return bytes;
}

const u32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const u16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

function trackBytes(events: SmfEvent[]): number[] {
  const out: number[] = [];
  let last = 0;
  for (const { tick, data } of events) {
    if (tick < last) throw new RangeError('Track events must be sorted by tick');
    out.push(...encodeVarLen(tick - last));
    last = tick;
    const [status = 0] = data;
    if (status === 0xff) {
      const [, type = 0, ...payload] = data;
      out.push(0xff, type, ...encodeVarLen(payload.length), ...payload);
    } else if (status === 0xf0 || status === 0xf7) {
      const payload = data.slice(1);
      out.push(status, ...encodeVarLen(payload.length), ...payload);
    } else {
      out.push(...data);
    }
  }
  const lastEvent = events[events.length - 1];
  if (!lastEvent || lastEvent.data[0] !== 0xff || lastEvent.data[1] !== META.endOfTrack) {
    out.push(0x00, 0xff, META.endOfTrack, 0x00);
  }
  return out;
}

/** Builds the file. Each track's events must be sorted by tick. */
export function writeSmf(smf: Smf): Uint8Array {
  const bytes = [...ascii('MThd'), ...u32(6), ...u16(smf.format), ...u16(smf.tracks.length)];
  bytes.push(...u16(smf.ppq));
  for (const events of smf.tracks) {
    const track = trackBytes(events);
    bytes.push(...ascii('MTrk'), ...u32(track.length), ...track);
  }
  return Uint8Array.from(bytes);
}

// ---------- reading ----------

/** Number of data bytes after a channel status byte. */
function channelDataLength(status: number): number {
  const kind = status & 0xf0;
  return kind === 0xc0 || kind === 0xd0 ? 1 : 2;
}

class Reader {
  pos = 0;
  constructor(private readonly bytes: Uint8Array) {}

  get done() {
    return this.pos >= this.bytes.length;
  }

  byte(): number {
    const b = this.bytes[this.pos];
    if (b === undefined) throw new SmfError('Unexpected end of MIDI file');
    this.pos += 1;
    return b;
  }

  peek(): number {
    const b = this.bytes[this.pos];
    if (b === undefined) throw new SmfError('Unexpected end of MIDI file');
    return b;
  }

  take(n: number): number[] {
    if (this.pos + n > this.bytes.length) throw new SmfError('Unexpected end of MIDI file');
    const out = [...this.bytes.subarray(this.pos, this.pos + n)];
    this.pos += n;
    return out;
  }

  u16() {
    return (this.byte() << 8) | this.byte();
  }

  u32() {
    return ((this.byte() << 24) | (this.byte() << 16) | (this.byte() << 8) | this.byte()) >>> 0;
  }

  text(n: number) {
    return String.fromCharCode(...this.take(n));
  }

  varLen(): number {
    let value = 0;
    for (let i = 0; i < 4; i += 1) {
      const b = this.byte();
      value = (value << 7) | (b & 0x7f);
      if ((b & 0x80) === 0) return value;
    }
    throw new SmfError('Invalid variable-length number');
  }
}

function readTrack(r: Reader, end: number): SmfEvent[] {
  const events: SmfEvent[] = [];
  let tick = 0;
  let runningStatus = 0;
  while (r.pos < end) {
    tick += r.varLen();
    let status = r.peek();
    if (status & 0x80) r.pos += 1;
    else if (runningStatus) status = runningStatus;
    else throw new SmfError('Data byte without a status byte');

    if (status === 0xff) {
      const type = r.byte();
      const data = r.take(r.varLen());
      events.push({ tick, data: [0xff, type, ...data] });
      if (type === META.endOfTrack) break;
    } else if (status === 0xf0 || status === 0xf7) {
      events.push({ tick, data: [status, ...r.take(r.varLen())] });
    } else {
      runningStatus = status;
      events.push({ tick, data: [status, ...r.take(channelDataLength(status))] });
    }
  }
  r.pos = end;
  return events;
}

export function readSmf(bytes: Uint8Array): Smf {
  const r = new Reader(bytes);
  if (r.text(4) !== 'MThd') throw new SmfError('Not a MIDI file');
  const headerLength = r.u32();
  const headerEnd = r.pos + headerLength;
  const format = r.u16();
  const trackCount = r.u16();
  const division = r.u16();
  if (format > 1) throw new SmfError(`Unsupported MIDI file format: ${format}`);
  if (division & 0x8000) throw new SmfError('SMPTE time division is not supported');
  r.pos = headerEnd;

  const tracks: SmfEvent[][] = [];
  while (!r.done && tracks.length < trackCount) {
    const id = r.text(4);
    const length = r.u32();
    const end = r.pos + length;
    if (id === 'MTrk') tracks.push(readTrack(r, end));
    else r.pos = end; // unknown chunk: skip it
  }
  return { format: format as 0 | 1, ppq: division, tracks };
}
