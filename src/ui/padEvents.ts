/** Tells the grid which element was just struck from the keyboard, so its row lights up. */
const listeners = new Set<(elementId: string) => void>();

export function emitPad(elementId: string) {
  for (const listener of listeners) listener(elementId);
}

export function onPad(listener: (elementId: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
