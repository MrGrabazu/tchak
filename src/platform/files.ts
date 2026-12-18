/**
 * Files and native dialogs.
 *
 * In the desktop app (Tauri) this uses the native open/save dialogs and the Rust commands of
 * `src-tauri/src/lib.rs`. In a plain browser (`npm run dev`) it falls back to a file input and
 * downloads, so the web version stays usable for development.
 */
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { message, open, save } from '@tauri-apps/plugin-dialog';
import { withExtension } from './paths';

export interface FileType {
  /** Shown in the dialog's file type list (translated). */
  name: string;
  /** Without the dot. The first one is added to saved files that have none. */
  extensions: string[];
}

export interface OpenedFile {
  /** Null in the browser, where pages cannot know file paths. */
  path: string | null;
  name: string;
  text: string;
}

/** Asks for a file, then reads it as text. Null when the user cancels. */
export async function openTextFile(type: FileType): Promise<OpenedFile | null> {
  if (isTauri()) {
    const path = await open({ multiple: false, directory: false, filters: [type] });
    if (path === null) return null;
    const text = await invoke<string>('read_text_file', { path });
    return { path, name: path.split(/[\\/]/).pop() ?? path, text };
  }
  const file = await pickBrowserFile(type);
  return file && { path: null, name: file.name, text: await file.text() };
}

export interface OpenedBinaryFile {
  path: string | null;
  name: string;
  bytes: Uint8Array;
}

/** Asks for a file, then reads its bytes (MIDI import). Null when the user cancels. */
export async function openBinaryFile(type: FileType): Promise<OpenedBinaryFile | null> {
  if (isTauri()) {
    const path = await open({ multiple: false, directory: false, filters: [type] });
    if (path === null) return null;
    const buffer = await invoke<ArrayBuffer>('read_binary_file', { path });
    return { path, name: path.split(/[\\/]/).pop() ?? path, bytes: new Uint8Array(buffer) };
  }
  const file = await pickBrowserFile(type);
  return file && { path: null, name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
}

/** Reads a file whose path is already known (double-click in Explorer). */
export async function readTextFile(path: string): Promise<OpenedFile> {
  const text = await invoke<string>('read_text_file', { path });
  return { path, name: path.split(/[\\/]/).pop() ?? path, text };
}

/** Project file the app was launched with (double-click on a `.tchak`), if any. */
export async function startupFile(): Promise<string | null> {
  if (!isTauri()) return null;
  return (await invoke<string | null>('startup_file')) ?? null;
}

/**
 * Calls `open` when a project is double-clicked while the app is already running (the second
 * launch hands the file over to this window). Returns a function that stops listening.
 */
export function onOpenFileRequest(open: (path: string) => void): () => void {
  if (!isTauri()) return () => {};
  let removed = false;
  let unlisten: (() => void) | undefined;
  void listen<string>('open-file', (event) => open(event.payload)).then((fn) => {
    if (removed) fn();
    else unlisten = fn;
  });
  return () => {
    removed = true;
    unlisten?.();
  };
}

function pickBrowserFile(type: FileType): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = type.extensions.map((e) => `.${e}`).join(',');
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

export interface SaveOptions {
  type: FileType;
  /** Write here without asking (Save). Without it, a save dialog asks (Save as). */
  path?: string | null;
  /** File name proposed in the save dialog. */
  suggestedName: string;
}

/**
 * Writes a file. Returns where it was written, `null` when the user cancelled the dialog, or
 * `{ path: null }` in the browser (the file is downloaded).
 */
export async function saveFile(
  contents: Uint8Array,
  options: SaveOptions,
): Promise<{ path: string | null } | null> {
  const [extension = ''] = options.type.extensions;
  if (isTauri()) {
    const chosen =
      options.path ??
      (await save({
        defaultPath: withExtension(options.suggestedName, extension),
        filters: [options.type],
      }));
    if (chosen === null) return null;
    const path = withExtension(chosen, extension);
    await invoke('write_file', { path, contents: Array.from(contents) });
    return { path };
  }
  download(contents, withExtension(options.suggestedName, extension));
  return { path: null };
}

function download(contents: Uint8Array, fileName: string) {
  const url = URL.createObjectURL(new Blob([contents as BlobPart]));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface UnsavedChangesTexts {
  title: string;
  message: string;
  save: string;
  discard: string;
  cancel: string;
  /** Browser only (no three-button dialog there): "Discard your changes?" */
  discardQuestion: string;
}

/** Asks what to do with unsaved changes. The browser can only offer discard or cancel. */
export async function askUnsavedChanges(
  texts: UnsavedChangesTexts,
): Promise<'save' | 'discard' | 'cancel'> {
  if (isTauri()) {
    const answer = await message(texts.message, {
      title: texts.title,
      kind: 'warning',
      buttons: { yes: texts.save, no: texts.discard, cancel: texts.cancel },
    });
    // Depending on the platform, the answer is the button kind or its label.
    if (answer === 'Yes' || answer === texts.save) return 'save';
    if (answer === 'No' || answer === texts.discard) return 'discard';
    return 'cancel';
  }
  return window.confirm(texts.discardQuestion) ? 'discard' : 'cancel';
}

export async function showError(title: string, text: string): Promise<void> {
  if (isTauri()) await message(text, { title, kind: 'error' });
  else window.alert(text);
}

export function setWindowTitle(title: string) {
  document.title = title;
  if (isTauri()) void getCurrentWindow().setTitle(title);
}

/**
 * Stops the window from closing while there are unsaved changes, unless `confirmClose`
 * says it may close. Returns a function that removes the guard.
 */
export function guardWindowClose(
  hasUnsavedChanges: () => boolean,
  confirmClose: () => Promise<boolean>,
): () => void {
  if (isTauri()) {
    let removed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWindow()
      .onCloseRequested(async (event) => {
        if (hasUnsavedChanges() && !(await confirmClose())) event.preventDefault();
      })
      .then((fn) => {
        if (removed) fn();
        else unlisten = fn;
      });
    return () => {
      removed = true;
      unlisten?.();
    };
  }
  // Browsers only allow their own generic "leave site?" question.
  const onBeforeUnload = (e: BeforeUnloadEvent) => {
    if (hasUnsavedChanges()) e.preventDefault();
  };
  window.addEventListener('beforeunload', onBeforeUnload);
  return () => window.removeEventListener('beforeunload', onBeforeUnload);
}
