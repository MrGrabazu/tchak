/**
 * Sampled drum kits (desktop app only): the catalog, downloads, kits on disk and loading a
 * kit into the native engine. See `src-tauri/src/kits`.
 */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { open } from '@tauri-apps/plugin-dialog';

export interface CatalogKit {
  id: string;
  name: string;
  author: string;
  license: string;
  homepage: string;
  /** Download size announced by the author. */
  approxBytes: number;
}

export interface InstalledKit {
  id: string;
  name: string;
  author: string;
  license: string;
  homepage: string;
  path: string;
  /** Added from the disk: used in place, deleting it only forgets it. */
  custom: boolean;
  /** Space taken (0 for kits added from the disk). */
  diskBytes: number;
  /** Playable `.sfz` files, relative to the kit's folder. */
  programs: string[];
}

export interface KitsList {
  catalog: CatalogKit[];
  installed: InstalledKit[];
  downloading: string[];
}

export type DownloadProgress =
  | { state: 'downloading'; received: number; total: number | null }
  | { state: 'extracting'; done: number; total: number }
  | { state: 'done' }
  | { state: 'cancelled' }
  | { state: 'failed'; error: string };

export type LoadProgress =
  | { state: 'loading'; done: number; total: number }
  | { state: 'done'; bytes: number }
  | { state: 'failed'; error: string };

export const listKits = () => invoke<KitsList>('kits_list');
export const downloadKit = (id: string) => invoke('kit_download', { id });
export const cancelDownload = (id: string) => invoke('kit_cancel', { id });
export const deleteKit = (id: string) => invoke('kit_delete', { id });
export const loadKit = (id: string, program: string) => invoke('kit_load', { id, program });

/** Asks for an `.sfz` file and adds its kit. Null when cancelled. */
export async function addKitFromDisk(typeName: string): Promise<InstalledKit | null> {
  const path = await open({
    multiple: false,
    directory: false,
    filters: [{ name: typeName, extensions: ['sfz'] }],
  });
  return path === null ? null : invoke<InstalledKit>('kit_add', { path });
}

export function onDownloadProgress(
  listener: (id: string, progress: DownloadProgress) => void,
): Promise<() => void> {
  return listen<{ id: string } & DownloadProgress>('kit-download', ({ payload }) => {
    const { id, ...progress } = payload;
    listener(id, progress as DownloadProgress);
  });
}

export function onLoadProgress(
  listener: (id: string, program: string, progress: LoadProgress) => void,
): Promise<() => void> {
  return listen<{ id: string; program: string } & LoadProgress>('kit-load', ({ payload }) => {
    const { id, program, ...progress } = payload;
    listener(id, program, progress as LoadProgress);
  });
}

/** The program used when a kit is chosen: the first one named like a whole kit. */
export function defaultProgram(programs: readonly string[]): string | null {
  return programs.find((p) => /kit/i.test(p.split('/').pop() ?? '')) ?? programs[0] ?? null;
}
