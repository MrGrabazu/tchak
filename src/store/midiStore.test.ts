import { describe, expect, it } from 'vitest';
import { createMidiStore, type SettingsStorage } from './midiStore';

function memoryStorage(initial: Record<string, string> = {}): SettingsStorage & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

describe('midiStore', () => {
  it('saves the device and the learned notes, and reads them back', () => {
    const storage = memoryStorage();
    const store = createMidiStore(storage);
    store.getState().setDevice('TD-17');
    store.getState().setLearning('snare');
    store.getState().setNote(40, 'snare');
    store.getState().setNote(36, null);
    expect(store.getState().learning).toBeNull();

    const again = createMidiStore(storage).getState();
    expect(again.device).toBe('TD-17');
    expect(again.overrides).toEqual({ 40: 'snare', 36: null });
  });

  it('forgets a learned note, or all of them', () => {
    const store = createMidiStore(memoryStorage());
    store.getState().setNote(40, 'snare');
    store.getState().setNote(41, 'kick');
    store.getState().resetNote(40);
    expect(store.getState().overrides).toEqual({ 41: 'kick' });
    store.getState().resetAll();
    expect(store.getState().overrides).toEqual({});
  });

  it('ignores damaged saved settings', () => {
    const broken = createMidiStore(memoryStorage({ 'tchak.midiInput': '{oops' })).getState();
    expect(broken).toMatchObject({ device: null, overrides: {} });
    const odd = createMidiStore(
      memoryStorage({
        'tchak.midiInput': JSON.stringify({
          device: 3,
          overrides: { 40: 'snare', 300: 'kick', x: 1 },
        }),
      }),
    ).getState();
    expect(odd).toMatchObject({ device: null, overrides: { 40: 'snare' } });
  });

  it('works without storage', () => {
    const store = createMidiStore(null);
    store.getState().setDevice('Kit');
    expect(store.getState().device).toBe('Kit');
  });
});
