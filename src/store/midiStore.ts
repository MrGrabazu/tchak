/**
 * Electronic drum kit settings and state: chosen device, learned notes, connection status.
 *
 * These are user preferences, the same for every project: the device and the learned notes
 * are saved in `localStorage`, the rest lives while the app runs.
 */
import { createStore } from 'zustand/vanilla';
import type { MidiHit, MidiOverrides } from '../input/midiMap';

export type MidiStatus = 'off' | 'connecting' | 'connected' | 'error';

export interface MidiState {
  /** Device to open (saved). Null = no electronic kit. */
  device: string | null;
  /** Learned or changed notes (saved). */
  overrides: MidiOverrides;
  /** Devices found at the last scan. */
  devices: string[];
  status: MidiStatus;
  /** System message of the last failure. */
  error: string | null;
  /** Element waiting for its pad to be struck (learn mode), or null. */
  learning: string | null;
  /** Last pad struck, shown in the settings to find out what the module sends. */
  lastHit: (MidiHit & { elementId: string | null }) | null;

  setDevice: (device: string | null) => void;
  setDevices: (devices: string[]) => void;
  setStatus: (status: MidiStatus, error?: string | null) => void;
  setLearning: (elementId: string | null) => void;
  /** Assigns a note to an element (null = ignore the note). */
  setNote: (note: number, elementId: string | null) => void;
  /** Goes back to the default map for this note. */
  resetNote: (note: number) => void;
  resetAll: () => void;
  setLastHit: (hit: MidiState['lastHit']) => void;
}

const STORAGE_KEY = 'tchak.midiInput';

interface Saved {
  device: string | null;
  overrides: MidiOverrides;
}

export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function load(storage: SettingsStorage | null): Saved {
  const empty: Saved = { device: null, overrides: {} };
  try {
    const data: unknown = JSON.parse(storage?.getItem(STORAGE_KEY) ?? 'null');
    if (typeof data !== 'object' || data === null) return empty;
    const { device, overrides } = data as Record<string, unknown>;
    const clean: Record<number, string | null> = {};
    if (typeof overrides === 'object' && overrides !== null) {
      for (const [note, id] of Object.entries(overrides)) {
        const n = Number(note);
        if (Number.isInteger(n) && n >= 0 && n < 128 && (id === null || typeof id === 'string')) {
          clean[n] = id;
        }
      }
    }
    return { device: typeof device === 'string' ? device : null, overrides: clean };
  } catch {
    return empty;
  }
}

/** The page's `localStorage`; none outside a browser (tests). */
const pageStorage = (): SettingsStorage | null =>
  typeof window === 'undefined' ? null : window.localStorage;

export function createMidiStore(storage: SettingsStorage | null = pageStorage()) {
  const saved = load(storage);
  const store = createStore<MidiState>()((set) => ({
    ...saved,
    devices: [],
    status: 'off',
    error: null,
    learning: null,
    lastHit: null,

    setDevice: (device) => set({ device }),
    setDevices: (devices) => set({ devices }),
    setStatus: (status, error = null) => set({ status, error }),
    setLearning: (learning) => set({ learning }),
    setNote: (note, elementId) =>
      set((s) => ({ overrides: { ...s.overrides, [note]: elementId }, learning: null })),
    resetNote: (note) =>
      set((s) => {
        const overrides = { ...s.overrides };
        delete (overrides as Record<number, string | null>)[note];
        return { overrides };
      }),
    resetAll: () => set({ overrides: {} }),
    setLastHit: (lastHit) => set({ lastHit }),
  }));

  // Save the preferences when they change.
  store.subscribe((s, previous) => {
    if (s.device === previous.device && s.overrides === previous.overrides) return;
    const data: Saved = { device: s.device, overrides: s.overrides };
    storage?.setItem(STORAGE_KEY, JSON.stringify(data));
  });
  return store;
}

export type MidiStore = ReturnType<typeof createMidiStore>;

/** The app's MIDI settings (one drum kit for the whole app). */
export const midiStore = createMidiStore();
