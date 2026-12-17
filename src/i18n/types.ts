import type { en } from './locales/en';

type DeepString<T> = { readonly [K in keyof T]: T[K] extends string ? string : DeepString<T[K]> };

/** Shape every locale must match: same keys as English, any string values. */
export type Messages = DeepString<typeof en>;

type Join<K extends string, P extends string> = `${K}.${P}`;

/** Dot-separated path to a message, e.g. "kit.snare". Checked at compile time. */
export type MessageKey<T = Messages> = {
  [K in keyof T & string]: T[K] extends string ? K : Join<K, MessageKey<T[K]>>;
}[keyof T & string];

export type MessageParams = Record<string, string | number>;
