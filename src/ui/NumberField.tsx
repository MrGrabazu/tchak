import { useRef, useState, type KeyboardEvent } from 'react';

interface Props {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  /** Shown value is rounded to this many decimals. */
  decimals?: number;
  width?: string;
  label?: string;
}

/**
 * Number input that commits on Enter or blur (so typing "96" does not go through "9"),
 * and steps with the arrow keys (Shift = ×10). No browser spinners.
 */
export function NumberField({ value, min, max, onChange, decimals = 0, width, label }: Props) {
  const shown = Number(value.toFixed(decimals)).toString();
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);

  const commit = (text: string) => {
    if (cancelled.current) {
      cancelled.current = false;
      return;
    }
    const parsed = Number(text.replace(',', '.'));
    if (text.trim() !== '' && Number.isFinite(parsed)) {
      onChange(Math.min(max, Math.max(min, parsed)));
    }
    setDraft(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.currentTarget.blur(); // commits in onBlur
    } else if (e.key === 'Escape') {
      cancelled.current = true;
      setDraft(null);
      e.currentTarget.blur();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const step = (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
      onChange(Math.min(max, Math.max(min, Math.round(value) + step)));
      setDraft(null);
    }
  };

  return (
    <input
      className="number-field"
      type="text"
      inputMode="decimal"
      aria-label={label}
      style={{ width }}
      value={draft ?? shown}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => draft !== null && commit(e.target.value)}
      onKeyDown={onKeyDown}
    />
  );
}
