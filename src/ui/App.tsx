import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Engine } from '../engine/types';
import { useI18n } from '../i18n/context';
import { currentPattern, playbackSnapshot } from '../store/appStore';
import { useApp, useAppStore } from '../store/context';
import { Grid } from './Grid';
import { Transport } from './Transport';
import { useShortcuts } from './useShortcuts';

export function App({ engine }: { engine: Engine }) {
  const { t } = useI18n();
  const store = useAppStore();
  const pattern = useApp(currentPattern);
  const undo = useApp((s) => s.undo);
  const redo = useApp((s) => s.redo);
  const clearPattern = useApp((s) => s.clearPattern);
  const [playing, setPlaying] = useState(false);

  // Every state change is sent to the engine, so edits are heard while playing.
  useEffect(() => {
    const sync = () => engine.load(playbackSnapshot(store.getState()));
    sync();
    return store.subscribe(sync);
  }, [engine, store]);

  useEffect(() => () => engine.stop(), [engine]);

  const togglePlay = useCallback(() => {
    if (engine.playing) {
      engine.stop();
      setPlaying(false);
    } else {
      setPlaying(true);
      engine.play().catch(() => setPlaying(false));
    }
  }, [engine]);

  const shortcuts = useMemo(() => ({ togglePlay, undo, redo }), [togglePlay, undo, redo]);
  useShortcuts(shortcuts);

  return (
    <div className="app">
      <Transport playing={playing} onTogglePlay={togglePlay} />
      <main className="editor">
        <div className="editor-header">
          <h1>{pattern.name}</h1>
          <button className="text-button" onClick={clearPattern}>
            {t('transport.clear')}
          </button>
        </div>
        <Grid engine={engine} />
        <footer className="editor-footer">
          <div className="legend">
            <span>
              <i className="dot accent" />
              {t('velocity.accent')}
            </span>
            <span>
              <i className="dot normal" />
              {t('velocity.normal')}
            </span>
            <span>
              <i className="dot ghost" />
              {t('velocity.ghost')}
            </span>
          </div>
          <p className="hint">{t('editor.mouseHint')}</p>
          <p className="hint">{t('editor.keyHint')}</p>
        </footer>
      </main>
    </div>
  );
}
