import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Engine } from '../engine/types';
import { useI18n } from '../i18n/context';
import { currentPattern, playbackSnapshot } from '../store/appStore';
import { useApp, useAppStore } from '../store/context';
import { ExportDialog } from './ExportDialog';
import { FileMenu } from './FileMenu';
import { Grid } from './Grid';
import { PatternList } from './PatternList';
import { SongTimeline } from './SongTimeline';
import { Transport } from './Transport';
import { useDocument } from './useDocument';
import { useShortcuts } from './useShortcuts';

export function App({ engine }: { engine: Engine }) {
  const { t } = useI18n();
  const store = useAppStore();
  const pattern = useApp(currentPattern);
  const playMode = useApp((s) => s.playMode);
  const undo = useApp((s) => s.undo);
  const redo = useApp((s) => s.redo);
  const clearPattern = useApp((s) => s.clearPattern);
  const [playing, setPlaying] = useState(false);
  const [exporting, setExporting] = useState(false);
  const { name, dirty, newProject, openProject, saveProject, saveProjectAs } = useDocument(engine);

  // Every state change is sent to the engine, so edits are heard while playing.
  useEffect(() => {
    const sync = () => engine.load(playbackSnapshot(store.getState()));
    sync();
    return store.subscribe(sync);
  }, [engine, store]);

  useEffect(() => engine.onPlayingChange(setPlaying), [engine]);
  useEffect(() => () => engine.stop(), [engine]);

  // Switching between pattern and song restarts playback from the top.
  const previousMode = useRef(playMode);
  useEffect(() => {
    if (previousMode.current === playMode) return;
    previousMode.current = playMode;
    if (engine.playing) {
      engine.stop();
      void engine.play();
    }
  }, [engine, playMode]);

  const togglePlay = useCallback(() => {
    if (engine.playing) engine.stop();
    else void engine.play();
  }, [engine]);

  const fileActions = useMemo(
    () => ({
      newProject: () => void newProject(),
      openProject: () => void openProject(),
      saveProject: () => void saveProject(),
      saveProjectAs: () => void saveProjectAs(),
      exportMidi: () => setExporting(true),
    }),
    [newProject, openProject, saveProject, saveProjectAs],
  );

  const shortcuts = useMemo(
    () => ({ ...fileActions, togglePlay, undo, redo }),
    [fileActions, togglePlay, undo, redo],
  );
  useShortcuts(shortcuts);

  return (
    <div className="app">
      <Transport
        playing={playing}
        onTogglePlay={togglePlay}
        fileMenu={<FileMenu actions={fileActions} name={name} dirty={dirty} />}
      />
      <div className="workspace">
        <PatternList />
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
      <SongTimeline engine={engine} />
      {exporting && <ExportDialog onClose={() => setExporting(false)} />}
    </div>
  );
}
