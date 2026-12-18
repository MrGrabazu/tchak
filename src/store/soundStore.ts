/**
 * Drum sounds: built-in synthesized sounds or a sampled kit, and the state of the kits
 * (downloads, loading). The choice is a user preference, the same for every project: it is
 * saved in `localStorage`; the rest lives while the app runs.
 */
import { createStore } from 'zustand/vanilla';
import type { DownloadProgress, KitsList, LoadProgress } from '../platform/kits';
import type { SettingsStorage } from './midiStore';

export type SoundChoice = { kind: 'builtIn' } | { kind: 'kit'; id: string; program: string };

export interface SoundState {
  /** Saved. */
  choice: SoundChoice;
  /** The "choose your sounds" window was shown once (saved). */
  welcomed: boolean;
  list: KitsList | null;
  /** Last progress of each download, by kit id. */
  downloads: Record<string, DownloadProgress>;
  /** Loading of the chosen kit (null when the built-in sounds play). */
  load: (LoadProgress & { id: string; program: string }) | null;

  setChoice: (choice: SoundChoice) => void;
  setWelcomed: () => void;
  setList: (list: KitsList) => void;
  setDownload: (id: string, progress: DownloadProgress | null) => void;
  setLoad: (load: SoundState['load']) => void;
}

const STORAGE_KEY = 'tchak.sounds';

interface Saved {
  choice: SoundChoice;
  welcomed: boolean;
}

function load(storage: SettingsStorage | null): Saved {
  const fallback: Saved = { choice: { kind: 'builtIn' }, welcomed: false };
  try {
    const data = JSON.parse(storage?.getItem(STORAGE_KEY) ?? 'null') as Partial<Saved> | null;
    if (!data || typeof data !== 'object') return fallback;
    const c = data.choice as Record<string, unknown> | undefined;
    const choice: SoundChoice =
      c?.kind === 'kit' && typeof c.id === 'string' && typeof c.program === 'string'
        ? { kind: 'kit', id: c.id, program: c.program }
        : { kind: 'builtIn' };
    return { choice, welcomed: data.welcomed === true };
  } catch {
    return fallback;
  }
}

const pageStorage = (): SettingsStorage | null =>
  typeof window === 'undefined' ? null : window.localStorage;

export function createSoundStore(storage: SettingsStorage | null = pageStorage()) {
  const store = createStore<SoundState>()((set) => ({
    ...load(storage),
    list: null,
    downloads: {},
    load: null,
    setChoice: (choice) => set({ choice }),
    setWelcomed: () => set({ welcomed: true }),
    setList: (list) => set({ list }),
    setDownload: (id, progress) =>
      set((s) => {
        const downloads = { ...s.downloads };
        if (progress) downloads[id] = progress;
        else delete downloads[id];
        return { downloads };
      }),
    setLoad: (load) => set({ load }),
  }));
  store.subscribe((s, previous) => {
    if (s.choice === previous.choice && s.welcomed === previous.welcomed) return;
    const saved: Saved = { choice: s.choice, welcomed: s.welcomed };
    storage?.setItem(STORAGE_KEY, JSON.stringify(saved));
  });
  return store;
}

export const soundStore = createSoundStore();
