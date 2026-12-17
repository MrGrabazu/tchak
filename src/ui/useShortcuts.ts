import { useEffect } from 'react';

function isTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLInputElement && !['checkbox', 'radio', 'range'].includes(target.type))
  );
}

/** Global keyboard shortcuts. Text fields keep their own keys (typing, native undo). */
export function useShortcuts(actions: {
  togglePlay: () => void;
  undo: () => void;
  redo: () => void;
}) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextField(e.target)) return;
      const ctrl = e.ctrlKey || e.metaKey;

      if (e.code === 'Space' && !ctrl && !e.altKey) {
        // Also stops a focused button from being "clicked" by the space bar.
        e.preventDefault();
        if (!e.repeat) actions.togglePlay();
      } else if (ctrl && e.code === 'KeyZ' && !e.shiftKey) {
        e.preventDefault();
        actions.undo();
      } else if (ctrl && (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey))) {
        e.preventDefault();
        actions.redo();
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
