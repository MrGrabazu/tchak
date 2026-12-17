import type { KitElement, VelocityLevel } from '../model';

/**
 * Drum keys are physical positions (`KeyboardEvent.code`): the same place on AZERTY and
 * QWERTY. Only the label shown on screen depends on the layout.
 */

/** Keys the app uses for something else: they cannot play an element. */
const RESERVED = new Set([
  'Space',
  'Escape',
  'Enter',
  'NumpadEnter',
  'Tab',
  'Backspace',
  'Delete',
  'Insert',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'CapsLock',
  'ContextMenu',
  'PrintScreen',
  'ScrollLock',
  'Pause',
  'NumLock',
]);

const MODIFIER = /^(Shift|Control|Alt|Meta|OS)(Left|Right)?$/;
const FUNCTION_KEY = /^F\d+$/;

export function isReservedKey(code: string): boolean {
  return RESERVED.has(code) || MODIFIER.test(code) || FUNCTION_KEY.test(code);
}

/** US QWERTY labels, used when the real layout is unknown. */
const QWERTY_LABELS: Record<string, string> = {
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  IntlBackslash: '<',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num -',
  NumpadMultiply: 'Num *',
  NumpadDivide: 'Num /',
  NumpadDecimal: 'Num .',
};

/**
 * Label of a physical key. With the keyboard layout map (`navigator.keyboard.getLayoutMap()`)
 * it is the character printed on the user's key: "Q" for `KeyA` on AZERTY.
 */
export function keyLabel(code: string, layout?: ReadonlyMap<string, string> | null): string {
  const local = layout?.get(code);
  if (local && local.trim()) return local.toUpperCase();
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return letter[1]!;
  const digit = /^Digit(\d)$/.exec(code);
  if (digit) return digit[1]!;
  const numpad = /^Numpad(\d)$/.exec(code);
  if (numpad) return `Num ${numpad[1]}`;
  return QWERTY_LABELS[code] ?? code;
}

/** Stroke level from the modifiers held: Shift = accent, Alt = ghost. */
export function levelFromModifiers(e: { shiftKey: boolean; altKey: boolean }): VelocityLevel {
  if (e.shiftKey) return 'accent';
  if (e.altKey) return 'ghost';
  return 'normal';
}

export function elementForKey(kit: readonly KitElement[], code: string): KitElement | undefined {
  return kit.find((e) => e.key === code);
}

/** The browser's keyboard layout map, when available (Chromium, WebView2). */
export async function loadKeyboardLayout(): Promise<ReadonlyMap<string, string> | null> {
  const keyboard = (
    navigator as Navigator & {
      keyboard?: { getLayoutMap?: () => Promise<ReadonlyMap<string, string>> };
    }
  ).keyboard;
  try {
    return (await keyboard?.getLayoutMap?.()) ?? null;
  } catch {
    return null;
  }
}
