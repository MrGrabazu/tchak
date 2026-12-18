import { useCallback, type PointerEvent, type WheelEvent } from 'react';

interface Options {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  /** Pixels of vertical travel for one unit. */
  pixelsPerUnit?: number;
}

/** Below this travel (px), a press is a click (focus, typing), not a drag. */
const DRAG_THRESHOLD = 3;

const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));

/**
 * Hardware-like value control: drag up / down or turn the mouse wheel to change a value
 * (Shift = ×10 on the wheel). Returns the handlers to put on the control.
 */
export function useValueDrag({ value, min, max, onChange, pixelsPerUnit = 4 }: Options) {
  const onPointerDown = useCallback(
    (e: PointerEvent) => {
      if (e.button !== 0) return;
      const startY = e.clientY;
      const startValue = value;
      let dragging = false;
      const move = (m: globalThis.PointerEvent) => {
        const dy = startY - m.clientY;
        if (!dragging && Math.abs(dy) < DRAG_THRESHOLD) return;
        if (!dragging) {
          dragging = true;
          // A drag is not typing: leave the text field.
          if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
          document.body.classList.add('value-dragging');
        }
        m.preventDefault();
        onChange(clamp(Math.round(startValue + dy / pixelsPerUnit), min, max));
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        document.body.classList.remove('value-dragging');
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    },
    [value, min, max, onChange, pixelsPerUnit],
  );

  const onWheel = useCallback(
    (e: WheelEvent) => {
      if (e.deltaY === 0) return;
      const step = (e.shiftKey ? 10 : 1) * (e.deltaY < 0 ? 1 : -1);
      onChange(clamp(Math.round(value) + step, min, max));
    },
    [value, min, max, onChange],
  );

  return { onPointerDown, onWheel };
}
