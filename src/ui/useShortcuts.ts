import { useEffect } from 'react';
import type { FileActions } from './FileMenu';

/** Fields that keep their own keys: typing, native undo. */
export function isTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLInputElement && !['checkbox', 'radio', 'range'].includes(target.type))
  );
}

export interface ShortcutActions extends FileActions {
  togglePlay: () => void;
  toggleRecord: () => void;
  undo: () => void;
  redo: () => void;
}

/** Ctrl + letter → action. */
const FILE_SHORTCUTS: Record<string, (a: ShortcutActions, shift: boolean) => void> = {
  n: (a) => a.newProject(),
  o: (a) => a.openProject(),
  s: (a, shift) => (shift ? a.saveProjectAs() : a.saveProject()),
  e: (a) => a.exportMidi(),
  // Also keeps Ctrl+R from reloading the page (and losing the project).
  r: (a) => a.toggleRecord(),
};

/**
 * Global keyboard shortcuts. Text fields keep their own keys (typing, native undo).
 *
 * Ctrl shortcuts follow the letter printed on the key (`KeyboardEvent.key`), so Ctrl+Z is the
 * Z key on AZERTY too. Drum keys (milestone 4) use physical positions instead.
 */
export function useShortcuts(actions: ShortcutActions) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextField(e.target)) return;
      const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
      const letter = e.key.toLowerCase();
      const fileShortcut = ctrl ? FILE_SHORTCUTS[letter] : undefined;

      if (e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // Also stops a focused button from being "clicked" by the space bar.
        e.preventDefault();
        if (!e.repeat) actions.togglePlay();
      } else if (ctrl && letter === 'z' && !e.shiftKey) {
        e.preventDefault();
        actions.undo();
      } else if (ctrl && (letter === 'y' || (letter === 'z' && e.shiftKey))) {
        e.preventDefault();
        actions.redo();
      } else if (fileShortcut) {
        // Also stops the webview's own Ctrl+S / Ctrl+O / Ctrl+N.
        e.preventDefault();
        if (!e.repeat) fileShortcut(actions, e.shiftKey);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTextField(e.target)) e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [actions]);
}
