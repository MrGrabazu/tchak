import { describe, expect, it } from 'vitest';
import { HISTORY_LIMIT, commit, initHistory, redo, undo } from './history';

describe('history', () => {
  it('undoes and redoes', () => {
    let h = initHistory(1);
    h = commit(h, 2);
    h = commit(h, 3);
    h = undo(h);
    expect(h.present).toBe(2);
    h = undo(h);
    expect(h.present).toBe(1);
    h = redo(h);
    expect(h.present).toBe(2);
  });

  it('does nothing when there is nothing to undo or redo', () => {
    const h = initHistory(1);
    expect(undo(h)).toBe(h);
    expect(redo(h)).toBe(h);
  });

  it('drops the redo stack on a new change', () => {
    let h = commit(commit(initHistory(1), 2), 3);
    h = undo(h);
    h = commit(h, 4);
    expect(h.future).toEqual([]);
    expect(redo(h).present).toBe(4);
  });

  it('merges changes with the same key into one step', () => {
    let h = initHistory(90);
    for (const tempo of [91, 92, 93]) h = commit(h, tempo, 'tempo');
    expect(h.present).toBe(93);
    expect(undo(h).present).toBe(90);
  });

  it('does not merge after an undo', () => {
    let h = commit(initHistory(0), 1, 'swing');
    h = undo(h);
    h = commit(h, 2, 'swing');
    h = commit(h, 3, 'swing');
    expect(undo(h).present).toBe(0);
  });

  it('ignores a change to the same value', () => {
    const h = initHistory({ a: 1 });
    expect(commit(h, h.present)).toBe(h);
  });

  it('keeps at most HISTORY_LIMIT steps', () => {
    let h = initHistory(0);
    for (let i = 1; i <= HISTORY_LIMIT + 50; i++) h = commit(h, i);
    expect(h.past).toHaveLength(HISTORY_LIMIT);
  });
});
