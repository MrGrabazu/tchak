/**
 * MIDI input devices (electronic drum kit).
 *
 * In the desktop app the Rust side (midir, `src-tauri/src/midi.rs`) opens the device, plays the
 * pads through the native engine, and sends each message as a `midi-message` event. In a plain
 * browser (`npm run dev`) the Web MIDI API is used when the browser has it.
 */
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

/**
 * Called for each message: raw bytes, and the time it arrived (`performance.now()` clock, like
 * `Event.timeStamp`, for `Engine.strike`).
 */
export type MidiListener = (data: number[], timeStamp: number, native?: NativeHit) => void;

/** What the native engine already did with a pad hit (desktop app only). */
export interface NativeHit {
  /** The engine played the pad's sound. */
  played: boolean;
  /** Timeline tick heard when the pad was struck (null when stopped). */
  heardTick: number | null;
}

const listeners = new Set<MidiListener>();

function dispatch(data: number[], native?: NativeHit) {
  const timeStamp = performance.now();
  for (const listener of listeners) listener(data, timeStamp, native);
}

/** Listens to the open device. Returns a function that stops listening. */
export function onMidiMessage(listener: MidiListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// ---------- desktop app ----------

let tauriListening: Promise<unknown> | null = null;

function listenToTauri() {
  tauriListening ??= listen<{ data: number[] } & NativeHit>('midi-message', ({ payload }) =>
    dispatch(payload.data, { played: payload.played, heardTick: payload.heardTick }),
  );
  return tauriListening;
}

// ---------- browser ----------

let webAccess: Promise<MIDIAccess | null> | null = null;
let webInput: MIDIInput | null = null;

function getWebAccess(): Promise<MIDIAccess | null> {
  if (!webAccess) {
    // Not every browser has Web MIDI.
    webAccess =
      'requestMIDIAccess' in navigator
        ? navigator.requestMIDIAccess().catch(() => null)
        : Promise.resolve(null);
  }
  return webAccess;
}

// ---------- shared ----------

/** Names of the MIDI inputs plugged in. */
export async function listMidiInputs(): Promise<string[]> {
  if (isTauri()) return invoke<string[]>('midi_inputs');
  const access = await getWebAccess();
  return access ? [...access.inputs.values()].map((i) => i.name ?? '?') : [];
}

/** Opens the input with this name (and closes the previous one). */
export async function connectMidiInput(name: string): Promise<void> {
  if (isTauri()) {
    await listenToTauri();
    await invoke('midi_connect', { name });
    return;
  }
  await disconnectMidiInput();
  const access = await getWebAccess();
  const input = access && [...access.inputs.values()].find((i) => i.name === name);
  if (!input) throw new Error(`MIDI input not found: ${name}`);
  input.onmidimessage = (event) => event.data && dispatch([...event.data]);
  webInput = input;
}

export async function disconnectMidiInput(): Promise<void> {
  if (isTauri()) {
    await invoke('midi_disconnect');
    return;
  }
  if (webInput) webInput.onmidimessage = null;
  webInput = null;
}
