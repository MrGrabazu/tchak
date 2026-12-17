import { describe, expect, it } from 'vitest';
import { createProject, findHit, PPQ, setHit } from '../model';
import { createAppStore, currentPattern, playbackSnapshot } from './appStore';

function setup() {
  const store = createAppStore(createProject());
  const pattern = () => currentPattern(store.getState());
  return { store, state: () => store.getState(), pattern };
}

describe('clickCell', () => {
  it('cycles a cell and returns the new velocity', () => {
    const { state, pattern } = setup();
    expect(state().clickCell('snare', 4)).toBe('normal');
    expect(findHit(pattern(), 'snare', PPQ)?.velocity).toBe('normal');
    expect(state().clickCell('snare', 4)).toBe('accent');
    expect(state().clickCell('snare', 4)).toBe('ghost');
    expect(state().clickCell('snare', 4)).toBeNull();
    expect(pattern().hits).toHaveLength(0);
  });

  it('sets a level directly, and clears the cell if it already has it', () => {
    const { state, pattern } = setup();
    expect(state().clickCell('kick', 0, 'accent')).toBe('accent');
    expect(state().clickCell('kick', 0, 'ghost')).toBe('ghost');
    expect(state().clickCell('kick', 0, 'ghost')).toBeNull();
    expect(pattern().hits).toHaveLength(0);
  });

  it('edits an off-grid hit in place', () => {
    const { store, state, pattern } = setup();
    const p = setHit(pattern(), 'snare', PPQ + 30, 'normal');
    store.setState((s) => ({
      history: { ...s.history, present: { ...s.history.present, patterns: [p] } },
    }));
    expect(state().clickCell('snare', 4)).toBe('accent');
    expect(pattern().hits).toEqual([{ element: 'snare', tick: PPQ + 30, velocity: 'accent' }]);
  });

  it('is undoable', () => {
    const { state, pattern } = setup();
    state().clickCell('kick', 0);
    state().undo();
    expect(pattern().hits).toHaveLength(0);
    state().redo();
    expect(pattern().hits).toHaveLength(1);
  });
});

describe('pattern settings', () => {
  it('drops hits past the end when bars are reduced', () => {
    const { state, pattern } = setup();
    state().clickCell('kick', 20); // bar 2
    state().setBars(1);
    expect(pattern().bars).toBe(1);
    expect(pattern().hits).toHaveLength(0);
  });

  it('clamps the number of bars', () => {
    const { state, pattern } = setup();
    state().setBars(99);
    expect(pattern().bars).toBe(16);
    state().setBars(0);
    expect(pattern().bars).toBe(1);
  });

  it('resets the grouping when the time signature changes', () => {
    const { store, state, pattern } = setup();
    const p = { ...pattern(), timeSignature: [7, 8] as const, grouping: [3, 2, 2] };
    store.setState((s) => ({
      history: { ...s.history, present: { ...s.history.present, patterns: [p] } },
    }));
    state().setTimeSignature([5, 8]);
    expect(pattern().timeSignature).toEqual([5, 8]);
    expect(pattern().grouping).toBeUndefined();
  });
});

describe('tempo', () => {
  it('reads the typed tempo in the beat unit of the meter', () => {
    const { state } = setup();
    state().setTimeSignature([6, 8]);
    state().setDisplayTempo(60); // dotted quarter = 60
    expect(state().history.present.tempo).toBe(90);
  });

  it('undoes a series of tempo changes in one step', () => {
    const { state } = setup();
    const before = state().history.present.tempo;
    for (const t of [100, 110, 120]) state().setDisplayTempo(t);
    state().undo();
    expect(state().history.present.tempo).toBe(before);
  });

  it('clamps the tempo', () => {
    const { state } = setup();
    state().setDisplayTempo(5000);
    expect(state().history.present.tempo).toBe(400);
  });
});

describe('playbackSnapshot', () => {
  it('carries the current pattern and the metronome settings', () => {
    const { state } = setup();
    state().setMetronome({ enabled: true });
    const s = playbackSnapshot(state());
    expect(s.pattern.id).toBe(state().currentPatternId);
    expect(s.metronome).toEqual({ enabled: true, clickEveryEighth: false });
  });

  it('does not put metronome changes in the undo history', () => {
    const { state } = setup();
    state().setMetronome({ enabled: true });
    expect(state().history.past).toHaveLength(0);
  });
});
