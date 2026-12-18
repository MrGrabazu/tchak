import { describe, expect, it } from 'vitest';
import { createPattern, createProject, findHit, PPQ, setHit } from '../model';
import {
  barSelection,
  createAppStore,
  currentPattern,
  isDirty,
  playbackSnapshot,
  stepCell,
  TAKE_OFFSETS,
} from './appStore';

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
  it('loops the current pattern in pattern mode', () => {
    const { state } = setup();
    state().setMetronome({ enabled: true });
    const s = playbackSnapshot(state());
    expect(s.sequence.map((i) => i.pattern.id)).toEqual([state().currentPatternId]);
    expect(s.loop).toBe(true);
    expect(s.metronome).toEqual({ enabled: true, clickEveryEighth: false });
  });

  it('plays the song in song mode, looping only on request', () => {
    const { state } = setup();
    state().addPattern('Chorus');
    const chorusId = state().currentPatternId;
    state().addSection(chorusId);
    state().setSectionRepeat(1, 3);
    state().setPlayMode('song');
    let s = playbackSnapshot(state());
    expect(s.sequence.map((i) => [i.pattern.name, i.repeat])).toEqual([
      ['Verse', 1],
      ['Chorus', 3],
    ]);
    expect(s.loop).toBe(false);
    state().setSongLoop(true);
    s = playbackSnapshot(state());
    expect(s.loop).toBe(true);
  });

  it('carries mute and solo', () => {
    const { state } = setup();
    state().toggleMute('kick');
    state().toggleSolo('snare');
    state().toggleSolo('snare');
    expect(playbackSnapshot(state())).toMatchObject({ muted: ['kick'], solo: [] });
  });

  it('keeps listening settings out of the undo history', () => {
    const { state } = setup();
    state().setMetronome({ enabled: true });
    state().toggleMute('kick');
    state().setPlayMode('song');
    expect(state().history.past).toHaveLength(0);
  });
});

describe('patterns', () => {
  it('adds a pattern and selects it', () => {
    const { state, pattern } = setup();
    const first = pattern().id;
    state().addPattern('Chorus');
    expect(pattern().name).toBe('Chorus');
    expect(pattern().id).not.toBe(first);
    expect(state().history.present.patterns).toHaveLength(2);
  });

  it('duplicates a pattern with its hits and selects the copy', () => {
    const { state, pattern } = setup();
    state().clickCell('kick', 0);
    state().duplicatePattern(pattern().id, 'Verse 2');
    expect(pattern().name).toBe('Verse 2');
    expect(pattern().hits).toHaveLength(1);
  });

  it('selects a neighbour when the current pattern is deleted', () => {
    const { state, pattern } = setup();
    const first = pattern().id;
    state().addPattern('Chorus');
    state().deletePattern(pattern().id);
    expect(pattern().id).toBe(first);
  });

  it('keeps the selection when another pattern is deleted', () => {
    const { state, pattern } = setup();
    const first = pattern().id;
    state().addPattern('Chorus');
    const chorus = pattern().id;
    state().deletePattern(first);
    expect(pattern().id).toBe(chorus);
  });

  it('undoes a deletion', () => {
    const { state } = setup();
    state().addPattern('Chorus');
    state().deletePattern(state().currentPatternId);
    state().undo();
    expect(state().history.present.patterns.map((p) => p.name)).toEqual(['Verse', 'Chorus']);
  });

  it('ignores selecting an unknown pattern', () => {
    const { state, pattern } = setup();
    const first = pattern().id;
    state().selectPattern('nope');
    expect(pattern().id).toBe(first);
  });
});

describe('song', () => {
  it('merges repeat changes on the same section into one undo step', () => {
    const { state } = setup();
    for (const r of [2, 3, 4]) state().setSectionRepeat(0, r);
    expect(state().history.present.song[0]!.repeat).toBe(4);
    state().undo();
    expect(state().history.present.song[0]!.repeat).toBe(1);
  });
});

describe('kit rows', () => {
  it('hides a row (undoable) and shows all rows again', () => {
    const { state } = setup();
    state().hideElement('ride_bell');
    expect(state().history.present.kit.find((e) => e.id === 'ride_bell')?.visible).toBe(false);
    state().showAllElements();
    expect(state().history.present.kit.every((e) => e.visible)).toBe(true);
    state().undo();
    expect(state().history.present.kit.find((e) => e.id === 'ride_bell')?.visible).toBe(false);
  });
});

