import { useEffect } from 'react';
import { RustEngine } from '../engine/rustEngine';
import type { Engine } from '../engine/types';
import {
  deleteKit,
  listKits,
  loadKit,
  onDownloadProgress,
  onLoadProgress,
  type KitsList,
} from '../platform/kits';
import { soundStore } from '../store/soundStore';

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function refreshKits(): Promise<KitsList | null> {
  try {
    const list = await listKits();
    soundStore.getState().setList(list);
    return list;
  } catch (e) {
    console.error('Cannot list the kits', e);
    return null;
  }
}

/** Plays a program of an installed kit (loaded in the background; the current sounds play
 * until it is ready). */
export async function chooseKit(id: string, program: string): Promise<void> {
  const s = soundStore.getState();
  s.setChoice({ kind: 'kit', id, program });
  s.setLoad({ state: 'loading', done: 0, total: 0, id, program });
  try {
    await loadKit(id, program);
  } catch (e) {
    soundStore.getState().setLoad({ state: 'failed', error: errorText(e), id, program });
  }
}

/** Back to the built-in synthesized sounds. */
export async function chooseBuiltIn(engine: Engine): Promise<void> {
  const s = soundStore.getState();
  s.setChoice({ kind: 'builtIn' });
  s.setLoad(null);
  if (engine instanceof RustEngine) await engine.useBuiltInSounds();
}

/** Deletes a kit (or forgets one added from the disk); the built-in sounds play if it was in
 * use. */
export async function removeKit(engine: Engine, id: string): Promise<void> {
  const { choice } = soundStore.getState();
  if (choice.kind === 'kit' && choice.id === id) await chooseBuiltIn(engine);
  await deleteKit(id);
  await refreshKits();
}

/**
 * Sampled kits with the native engine: follows downloads and loading, loads the kit chosen
 * last time at startup, and opens the sounds window once when no kit is installed yet.
 */
export function useSoundKits(engine: Engine, openSounds: () => void) {
  useEffect(() => {
    if (!(engine instanceof RustEngine)) return;
    const stops = [
      onDownloadProgress((id, progress) => {
        const s = soundStore.getState();
        const finished = progress.state === 'done' || progress.state === 'cancelled';
        s.setDownload(id, finished ? null : progress);
        if (progress.state !== 'downloading' && progress.state !== 'extracting') {
          void refreshKits();
        }
      }),
      onLoadProgress((id, program, progress) => {
        const { choice } = soundStore.getState();
        if (choice.kind !== 'kit' || choice.id !== id || choice.program !== program) return;
        soundStore.getState().setLoad({ ...progress, id, program });
        if (progress.state === 'done') engine.useSampledKit();
      }),
    ];

    void refreshKits().then((list) => {
      if (!list) return;
      const s = soundStore.getState();
      const { choice } = s;
      if (choice.kind === 'kit') {
        const kit = list.installed.find((k) => k.id === choice.id);
        if (kit?.programs.includes(choice.program)) void chooseKit(choice.id, choice.program);
        else s.setChoice({ kind: 'builtIn' });
      }
      if (!s.welcomed && list.installed.length === 0) {
        s.setWelcomed();
        openSounds();
      }
    });

    return () => {
      for (const stop of stops) void stop.then((unlisten) => unlisten());
    };
  }, [engine, openSounds]);
}
