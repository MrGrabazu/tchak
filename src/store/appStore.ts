import { createStore } from 'zustand/vanilla';
import type { MetronomeSettings, PlaybackSnapshot, SequenceItem } from '../engine/types';
import {
  addPattern,
  addSection,
  barRange,
  cellToTick,
  clearRange,
  copyRange,
  cycleHit,
  grooveById,
  groovePattern,
  pasteClip,
  slicePattern,
  ticksPerBar,
  uniqueName,
  type BarClip,
  deletePattern,
  duplicatePattern,
  gridCells,
  hitInCell,
  moveElement,
  moveSection,
  patternLength,
  placeLiveHit,
  recordHit,
  removeSection,
  renamePattern,
  resetElementKeys,
  resizePattern,
  setElementKey,
  setElementVisible,
  setHit,
  setHitVelocity,
  setSectionRepeat,
  liveHitOffset,
  ticksToMs,
  showAllElements,
  tempoFromDisplay,
  tickToCell,
  type Pattern,
  type Project,
  type TimeSignature,
  type Velocity,
  type VelocityLevel,
} from '../model';
import { addImport, type MidiImport } from '../import/midi';
import { commit, initHistory, redo, undo, type History } from './history';

export const TEMPO_RANGE = { min: 20, max: 400 } as const;
export const BARS_RANGE = { min: 1, max: 16 } as const;

/** What the play button plays: the pattern being edited (looped), or the song. */
export type PlayMode = 'pattern' | 'song';

/** Live recording: add to the pattern, or replace the elements played. */
export type RecordMode = 'replace' | 'overdub';

export interface RecordSettings {
  /** Quantize grid, in cells per quarter note; 'grid' = the pattern's grid. */
  division: number | 'grid';
  /** 0 = keep the timing as played, 100 = snap to the grid. */
  strength: number;
  mode: RecordMode;
  /** One bar of metronome before recording starts. */
  countIn: boolean;
}

/** A recording in progress. Each pass of the loop is one undo step. */
export interface Take {
  id: number;
  patternId: string;
  /** Passes that recorded something, in order, with the elements played in each. */
  passes: { index: number; elements: string[] }[];
  /**
   * How early (negative) or late (positive) the last hits recorded were, in milliseconds,
   * before quantization; oldest first, at most `TAKE_OFFSETS` of them.
   */
  offsets: number[];
}

/** Hits remembered by the early/late indicator. */
export const TAKE_OFFSETS = 8;

export interface AppState {
  /** The project, with undo/redo. */
  history: History<Project>;
  /** Pattern being edited. */
  currentPatternId: string;

  // Document: where the project lives on disk.
  /** File the project was opened from or saved to; null for a new project. */
  filePath: string | null;
  /**
   * The project as it was last opened or saved (compared by reference, see `isDirty`).
   * Null when it was never saved (a MIDI import).
   */
  savedProject: Project | null;

  // Listening state: not part of the project, not undoable.
  metronome: MetronomeSettings;
  playMode: PlayMode;
  /** Start the song again when it ends. */
  songLoop: boolean;
  muted: string[];
  solo: string[];

  // Keyboard input: not part of the project, not undoable.
  /** Step input: drum keys place hits at the cursor. */
  stepMode: boolean;
  /** Cursor cell (see `stepCell`, which keeps it inside the pattern). */
  stepCursor: number;
  /** Step input moves the cursor one cell after each stroke. */
  autoAdvance: boolean;
  recordSettings: RecordSettings;
  take: Take | null;

  // Bar selection and clipboard: not part of the project, not undoable.
  /** Selected bars (0-based, inclusive) of a pattern; see `barSelection`. */
  selection: { patternId: string; from: number; to: number } | null;
  /** Pattern playback loops the selected bars only. */
  loopSelection: boolean;
  clipboard: BarClip | null;

  // ---------- grid ----------
  /**
   * Mouse click on a grid cell: cycles normal → accent → ghost → empty.
   * With `level`, sets that level instead (or clears the cell if it already has it).
   * Returns the new velocity of the cell, for the sound preview.
   */
  clickCell: (element: string, cell: number, level?: VelocityLevel) => Velocity | null;
  clearPattern: () => void;
  /**
   * Velocity lane: sets the raw MIDI velocity (1–127) of a hit of the current pattern.
   * Changes sharing `coalesceKey` (one drag) are undone in one step.
   */
  setHitVelocity: (element: string, tick: number, velocity: number, coalesceKey?: string) => void;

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

  // ---------- bars ----------
  /** Selects bars `from`…`to` of the current pattern (one bar when `to` is omitted). */
  selectBars: (from: number, to?: number) => void;
  /** Extends the selection to `bar` (Shift+click). */
  extendSelection: (bar: number) => void;
  selectAllBars: () => void;
  clearSelection: () => void;
  setLoopSelection: (on: boolean) => void;
  copyBars: () => void;
  cutBars: () => void;
  /** Pastes the clipboard at the first selected bar (bar 1 without a selection). */
  pasteBars: () => void;
  /** Removes the hits of the selected bars. */
  clearBars: () => void;

