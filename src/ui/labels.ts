import type { I18n } from '../i18n/context';
import { isBuiltInElement, type KitElement } from '../model';

/** Display name of a kit element: user-given name, else the translated built-in name. */
export function elementName(element: KitElement, t: I18n['t']): string {
  if (element.name) return element.name;
  return isBuiltInElement(element.id) ? t(`kit.${element.id}`) : element.id;
}
