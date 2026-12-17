import { describe, expect, it } from 'vitest';
import { BUILT_IN_ELEMENTS } from '../model';
import { LOCALES, MESSAGES, detectLocale, translate } from '.';

function keysOf(node: unknown, prefix = ''): string[] {
  if (typeof node !== 'object' || node === null) return [prefix];
  return Object.entries(node).flatMap(([k, v]) => keysOf(v, prefix ? `${prefix}.${k}` : k));
}

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
}

describe('locales', () => {
  const reference = keysOf(MESSAGES.en).sort();

  it.each(LOCALES)('%s has exactly the same keys as English', (locale) => {
    expect(keysOf(MESSAGES[locale]).sort()).toEqual(reference);
  });

  it.each(LOCALES)('%s has no empty message', (locale) => {
    for (const key of reference) {
      expect(translate(locale, key as never).trim(), key).not.toBe('');
    }
  });

  it.each(LOCALES)('%s uses the same placeholders as English', (locale) => {
    for (const key of reference) {
      const en = placeholders(translate('en', key as never));
      expect(placeholders(translate(locale, key as never)), key).toEqual(en);
    }
  });

  it('translates every built-in kit element', () => {
    for (const id of BUILT_IN_ELEMENTS) {
      expect(reference).toContain(`kit.${id}`);
    }
  });
});

describe('translate', () => {
  it('translates a key', () => {
    expect(translate('en', 'kit.kick')).toBe('Kick');
    expect(translate('de', 'kit.kick')).toBe('Bassdrum');
  });

  it('fills placeholders', () => {
    expect(translate('en', 'defaults.copyName', { name: 'Verse' })).toBe('Verse (copy)');
  });

  it('leaves unknown placeholders untouched', () => {
    expect(translate('en', 'defaults.copyName', {})).toBe('{name} (copy)');
  });
});

describe('detectLocale', () => {
  it('matches on the language part of a tag', () => {
    expect(detectLocale(['fr-CA', 'en-US'])).toBe('fr');
    expect(detectLocale(['de-AT'])).toBe('de');
  });

  it('skips unsupported languages', () => {
    expect(detectLocale(['pt-BR', 'it-IT'])).toBe('it');
  });

  it('falls back to English', () => {
    expect(detectLocale(['ja-JP'])).toBe('en');
    expect(detectLocale([])).toBe('en');
  });
});