  /** Adds a pattern playing a starter groove, and selects it. */
  addGroovePattern: (grooveId: string, name: string) => void;

  // ---------- keyboard mapping ----------
  setElementKey: (elementId: string, code: string | null) => void;
  resetElementKeys: () => void;

  // ---------- step input ----------
  setStepMode: (on: boolean) => void;
  setAutoAdvance: (on: boolean) => void;
  setStepCursor: (cell: number) => void;
  /** Moves the cursor by `delta` cells, wrapping around the pattern. */
  moveStepCursor: (delta: number) => void;
  /** Places a hit of `element` at the cursor. */
  stepHit: (element: string, velocity: Velocity) => void;
  /** Removes every hit in the cursor's cell. */
  clearStep: () => void;

  // ---------- live recording ----------
  setRecordSettings: (settings: Partial<RecordSettings>) => void;
  /** Starts a take on the current pattern (and switches to pattern playback). */
  startTake: () => void;
  endTake: () => void;
  /**
   * Records a hit heard at `absTick` on the looping timeline. Returns false when it was not
   * recorded (no take, or played during the count-in).
   */
  recordHit: (element: string, absTick: number, velocity: Velocity) => boolean;
  /** Takes back what the last pass recorded. */
  undoLastPass: () => void;

  // ---------- document ----------
  /**
   * Replaces the project (new or opened file): clears the undo history and listening state.
   * `saved = false` marks it as having unsaved changes (a project made from a MIDI file).
   */
  loadProject: (project: Project, filePath: string | null, saved?: boolean) => void;
  /** Adds an imported MIDI part (patterns, song sections, kit elements) and selects it. */
  addImport: (imported: MidiImport) => void;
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

/** Cursor cell of step input, inside the current pattern. */
export function stepCell(state: Pick<AppState, 'history' | 'currentPatternId' | 'stepCursor'>) {
  const cells = gridCells(currentPattern(state));
  return ((state.stepCursor % cells) + cells) % cells;
}

/** Selected bars of the current pattern (inside it), or null. */
export function barSelection(
  state: Pick<AppState, 'history' | 'currentPatternId' | 'selection'>,
): { from: number; to: number } | null {
  const { selection } = state;
  const pattern = currentPattern(state);
  if (!selection || selection.patternId !== pattern.id) return null;
  const from = Math.min(selection.from, selection.to);
  const to = Math.min(Math.max(selection.from, selection.to), pattern.bars - 1);
  return from <= to ? { from, to } : null;
}

/** Pattern being recorded, or null. */
export function takePattern(state: Pick<AppState, 'history' | 'take'>): Pattern | null {
  const { take } = state;
  return (take && state.history.present.patterns.find((p) => p.id === take.patternId)) ?? null;
}

/** The current pattern as pattern playback plays it: whole, or only the looped selection. */
function patternItem(state: AppState): SequenceItem {
  const pattern = currentPattern(state);
  const selected = state.loopSelection ? barSelection(state) : null;
  if (!selected) return { pattern, repeat: 1 };
  return {
    pattern: slicePattern(pattern, selected.from, selected.to),
    repeat: 1,
    offset: barRange(pattern, selected.from, selected.to)[0],
  };
}

export function playbackSnapshot(state: AppState): PlaybackSnapshot {
  const project = state.history.present;
  // While recording, the recorded pattern loops, whatever is selected.
  const recorded = takePattern(state);
  const song = state.playMode === 'song' && !recorded;
  return {
    sequence: song
      ? songSequence(project)
      : [recorded ? { pattern: recorded, repeat: 1 } : patternItem(state)],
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

let takeCounter = 0;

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
      stepMode: false,
      stepCursor: 0,
      autoAdvance: true,
      recordSettings: { division: 'grid', strength: 100, mode: 'replace', countIn: true },
      take: null,
      selection: null,
      loopSelection: false,
      clipboard: null,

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

      setHitVelocity: (element, tick, velocity, coalesceKey) => {
        const pattern = currentPattern(get());
        const next = setHitVelocity(pattern, element, tick, velocity);
        if (next !== pattern) updatePattern(() => next, coalesceKey && `velocity:${coalesceKey}`);
      },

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

      selectBars: (from, to = from) =>
        set({ selection: { patternId: currentPattern(get()).id, from, to } }),

      extendSelection: (bar) => {
        const anchor = get().selection;
        const patternId = currentPattern(get()).id;
        set({
          selection:
            anchor?.patternId === patternId
              ? { ...anchor, to: bar }
              : { patternId, from: bar, to: bar },
        });
      },

      selectAllBars: () => {
        const pattern = currentPattern(get());
        set({ selection: { patternId: pattern.id, from: 0, to: pattern.bars - 1 } });
      },

      clearSelection: () => set({ selection: null }),
      setLoopSelection: (loopSelection) => set({ loopSelection }),

      copyBars: () => {
        const selected = barSelection(get());
        if (!selected) return;
        const pattern = currentPattern(get());
        const [start, end] = barRange(pattern, selected.from, selected.to);
        set({ clipboard: copyRange(pattern, start, end) });
      },

      cutBars: () => {
        get().copyBars();
        get().clearBars();
      },

      pasteBars: () => {
        const { clipboard } = get();
        if (!clipboard) return;
        const pattern = currentPattern(get());
        const from = barSelection(get())?.from ?? 0;
        const [start] = barRange(pattern, from, from);
        updatePattern((p) => pasteClip(p, clipboard, start));
        // Select what was pasted, ready to paste again after it.
        const bars = Math.max(1, Math.round(clipboard.length / ticksPerBar(pattern.timeSignature)));
        set({
          selection: { patternId: pattern.id, from, to: Math.min(from + bars, pattern.bars) - 1 },
        });
      },

      clearBars: () => {
        const selected = barSelection(get());
        if (!selected) return;
        updatePattern((p) => clearRange(p, ...barRange(p, selected.from, selected.to)));
      },

      addGroovePattern: (grooveId, name) => {
        const groove = grooveById(grooveId);
        if (!groove) return;
        addAndSelect((p) => ({
          ...p,
          patterns: [...p.patterns, groovePattern(groove, uniqueName(p, name))],
        }));
      },

      setElementKey: (elementId, code) => updateProject((p) => setElementKey(p, elementId, code)),
      resetElementKeys: () => updateProject(resetElementKeys),

      setStepMode: (stepMode) => set({ stepMode }),
      setAutoAdvance: (autoAdvance) => set({ autoAdvance }),
      setStepCursor: (stepCursor) => set({ stepCursor }),
      moveStepCursor: (delta) => set((s) => ({ stepCursor: stepCell(s) + delta })),

      stepHit: (element, velocity) => {
        const pattern = currentPattern(get());
        const cell = stepCell(get());
        const existing = hitInCell(pattern, element, cell);
        const tick = existing?.tick ?? cellToTick(cell, pattern.gridDivision);
        updatePattern((p) => setHit(p, element, tick, velocity));
      },

      clearStep: () => {
        const cell = stepCell(get());
        updatePattern((p) => {
          const hits = p.hits.filter((h) => tickToCell(h.tick, p.gridDivision) !== cell);
          return hits.length === p.hits.length ? p : { ...p, hits };
        });
      },

      setRecordSettings: (settings) =>
        set((s) => ({ recordSettings: { ...s.recordSettings, ...settings } })),

      startTake: () => {
        if (get().take) return;
        takeCounter += 1;
        set({
          take: { id: takeCounter, patternId: currentPattern(get()).id, passes: [], offsets: [] },
          playMode: 'pattern',
        });
      },

      endTake: () => set({ take: null }),

      recordHit: (element, absTick, velocity) => {
        const s = get();
        const { take, recordSettings: settings } = s;
        const pattern = takePattern(s);
        if (!take || !pattern) return false;
        const division = settings.division === 'grid' ? pattern.gridDivision : settings.division;
        const place = placeLiveHit(
          absTick,
          patternLength(pattern),
          division,
          settings.strength / 100,
        );
        if (!place) return false;

        const last = take.passes.at(-1);
        const earlier = last?.index === place.pass ? take.passes.slice(0, -1) : take.passes;
        const current = last?.index === place.pass ? last : { index: place.pass, elements: [] };
        // Replace mode: the first time an element is played in the take, its hits go.
        const firstInTake = ![...earlier, current].some((p) => p.elements.includes(element));
        const replace = settings.mode === 'replace' && firstInTake;

        updateProject(
          (p) => ({
            ...p,
            patterns: p.patterns.map((x) =>
              x.id === pattern.id ? recordHit(x, element, place.tick, velocity, replace) : x,
            ),
          }),
          `take:${take.id}:${place.pass}`,
        );
        const elements = current.elements.includes(element)
          ? current.elements
          : [...current.elements, element];
        const offset = ticksToMs(liveHitOffset(absTick, division), s.history.present.tempo);
        set({
          take: {
            ...take,
            passes: [...earlier, { index: place.pass, elements }],
            offsets: [...take.offsets, Math.round(offset * 10) / 10].slice(-TAKE_OFFSETS),
          },
        });
        return true;
      },

      undoLastPass: () => {
        const { take } = get();
        if (!take || take.passes.length === 0) return;
        set((s) => ({
          take: { ...take, passes: take.passes.slice(0, -1) },
          history: undo(s.history),
        }));
      },

      addImport: (imported) => {
        updateProject((p) => addImport(p, imported));
        const first = imported.patterns[0];
        if (first) set({ currentPatternId: first.id, selection: null });
      },

      loadProject: (next, filePath, saved = true) =>
        set({
          history: initHistory(next),
          currentPatternId: next.patterns[0]?.id ?? '',
          filePath,
          savedProject: saved ? next : null,
          muted: [],
          solo: [],
          stepCursor: 0,
          take: null,
          selection: null,
        }),

      markSaved: (filePath, saved) => set({ filePath, savedProject: saved }),

      undo: () => set((s) => ({ history: undo(s.history) })),
      redo: () => set((s) => ({ history: redo(s.history) })),
    };
  });
}
