import { createStore } from 'zustand/vanilla';
import type { MetronomeSettings, PlaybackSnapshot } from '../engine/types';
import {
  cellToTick,
  cycleHit,
  hitInCell,
  resizePattern,
  setHit,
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

export interface AppState {
  /** The project, with undo/redo. */
  history: History<Project>;
  /** Pattern being edited. */
  currentPatternId: string;
  /** Listening preference: not part of the project, not undoable. */
  metronome: MetronomeSettings;

  /**
   * Mouse click on a grid cell: cycles normal → accent → ghost → empty.
   * With `level`, sets that level instead (or clears the cell if it already has it).
   * Returns the new velocity of the cell, for the sound preview.
   */
  clickCell: (element: string, cell: number, level?: VelocityLevel) => Velocity | null;
  clearPattern: () => void;
  setDisplayTempo: (display: number) => void;
  setSwing: (swing: number) => void;
  setSwingUnit: (unit: 8 | 16) => void;
  setBars: (bars: number) => void;
  setTimeSignature: (ts: TimeSignature) => void;
  setGridDivision: (division: number) => void;
  setMetronome: (settings: Partial<MetronomeSettings>) => void;
  undo: () => void;
  redo: () => void;
}

export type AppStore = ReturnType<typeof createAppStore>;

export function currentPattern(state: Pick<AppState, 'history' | 'currentPatternId'>): Pattern {
  const { patterns } = state.history.present;
  const pattern = patterns.find((p) => p.id === state.currentPatternId) ?? patterns[0];
  if (!pattern) throw new Error('Project has no pattern');
  return pattern;
}

export function playbackSnapshot(state: AppState): PlaybackSnapshot {
  const project = state.history.present;
  return {
    pattern: currentPattern(state),
    kit: project.kit,
    tempo: project.tempo,
    swing: project.swing,
    swingUnit: project.swingUnit,
    velocities: project.velocities,
    metronome: state.metronome,
  };
}

const clamp = (value: number, { min, max }: { min: number; max: number }) =>
  Math.min(max, Math.max(min, value));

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
        coalesceKey,
      );
    };

    return {
      history: initHistory(project),
      currentPatternId: project.patterns[0]?.id ?? '',
      metronome: { enabled: false, clickEveryEighth: false },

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

      setMetronome: (settings) => set((s) => ({ metronome: { ...s.metronome, ...settings } })),

      undo: () => set((s) => ({ history: undo(s.history) })),
      redo: () => set((s) => ({ history: redo(s.history) })),
    };
  });
}
