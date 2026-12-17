import { describe, expect, it } from 'vitest';
import { DEFAULT_KIT } from '../model';
import { elementForKey, isReservedKey, keyLabel, levelFromModifiers } from './keys';

describe('keyLabel', () => {
  it('shows the character of the user layout when known', () => {
    const azerty = new Map([
      ['KeyA', 'q'],
      ['Semicolon', 'm'],
    ]);
    expect(keyLabel('KeyA', azerty)).toBe('Q');
    expect(keyLabel('Semicolon', azerty)).toBe('M');
  });

  it('falls back to QWERTY labels', () => {
    expect(keyLabel('KeyA')).toBe('A');
    expect(keyLabel('Digit7')).toBe('7');
    expect(keyLabel('Semicolon')).toBe(';');
    expect(keyLabel('Numpad3')).toBe('Num 3');
    expect(keyLabel('IntlBackslash')).toBe('<');
  });

  it('falls back when the layout has no character for the key', () => {
    expect(keyLabel('KeyA', new Map([['KeyA', ' ']]))).toBe('A');
  });
});

describe('isReservedKey', () => {
  it.each(['Space', 'Escape', 'ArrowLeft', 'Delete', 'ShiftLeft', 'AltRight', 'F5'])(
    '%s is reserved',
    (code) => expect(isReservedKey(code)).toBe(true),
  );

  it.each(['KeyJ', 'Semicolon', 'Digit1', 'Numpad5'])('%s can play an element', (code) =>
    expect(isReservedKey(code)).toBe(false),
  );

  it('keeps every default key playable', () => {
    for (const e of DEFAULT_KIT) expect(isReservedKey(e.key!)).toBe(false);
  });
});

describe('levelFromModifiers', () => {
  it('maps Shift to accent and Alt to ghost', () => {
    expect(levelFromModifiers({ shiftKey: false, altKey: false })).toBe('normal');
    expect(levelFromModifiers({ shiftKey: true, altKey: false })).toBe('accent');
    expect(levelFromModifiers({ shiftKey: false, altKey: true })).toBe('ghost');
  });
});

describe('elementForKey', () => {
  it('finds the element played by a key', () => {
    expect(elementForKey(DEFAULT_KIT, 'KeyJ')?.id).toBe('kick');
    expect(elementForKey(DEFAULT_KIT, 'KeyZ')).toBeUndefined();
  });
});