describe('step input', () => {
  it('places hits at the cursor and keeps it inside the pattern', () => {
    const { state, pattern } = setup();
    const cells = 2 * 16; // createProject: 2 bars of 4/4, 16ths
    state().setStepCursor(4);
    state().stepHit('snare', 'accent');
    expect(findHit(pattern(), 'snare', PPQ)?.velocity).toBe('accent');
    state().moveStepCursor(-5);
    expect(stepCell(state())).toBe(cells - 1);
    state().moveStepCursor(1);
    expect(stepCell(state())).toBe(0);
  });

  it('plays a chord: several elements on the same step', () => {
    const { state, pattern } = setup();
    state().stepHit('kick', 'normal');
    state().stepHit('crash', 'accent');
    expect(
      pattern()
        .hits.map((h) => h.element)
        .sort(),
    ).toEqual(['crash', 'kick']);
  });

  it('clears the cursor cell', () => {
    const { state, pattern } = setup();
    state().stepHit('kick', 'normal');
    state().stepHit('crash', 'normal');
    state().setStepCursor(1);
    state().stepHit('kick', 'normal');
    state().setStepCursor(0);
    state().clearStep();
    expect(pattern().hits).toEqual([{ element: 'kick', tick: PPQ / 4, velocity: 'normal' }]);
  });
});

describe('live recording', () => {
  const BAR = 4 * PPQ;

  function recording(mode: 'replace' | 'overdub' = 'overdub') {
    const s = setup();
    // Existing groove: hi-hat on every beat of bar 1, kick on 1.
    for (const cell of [0, 4, 8, 12]) s.state().clickCell('hh_closed', cell);
    s.state().clickCell('kick', 0);
    s.state().setRecordSettings({ mode });
    s.state().startTake();
    return s;
  }

  const hitsOf = (pattern: ReturnType<typeof setup>['pattern'], element: string) =>
    pattern()
      .hits.filter((h) => h.element === element)
      .map((h) => h.tick);

  it('switches to pattern playback of the recorded pattern', () => {
    const { state } = setup();
    state().setPlayMode('song');
    state().startTake();
    expect(state().playMode).toBe('pattern');
    expect(playbackSnapshot(state()).sequence).toHaveLength(1);
  });

  it('quantizes hits and folds the passes onto the pattern', () => {
    const { state, pattern } = recording();
    const length = 2 * BAR;
    expect(state().recordHit('snare', PPQ + 30, 'normal')).toBe(true);
    expect(state().recordHit('snare', length + 3 * PPQ - 20, 'normal')).toBe(true);
    expect(hitsOf(pattern, 'snare')).toEqual([PPQ, 3 * PPQ]);
  });

  it('ignores hits during the count-in', () => {
    const { state, pattern } = recording();
    expect(state().recordHit('snare', -PPQ, 'normal')).toBe(false);
    expect(hitsOf(pattern, 'snare')).toEqual([]);
  });

  it('follows the quantize settings', () => {
    const { state, pattern } = recording();
    state().setRecordSettings({ strength: 0 });
    state().recordHit('snare', PPQ + 30, 'normal');
    expect(hitsOf(pattern, 'snare')).toEqual([PPQ + 30]);
    state().setRecordSettings({ strength: 100, division: 2 });
    state().recordHit('kick', PPQ + 300, 'normal');
    expect(hitsOf(pattern, 'kick')).toEqual([0, PPQ + 480]);
  });

  it('overdub keeps what was there', () => {
    const { state, pattern } = recording('overdub');
    state().recordHit('hh_closed', PPQ / 2, 'normal');
    expect(hitsOf(pattern, 'hh_closed')).toEqual([0, PPQ / 2, PPQ, 2 * PPQ, 3 * PPQ]);
  });

  it('replace clears an element the first time it is played, and only that element', () => {
    const { state, pattern } = recording('replace');
    state().recordHit('hh_closed', PPQ / 2, 'normal');
    state().recordHit('hh_closed', (3 * PPQ) / 2, 'normal');
    expect(hitsOf(pattern, 'hh_closed')).toEqual([PPQ / 2, (3 * PPQ) / 2]);
    expect(hitsOf(pattern, 'kick')).toEqual([0]);
    // Second pass: added to what the take recorded.
    state().recordHit('hh_closed', 2 * BAR + PPQ, 'normal');
    expect(hitsOf(pattern, 'hh_closed')).toEqual([PPQ / 2, PPQ, (3 * PPQ) / 2]);
  });

  it('undoes the last pass, one pass at a time', () => {
    const { state, pattern } = recording();
    const length = 2 * BAR;
    state().recordHit('snare', PPQ, 'normal');
    state().recordHit('snare', 3 * PPQ, 'normal');
    state().recordHit('snare', length + 2 * PPQ, 'normal');
    expect(hitsOf(pattern, 'snare')).toEqual([PPQ, 2 * PPQ, 3 * PPQ]);
    state().undoLastPass();
    expect(hitsOf(pattern, 'snare')).toEqual([PPQ, 3 * PPQ]);
    state().undoLastPass();
    expect(hitsOf(pattern, 'snare')).toEqual([]);
    expect(hitsOf(pattern, 'hh_closed')).toHaveLength(4); // the groove is still there
    state().undoLastPass(); // nothing left in the take: no change
    expect(hitsOf(pattern, 'hh_closed')).toHaveLength(4);
  });

  it('replace clears again after the pass that cleared was undone', () => {
    const { state, pattern } = recording('replace');
    state().recordHit('hh_closed', PPQ / 2, 'normal');
    state().undoLastPass();
    expect(hitsOf(pattern, 'hh_closed')).toHaveLength(4);
    state().recordHit('hh_closed', PPQ / 2, 'normal');
    expect(hitsOf(pattern, 'hh_closed')).toEqual([PPQ / 2]);
  });

  it('records nothing once the take is over', () => {
    const { state } = recording();
    state().endTake();
    expect(state().recordHit('snare', PPQ, 'normal')).toBe(false);
  });

  it('remembers how early or late the last hits were, before quantization', () => {
    const { state } = recording();
    state().setDisplayTempo(120); // a quarter note lasts 500 ms
    state().recordHit('snare', PPQ + PPQ / 50, 'normal'); // 10 ms late
    state().recordHit('snare', 2 * PPQ - PPQ / 25, 'normal'); // 20 ms early
    expect(state().take?.offsets).toEqual([10, -20]);
    state().recordHit('snare', -PPQ, 'normal'); // count-in: not recorded
    expect(state().take?.offsets).toHaveLength(2);
    for (let i = 0; i < 10; i++) state().recordHit('kick', 2 * PPQ, 'normal');
    expect(state().take?.offsets).toHaveLength(TAKE_OFFSETS);
  });
});

