import type { KeyboardEvent, ReactNode } from 'react';
import { NumberField } from './NumberField';
import { useValueDrag } from './useValueDrag';

/** On / off switch (replaces a checkbox). */
export function Switch({
  checked,
  onChange,
  children,
  title,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  title?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={`switch ${checked ? 'on' : ''}`}
      title={title}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <i aria-hidden="true" />
      {children}
    </button>
  );
}

export interface Choice<T extends string> {
  value: T;
  label: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
}

/** Exclusive choice shown as a column of options with a hint each (replaces radio buttons). */
export function ChoiceList<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly Choice<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="choice-list" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          disabled={option.disabled}
          className={`choice-card ${value === option.value ? 'on' : ''}`}
          onClick={() => onChange(option.value)}
        >
          <i aria-hidden="true" />
          <span>
            {option.label}
            {option.hint && <small>{option.hint}</small>}
          </span>
        </button>
      ))}
    </div>
  );
}

/** Number with − / + buttons; the number can also be typed, dragged or scrolled. */
export function Stepper({
  value,
  min,
  max,
  onChange,
  label,
  disabled,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
  disabled?: boolean;
}) {
  const drag = useValueDrag({ value, min, max, onChange, pixelsPerUnit: 12 });
  return (
    <span className={`stepper ${disabled ? 'disabled' : ''}`} onWheel={drag.onWheel}>
      <button
        type="button"
        aria-label="−"
        disabled={disabled || value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        −
      </button>
      <span onPointerDown={disabled ? undefined : drag.onPointerDown}>
        <NumberField label={label} value={value} min={min} max={max} onChange={onChange} />
      </span>
      <button
        type="button"
        aria-label="+"
        disabled={disabled || value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        +
      </button>
    </span>
  );
}

/** Point at `angle` degrees (0 = up, clockwise) on a circle of radius `r` around (14, 14). */
function polar(angle: number, r: number): [number, number] {
  const a = (angle * Math.PI) / 180;
  return [14 + r * Math.sin(a), 14 - r * Math.cos(a)];
}

function arc(from: number, to: number, r: number): string {
  const [x1, y1] = polar(from, r);
  const [x2, y2] = polar(to, r);
  const large = to - from > 180 ? 1 : 0;
  return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

const KNOB_START = -135;
const KNOB_SWEEP = 270;

/** Rotary control (0–100 style): drag up / down, mouse wheel or arrow keys. */
export function Knob({
  value,
  min,
  max,
  onChange,
  label,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
}) {
  const drag = useValueDrag({ value, min, max, onChange, pixelsPerUnit: 2 });
  const fraction = max > min ? (value - min) / (max - min) : 0;
  const angle = KNOB_START + KNOB_SWEEP * fraction;
  const [px, py] = polar(angle, 6.5);

  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    let next: number | null = null;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') next = value + step;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') next = value - step;
    else if (e.key === 'Home') next = min;
    else if (e.key === 'End') next = max;
    if (next === null) return;
    e.preventDefault();
    // The arrows also move the step input cursor: not while turning the knob.
    e.stopPropagation();
    onChange(Math.min(max, Math.max(min, next)));
  };

  return (
    <svg
      className="knob"
      viewBox="0 0 28 28"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      onPointerDown={drag.onPointerDown}
      onWheel={drag.onWheel}
      onKeyDown={onKeyDown}
    >
      <circle className="knob-body" cx="14" cy="14" r="9.5" />
      <path className="knob-track" d={arc(KNOB_START, KNOB_START + KNOB_SWEEP, 12)} />
      {fraction > 0.004 && <path className="knob-value" d={arc(KNOB_START, angle, 12)} />}
      <path className="knob-pointer" d={`M14 14L${px.toFixed(2)} ${py.toFixed(2)}`} />
    </svg>
  );
}
