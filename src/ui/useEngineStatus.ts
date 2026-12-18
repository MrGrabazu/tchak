import { useEffect, useState } from 'react';
import { RustEngine, type EngineStatus } from '../engine/rustEngine';
import type { Engine } from '../engine/types';

/** Measured state of the native engine, refreshed every `intervalMs`; null for Web Audio. */
export function useEngineStatus(engine: Engine, intervalMs = 1000): EngineStatus | null {
  const [status, setStatus] = useState<EngineStatus | null>(null);
  useEffect(() => {
    if (!(engine instanceof RustEngine)) return;
    let alive = true;
    const refresh = () =>
      void engine
        .status()
        .then((s) => alive && setStatus(s))
        .catch(() => {});
    refresh();
    const timer = setInterval(refresh, intervalMs);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [engine, intervalMs]);
  return status;
}

export const round1 = (x: number) => Math.round(x * 10) / 10;