describe('setHitVelocity', () => {
  it('sets a raw velocity, one undo step per drag', () => {
    const { state, pattern } = setup();
    state().clickCell('snare', 4);
    const tick = PPQ;
    for (const v of [90, 80, 70]) state().setHitVelocity('snare', tick, v, 'drag-1');
    expect(pattern().hits.find((h) => h.element === 'snare')?.velocity).toBe(70);
    state().setHitVelocity('snare', tick, 50, 'drag-2');
    state().undo();
    expect(pattern().hits.find((h) => h.element === 'snare')?.velocity).toBe(70);
    state().undo();
    expect(pattern().hits.find((h) => h.element === 'snare')?.velocity).toBe('normal');
  });

  it('changes nothing for a cell without a hit', () => {
    const { state } = setup();
    const before = state().history;
    state().setHitVelocity('snare', 0, 64, 'drag');
    expect(state().history).toBe(before);
  });
});

describe('bars', () => {
  const BAR = 4 * PPQ;

  /** A 4-bar pattern with the kick on beat 1 of bar 1 and the snare on beat 2 of bar 2. */
  function fourBars() {
    const s = setup();
    s.state().setBars(4);
    s.state().clickCell('kick', 0);
    s.state().clickCell('snare', 16 + 4);
    return s;
  }

  it('selects bars, in any order, inside the pattern', () => {
    const { state } = fourBars();
    state().selectBars(2);
    expect(barSelection(state())).toEqual({ from: 2, to: 2 });
    state().extendSelection(0);
    expect(barSelection(state())).toEqual({ from: 0, to: 2 });
    state().selectAllBars();
    expect(barSelection(state())).toEqual({ from: 0, to: 3 });
    state().setBars(2);
    expect(barSelection(state())).toEqual({ from: 0, to: 1 });
  });

  it('forgets the selection of another pattern', () => {
    const { state } = fourBars();
    state().selectBars(1);
    state().addPattern('Other');
    expect(barSelection(state())).toBeNull();
  });

  it('copies and pastes bars (undoable)', () => {
    const { state, pattern } = fourBars();
    state().selectBars(0, 1);
    state().copyBars();
    state().selectBars(2);
    state().pasteBars();
    expect(pattern().hits.map((h) => [h.element, h.tick])).toEqual([
      ['kick', 0],
      ['snare', BAR + PPQ],
      ['kick', 2 * BAR],
      ['snare', 3 * BAR + PPQ],
    ]);
    expect(barSelection(state())).toEqual({ from: 2, to: 3 });
    state().undo();
    expect(pattern().hits).toHaveLength(2);
  });

  it('pastes into another pattern', () => {
    const { state, pattern } = fourBars();
    state().selectBars(1);
    state().copyBars();
    state().addPattern('Fill');
    state().pasteBars();
    expect(pattern().hits).toEqual([{ element: 'snare', tick: PPQ, velocity: 'normal' }]);
  });

  it('cuts and clears bars', () => {
    const { state, pattern } = fourBars();
    state().selectBars(1);
    state().cutBars();
    expect(pattern().hits.map((h) => h.element)).toEqual(['kick']);
    state().selectBars(0);
    state().clearBars();
    expect(pattern().hits).toEqual([]);
    state().selectBars(3);
    state().pasteBars();
    expect(pattern().hits).toEqual([{ element: 'snare', tick: 3 * BAR + PPQ, velocity: 'normal' }]);
  });

  it('loops the selected bars in pattern playback', () => {
    const { state } = fourBars();
    state().selectBars(1, 2);
    expect(playbackSnapshot(state()).sequence[0]!.pattern.bars).toBe(4);
    state().setLoopSelection(true);
    const [item] = playbackSnapshot(state()).sequence;
    expect(item!.pattern.bars).toBe(2);
    expect(item!.offset).toBe(BAR);
    expect(item!.pattern.hits).toEqual([{ element: 'snare', tick: PPQ, velocity: 'normal' }]);
  });
});

