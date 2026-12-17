import { createStore } from 'zustand/vanilla';
import type { MetronomeSettings, PlaybackSnapshot, SequenceItem } from '../engine/types';
import {
  addPattern,
  addSection,
  cellToTick,
  cycleHit,
  deletePattern,
  duplicatePattern,
  hitInCell,
  moveElement,
  moveSection,
  removeSection,
  renamePattern,
  resizePattern,
  setElementVisible,
  setHit,
  setSectionRepeat,
  showAllElements,
  tempoFromDisplay,
  type Pattern,
  type Project,
  type TimeSignature,
  type Velocity,
  type VelocityLevel,
} from '../model';
import { commit, initHistory, redo, undo, type History } from './history';

export const TEMPO_RANGE = { min: 20, max: 400 } as const;
export const BARS_RANGE = { min: 1, max: 16 } as const;

/** What the play button plays: the pattern being edited (looped), or the song. */
export type PlayMode = 'pattern' | 'song';

export interface AppState {
  /** The project, with undo/redo. */
  history: History<Project>;
  /** Pattern being edited. */
  currentPatternId: string;

  // Document: where the project lives on disk.
  /** File the project was opened from or saved to; null for a new project. */
  filePath: string | null;
  /** The project as it was last opened or saved (compared by reference, see `isDirty`). */
  savedProject: Project;

  // Listening state: not part of the project, not undoable.
  metronome: MetronomeSettings;
  playMode: PlayMode;
  /** Start the song again when it ends. */
  songLoop: boolean;
  muted: string[];
  solo: string[];

  // ---------- grid ----------
  /**
   * Mouse click on a grid cell: cycles normal → accent → ghost → empty.
   * With `level`, sets that level instead (or clears the cell if it already has it).
   * Returns the new velocity of the cell, for the sound preview.
   */
  clickCell: (element: string, cell: number, level?: VelocityLevel) => Velocity | null;
  clearPattern: () => void;

  // ---------- project settings ----------
  setDisplayTempo: (display: number) => void;
  setSwing: (swing: number) => void;
  setSwingUnit: (unit: 8 | 16) => void;

  // ---------- current pattern settings ----------
  setBars: (bars: number) => void;
  setTimeSignature: (ts: TimeSignature) => void;
  setGridDivision: (division: number) => void;

  // ---------- patterns ----------
  selectPattern: (patternId: string) => void;
  /** Adds an empty pattern shaped like the current one, and selects it. */
  addPattern: (name: string) => void;
  /** Copies a pattern under the given name, and selects the copy. */
  duplicatePattern: (patternId: string, name: string) => void;
  renamePattern: (patternId: string, name: string) => void;
  /** Removes a pattern and its song sections. The last pattern cannot be removed. */
  deletePattern: (patternId: string) => void;

  // ---------- song ----------
  addSection: (patternId: string, index?: number) => void;
  removeSection: (index: number) => void;
  moveSection: (from: number, to: number) => void;
  setSectionRepeat: (index: number, repeat: number) => void;

  // ---------- kit rows ----------
  toggleMute: (elementId: string) => void;
  toggleSolo: (elementId: string) => void;
  hideElement: (elementId: string) => void;
  showAllElements: () => void;
  moveElement: (from: number, to: number) => void;

  // ---------- listening ----------
  setMetronome: (settings: Partial<MetronomeSettings>) => void;
  setPlayMode: (mode: PlayMode) => void;
  setSongLoop: (loop: boolean) => void;

  // ---------- document ----------
  /** Replaces the project (new or opened file): clears the undo history and listening state. */
  loadProject: (project: Project, filePath: string | null) => void;
  /**
   * Records that `saved` was written to `filePath` (null in the browser, where the file is
   * downloaded and its path is unknown). Pass the project that was written: edits
   * made while the file was being written stay unsaved.
   */
  markSaved: (filePath: string | null, saved: Project) => void;

  undo: () => void;
  redo: () => void;
}

/** True when the project has changes that are not on disk. */
export function isDirty(state: Pick<AppState, 'history' | 'savedProject'>): boolean {
  return state.history.present !== state.savedProject;
}

export type AppStore = ReturnType<typeof createAppStore>;

export function currentPattern(state: Pick<AppState, 'history' | 'currentPatternId'>): Pattern {
  const { patterns } = state.history.present;
  const pattern = patterns.find((p) => p.id === state.currentPatternId) ?? patterns[0];
  if (!pattern) throw new Error('Project has no pattern');
  return pattern;
}

/** The song as the engine plays it: sections whose pattern exists. */
export function songSequence(project: Project): SequenceItem[] {
  const byId = new Map(project.patterns.map((p) => [p.id, p]));
  return project.song.flatMap((s) => {
    const pattern = byId.get(s.patternId);
    return pattern ? [{ pattern, repeat: s.repeat }] : [];
  });
}

export function playbackSnapshot(state: AppState): PlaybackSnapshot {
  const project = state.history.present;
  const song = state.playMode === 'song';
  return {
    sequence: song ? songSequence(project) : [{ pattern: currentPattern(state), repeat: 1 }],
    loop: song ? state.songLoop : true,
    kit: project.kit,
    tempo: project.tempo,
    swing: project.swing,
    swingUnit: project.swingUnit,
    velocities: project.velocities,
    metronome: state.metronome,
    muted: state.muted,
    solo: state.solo,
  };
}

