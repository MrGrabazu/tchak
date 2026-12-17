/**
 * Undo/redo history of immutable values.
 *
 * Changes sharing a `coalesceKey` with the previous change are merged into one step, so that
 * dragging the swing slider or typing a tempo is undone in one go.
 */
export interface History<T> {
  past: T[];
  present: T;
  future: T[];
  lastKey: string | null;
}

export const HISTORY_LIMIT = 200;

export function initHistory<T>(present: T): History<T> {
  return { past: [], present, future: [], lastKey: null };
}

export function commit<T>(h: History<T>, next: T, coalesceKey?: string): History<T> {
  if (next === h.present) return h;
  if (coalesceKey !== undefined && coalesceKey === h.lastKey) {
    return { ...h, present: next, future: [] };
  }
  return {
    past: [...h.past, h.present].slice(-HISTORY_LIMIT),
    present: next,
    future: [],
    lastKey: coalesceKey ?? null,
  };
}

export function undo<T>(h: History<T>): History<T> {
  const previous = h.past.at(-1);
  if (previous === undefined) return h;
  return {
    past: h.past.slice(0, -1),
    present: previous,
    future: [h.present, ...h.future],
    lastKey: null,
  };
}

export function redo<T>(h: History<T>): History<T> {
  const [next, ...rest] = h.future;
  if (next === undefined) return h;
  return { past: [...h.past, h.present], present: next, future: rest, lastKey: null };
}
