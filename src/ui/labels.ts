import type { I18n } from '../i18n/context';
import { isBuiltInElement, type KitElement, type Pattern } from '../model';

/** Display name of a kit element: user-given name, else the translated built-in name. */
export function elementName(element: KitElement, t: I18n['t']): string {
  if (element.name) return element.name;
  return isBuiltInElement(element.id) ? t(`kit.${element.id}`) : element.id;
}

export function barsLabel(count: number, t: I18n['t']): string {
  return count === 1 ? t('patterns.barsOne') : t('patterns.barsMany', { count });
}

export function patternInfo(pattern: Pattern, t: I18n['t']): string {
  const [beats, unit] = pattern.timeSignature;
  return `${beats}/${unit} · ${barsLabel(pattern.bars, t)}`;
}

/** Drag-and-drop payload types. */
export const DRAG = {
  pattern: 'application/x-tchak-pattern',
  section: 'application/x-tchak-section',
  row: 'application/x-tchak-row',
} as const;
