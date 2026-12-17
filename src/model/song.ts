import { DEFAULT_KIT } from './kit';
import { createPattern } from './project';
import type { KitElement, Pattern, Project, SongSection } from './types';

/**
 * Pure operations on the song timeline, the pattern list and the kit rows.
 * Indexes out of range are ignored (the project is returned unchanged).
 */

export const REPEAT_RANGE = { min: 1, max: 64 } as const;

/** Moves an item; `to` is the index the item ends up at. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= items.length || to < 0 || to >= items.length || from === to) {
    return [...items];
  }
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

// ---------- patterns ----------

/** Adds a new empty pattern after the others, with the same meter and length as `like`. */
export function addPattern(project: Project, name: string, like?: Pattern): Project {
  const pattern = createPattern({
    name,
    bars: like?.bars ?? 1,
    timeSignature: like?.timeSignature ?? [4, 4],
    gridDivision: like?.gridDivision ?? 4,
  });
  return { ...project, patterns: [...project.patterns, pattern] };
}

export function renamePattern(project: Project, patternId: string, name: string): Project {
  const trimmed = name.trim();
  if (!trimmed) return project;
  return {
    ...project,
    patterns: project.patterns.map((p) => (p.id === patternId ? { ...p, name: trimmed } : p)),
  };
}

/** Removes a pattern and every song section that uses it. The last pattern cannot be removed. */
export function deletePattern(project: Project, patternId: string): Project {
  if (project.patterns.length <= 1) return project;
  return {
    ...project,
    patterns: project.patterns.filter((p) => p.id !== patternId),
    song: project.song.filter((s) => s.patternId !== patternId),
  };
}

// ---------- song ----------

/** Inserts a section playing `patternId` once, at `index` (default: at the end). */
export function addSection(project: Project, patternId: string, index?: number): Project {
  if (!project.patterns.some((p) => p.id === patternId)) return project;
  const song = [...project.song];
  const at = index === undefined ? song.length : Math.min(Math.max(0, index), song.length);
  song.splice(at, 0, { patternId, repeat: 1 });
  return { ...project, song };
}

export function removeSection(project: Project, index: number): Project {
  if (index < 0 || index >= project.song.length) return project;
  return { ...project, song: project.song.filter((_, i) => i !== index) };
}

export function moveSection(project: Project, from: number, to: number): Project {
  return { ...project, song: moveItem(project.song, from, to) };
}

export function setSectionRepeat(project: Project, index: number, repeat: number): Project {
  const section = project.song[index];
  if (!section) return project;
  const clamped = Math.round(Math.min(REPEAT_RANGE.max, Math.max(REPEAT_RANGE.min, repeat)));
  const song: SongSection[] = project.song.map((s, i) =>
    i === index ? { ...s, repeat: clamped } : s,
  );
  return { ...project, song };
}

// ---------- kit rows ----------

export function setElementVisible(project: Project, elementId: string, visible: boolean): Project {
  return {
    ...project,
    kit: project.kit.map((e) => (e.id === elementId ? { ...e, visible } : e)),
  };
}

export function showAllElements(project: Project): Project {
  return { ...project, kit: project.kit.map((e) => (e.visible ? e : { ...e, visible: true })) };
}

export function moveElement(project: Project, from: number, to: number): Project {
  return { ...project, kit: moveItem(project.kit, from, to) };
}

/**
 * Maps a physical key (`KeyboardEvent.code`) to an element; `null` removes its key.
 * A key plays one element only: any other element using it loses it.
 */
export function setElementKey(project: Project, elementId: string, code: string | null): Project {
  if (!project.kit.some((e) => e.id === elementId)) return project;
  const kit = project.kit.map((e) => {
    if (e.id === elementId) return withKey(e, code);
    return code !== null && e.key === code ? withKey(e, null) : e;
  });
  return { ...project, kit };
}

/** Default keys for the built-in elements. Other elements keep theirs if no default uses it. */
export function resetElementKeys(project: Project): Project {
  const defaults = new Map(DEFAULT_KIT.map((e) => [e.id, e.key ?? null]));
  const defaultCodes = new Set(DEFAULT_KIT.map((e) => e.key));
  const kit = project.kit.map((e) => {
    if (defaults.has(e.id)) return withKey(e, defaults.get(e.id) ?? null);
    return e.key !== undefined && defaultCodes.has(e.key) ? withKey(e, null) : e;
  });
  return { ...project, kit };
}

function withKey(element: KitElement, code: string | null): KitElement {
  if (code === null) {
    const rest = { ...element };
    delete rest.key;
    return rest;
  }
  return { ...element, key: code };
}

/** `name`, or "name 2", "name 3"… if a pattern already has it. */
export function uniqueName(project: Project, name: string): string {
  const taken = new Set(project.patterns.map((p) => p.name));
  if (!taken.has(name)) return name;
  for (let n = 2; ; n++) {
    if (!taken.has(`${name} ${n}`)) return `${name} ${n}`;
  }
}

/** Name for a new pattern that does not clash with existing ones: "Pattern 2", "Pattern 3"… */
export function uniquePatternName(project: Project, makeName: (n: number) => string): string {
  const taken = new Set(project.patterns.map((p) => p.name));
  for (let n = project.patterns.length + 1; ; n++) {
    const name = makeName(n);
    if (!taken.has(name)) return name;
  }
}