describe('starter grooves', () => {
  it('adds a groove pattern with a free name, and selects it', () => {
    const { state, pattern } = setup();
    state().addGroovePattern('funk', 'Funk');
    state().addGroovePattern('funk', 'Funk');
    expect(pattern().name).toBe('Funk 2');
    expect(pattern().hits.length).toBeGreaterThan(0);
    state().undo();
    expect(state().history.present.patterns.map((p) => p.name)).toContain('Funk');
  });
});

describe('keyboard mapping', () => {
  it('assigns keys (undoable) and resets them', () => {
    const { state } = setup();
    const keyOf = (id: string) => state().history.present.kit.find((e) => e.id === id)?.key;
    state().setElementKey('kick', 'KeyB');
    expect(keyOf('kick')).toBe('KeyB');
    state().undo();
    expect(keyOf('kick')).toBe('KeyJ');
    state().setElementKey('kick', 'KeyB');
    state().resetElementKeys();
    expect(keyOf('kick')).toBe('KeyJ');
  });
});

describe('document', () => {
  it('starts as a new, unchanged project', () => {
    const { state } = setup();
    expect(state().filePath).toBeNull();
    expect(isDirty(state())).toBe(false);
  });

  it('has unsaved changes after an edit, and none once it is undone', () => {
    const { state } = setup();
    state().clickCell('kick', 0);
    expect(isDirty(state())).toBe(true);
    state().undo();
    expect(isDirty(state())).toBe(false);
  });

  it('records a save', () => {
    const { state } = setup();
    state().clickCell('kick', 0);
    state().markSaved('C:/songs/demo.tchak', state().history.present);
    expect(state().filePath).toBe('C:/songs/demo.tchak');
    expect(isDirty(state())).toBe(false);
    // Undoing past the save point is a change again.
    state().undo();
    expect(isDirty(state())).toBe(true);
  });

  it('keeps edits made while the file was being written unsaved', () => {
    const { state } = setup();
    const written = state().history.present;
    state().clickCell('kick', 0);
    state().markSaved('demo.tchak', written);
    expect(isDirty(state())).toBe(true);
  });

  it('loads another project with a fresh history and listening state', () => {
    const { state } = setup();
    state().clickCell('kick', 0);
    state().toggleSolo('snare');
    state().toggleMute('kick');
    const other = createProject({ name: 'Other' });
    state().loadProject(other, 'other.tchak');
    expect(state().history.present).toBe(other);
    expect(state().history.past).toHaveLength(0);
    expect(state().currentPatternId).toBe(other.patterns[0]!.id);
    expect(state().filePath).toBe('other.tchak');
    expect(state().solo).toEqual([]);
    expect(state().muted).toEqual([]);
    expect(isDirty(state())).toBe(false);
  });

  it('marks a project made from a MIDI file as unsaved', () => {
    const { state } = setup();
    state().loadProject(createProject({ name: 'Imported' }), null, false);
    expect(isDirty(state())).toBe(true);
  });
});

describe('addImport', () => {
  it('adds the imported patterns and song in one undo step, and selects the first one', () => {
    const { state } = setup();
    const before = state().history.present;
    const imported = createPattern({ name: 'Part A' });
    state().addImport({
      kit: [...before.kit, { id: 'note_56', midiNote: 56, visible: true }],
      patterns: [imported],
      song: [{ patternId: imported.id, repeat: 4 }],
      addedNotes: [56],
    });
    const project = state().history.present;
    expect(project.patterns.at(-1)!.name).toBe('Part A');
    expect(project.song.at(-1)).toEqual({ patternId: imported.id, repeat: 4 });
    expect(project.kit.at(-1)!.id).toBe('note_56');
    expect(state().currentPatternId).toBe(imported.id);
    state().undo();
    expect(state().history.present).toBe(before);
  });
});
