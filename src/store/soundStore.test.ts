import { describe, expect, it } from 'vitest';
import { createSoundStore } from './soundStore';

function memory(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
  };
}

describe('soundStore', () => {
  it('starts with the built-in sounds', () => {
    expect(createSoundStore(null).getState()).toMatchObject({
      choice: { kind: 'builtIn' },
      welcomed: false,
    });
  });

  it('saves the chosen kit and the welcome', () => {
    const storage = memory();
    const store = createSoundStore(storage);
    store.getState().setChoice({ kind: 'kit', id: 'virtuosity-drums', program: 'a.sfz' });
    store.getState().setWelcomed();
    expect(createSoundStore(storage).getState()).toMatchObject({
      choice: { kind: 'kit', id: 'virtuosity-drums', program: 'a.sfz' },
      welcomed: true,
    });
  });

  it('ignores damaged settings', () => {
    const odd = memory({ 'tchak.sounds': JSON.stringify({ choice: { kind: 'kit', id: 3 } }) });
    expect(createSoundStore(odd).getState().choice).toEqual({ kind: 'builtIn' });
    expect(createSoundStore(memory({ 'tchak.sounds': '{' })).getState().welcomed).toBe(false);
  });

  it('tracks downloads by kit', () => {
    const store = createSoundStore(null);
    store.getState().setDownload('a', { state: 'downloading', received: 5, total: 10 });
    store.getState().setDownload('b', { state: 'done' });
    store.getState().setDownload('a', null);
    expect(store.getState().downloads).toEqual({ b: { state: 'done' } });
  });
});