const clamp = (value: number, { min, max }: { min: number; max: number }) =>
  Math.min(max, Math.max(min, value));

const toggle = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

export function createAppStore(project: Project) {
  return createStore<AppState>()((set, get) => {
    const updateProject = (fn: (p: Project) => Project, coalesceKey?: string) =>
      set((s) => ({ history: commit(s.history, fn(s.history.present), coalesceKey) }));

    const updatePattern = (fn: (p: Pattern) => Pattern, coalesceKey?: string) => {
      const id = currentPattern(get()).id;
      updateProject(
        (project) => ({
          ...project,
          patterns: project.patterns.map((p) => (p.id === id ? fn(p) : p)),
        }),
        coalesceKey && `${coalesceKey}:${id}`,
      );
    };

    /** Applies a change that adds one pattern, then selects the new pattern. */
    const addAndSelect = (fn: (p: Project) => Project) => {
      const before = get().history.present.patterns.map((p) => p.id);
      updateProject(fn);
      const added = get().history.present.patterns.find((p) => !before.includes(p.id));
      if (added) set({ currentPatternId: added.id });
    };

    return {
      history: initHistory(project),
      currentPatternId: project.patterns[0]?.id ?? '',
      filePath: null,
      savedProject: project,
      metronome: { enabled: false, clickEveryEighth: false },
      playMode: 'pattern',
      songLoop: false,
      muted: [],
      solo: [],

      clickCell: (element, cell, level) => {
        const pattern = currentPattern(get());
        const existing = hitInCell(pattern, element, cell);
        const tick = existing?.tick ?? cellToTick(cell, pattern.gridDivision);
        const next =
          level === undefined
            ? cycleHit(pattern, element, tick)
            : setHit(pattern, element, tick, existing?.velocity === level ? null : level);
        updatePattern(() => next);
        return next.hits.find((h) => h.element === element && h.tick === tick)?.velocity ?? null;
      },

      clearPattern: () => updatePattern((p) => ({ ...p, hits: [] })),

      setDisplayTempo: (display) => {
        const ts = currentPattern(get()).timeSignature;
        const tempo = clamp(tempoFromDisplay(display, ts), TEMPO_RANGE);
        updateProject((p) => ({ ...p, tempo }), 'tempo');
      },

      setSwing: (swing) =>
        updateProject((p) => ({ ...p, swing: clamp(swing, { min: 0, max: 100 }) }), 'swing'),

      setSwingUnit: (swingUnit) => updateProject((p) => ({ ...p, swingUnit })),

      setBars: (bars) =>
        updatePattern((p) => resizePattern(p, Math.round(clamp(bars, BARS_RANGE))), 'bars'),

      setTimeSignature: (ts) =>
        // A grouping only makes sense for the meter it was made for.
        updatePattern((p) => ({ ...resizePattern(p, p.bars, ts), grouping: undefined })),

      setGridDivision: (gridDivision) => updatePattern((p) => ({ ...p, gridDivision })),

      selectPattern: (patternId) => {
        if (get().history.present.patterns.some((p) => p.id === patternId)) {
          set({ currentPatternId: patternId });
        }
      },

      addPattern: (name) => {
        const like = currentPattern(get());
        addAndSelect((p) => addPattern(p, name, like));
      },

      duplicatePattern: (patternId, name) =>
        addAndSelect((p) => duplicatePattern(p, patternId, name)),

      renamePattern: (patternId, name) => updateProject((p) => renamePattern(p, patternId, name)),

      deletePattern: (patternId) => {
        const { patterns } = get().history.present;
        const index = patterns.findIndex((p) => p.id === patternId);
        updateProject((p) => deletePattern(p, patternId));
        const remaining = get().history.present.patterns;
        if (get().currentPatternId === patternId && remaining.length < patterns.length) {
          const neighbour = remaining[Math.min(index, remaining.length - 1)];
          if (neighbour) set({ currentPatternId: neighbour.id });
        }
      },

      addSection: (patternId, index) => updateProject((p) => addSection(p, patternId, index)),
      removeSection: (index) => updateProject((p) => removeSection(p, index)),
      moveSection: (from, to) => updateProject((p) => moveSection(p, from, to)),
      setSectionRepeat: (index, repeat) =>
        updateProject((p) => setSectionRepeat(p, index, repeat), `repeat:${index}`),

      toggleMute: (elementId) => set((s) => ({ muted: toggle(s.muted, elementId) })),
      toggleSolo: (elementId) => set((s) => ({ solo: toggle(s.solo, elementId) })),
      hideElement: (elementId) => updateProject((p) => setElementVisible(p, elementId, false)),
      showAllElements: () => updateProject(showAllElements),
      moveElement: (from, to) => updateProject((p) => moveElement(p, from, to)),

      setMetronome: (settings) => set((s) => ({ metronome: { ...s.metronome, ...settings } })),
      setPlayMode: (playMode) => set({ playMode }),
      setSongLoop: (songLoop) => set({ songLoop }),

      loadProject: (next, filePath) =>
        set({
          history: initHistory(next),
          currentPatternId: next.patterns[0]?.id ?? '',
          filePath,
          savedProject: next,
          muted: [],
          solo: [],
        }),

      markSaved: (filePath, saved) => set({ filePath, savedProject: saved }),

      undo: () => set((s) => ({ history: undo(s.history) })),
      redo: () => set((s) => ({ history: redo(s.history) })),
    };
  });
}
