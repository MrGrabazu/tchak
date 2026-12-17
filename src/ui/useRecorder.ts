import { useCallback, useEffect, useState } from 'react';
import type { CountIn, Engine } from '../engine/types';
import { useApp, useAppStore } from '../store/context';

/** Live recording: start (with count-in), stop, and what to show meanwhile. */
export function useRecorder(engine: Engine) {
  const store = useAppStore();
  const recording = useApp((s) => s.take !== null);
  const [countIn, setCountIn] = useState<CountIn | null>(null);

  useEffect(() => engine.onCountIn(setCountIn), [engine]);

  // Playback stopping (Space, Stop, end of song) ends the take.
  useEffect(
    () =>
      engine.onPlayingChange((playing) => {
        if (!playing && store.getState().take) store.getState().endTake();
      }),
    [engine, store],
  );

  const startRecording = useCallback(async () => {
    const s = store.getState();
    if (s.take) return;
    engine.stop();
    s.startTake();
    await engine.play({ countInBars: s.recordSettings.countIn ? 1 : 0 });
    // Playback could not start (no audio): no take without playback.
    if (!engine.playing) store.getState().endTake();
  }, [engine, store]);

  const stopRecording = useCallback(() => engine.stop(), [engine]);

  const toggleRecord = useCallback(() => {
    if (store.getState().take) stopRecording();
    else void startRecording();
  }, [store, startRecording, stopRecording]);

  return { recording, countIn, startRecording, stopRecording, toggleRecord };
}
