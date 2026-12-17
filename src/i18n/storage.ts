import { detectLocale, isLocale, type Locale } from '.';

const STORAGE_KEY = 'tchak.locale';

/** Saved language, else the system language, else English. */
export function loadLocale(): Locale {
  const saved = localStorage.getItem(STORAGE_KEY);
  return isLocale(saved) ? saved : detectLocale(navigator.languages);
}

export function saveLocale(locale: Locale): void {
  localStorage.setItem(STORAGE_KEY, locale);
}
