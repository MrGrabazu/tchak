import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Engine } from '../engine/types';
import { useI18n } from '../i18n/context';
import { currentPattern, playbackSnapshot } from '../store/appStore';
import { useApp, useAppStore } from '../store/context';
import { ExportDialog } from './ExportDialog';
import { FileMenu } from './FileMenu';
import { Grid } from './Grid';
import { ImportDialog } from './ImportDialog';
import { InputBar } from './InputBar';
import { KeyMappingDialog } from './KeyMappingDialog';
import { MidiDialog } from './MidiDialog';
import { PatternList } from './PatternList';
import { SelectionBar } from './SelectionBar';
import { SongTimeline } from './SongTimeline';
import { Transport } from './Transport';
import { useDocument, type OpenedMidi } from './useDocument';
import { useDrumKeys } from './useDrumKeys';
import { useKeyboardLayout } from './useKeyboardLayout';
import { useMidiDrums } from './useMidiDrums';
import { SoundsDialog } from './SoundsDialog';
import { useSoundKits } from './useSoundKits';
import { useRecorder } from './useRecorder';
import { useShortcuts } from './useShortcuts';

/** The score view brings VexFlow and its music font (~1 MB): loaded when first shown. */
const ScoreView = lazy(() => import('./ScoreView').then((m) => ({ default: m.ScoreView })));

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
  const [mapping, setMapping] = useState(false);
  const [midiSettings, setMidiSettings] = useState(false);
  const [soundsOpen, setSoundsOpen] = useState(false);
  const openSounds = useCallback(() => setSoundsOpen(true), []);
  useSoundKits(engine, openSounds);
  /** Grid (editing) or drum score (reading, printing). */
  const [view, setView] = useState<'grid' | 'score'>('grid');
  const [importing, setImporting] = useState<OpenedMidi | null>(null);
  const {
    name,
    dirty,
    newProject,
    openProject,
    saveProject,
    saveProjectAs,
    readMidiFile,
    replaceWithImport,
  } = useDocument(engine);
  const { recording, countIn, toggleRecord } = useRecorder(engine);
  const layout = useKeyboardLayout();
  useDrumKeys(engine);
  useMidiDrums(engine);

  // Every state change is sent to the engine, so edits are heard while playing.
  useEffect(() => {
    const sync = () => engine.load(playbackSnapshot(store.getState()));
    sync();
    return store.subscribe(sync);
  }, [engine, store]);

  useEffect(() => engine.onPlayingChange(setPlaying), [engine]);
  useEffect(() => () => engine.stop(), [engine]);

  // Switching between pattern and song restarts playback from the top
  // (not when recording starts: the recorder starts playback itself, with its count-in).
  const previousMode = useRef(playMode);
  useEffect(() => {
    if (previousMode.current === playMode) return;
    previousMode.current = playMode;
    if (engine.playing && !store.getState().take) {
      engine.stop();
      void engine.play();
    }
  }, [engine, store, playMode]);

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
      importMidi: () => void readMidiFile().then((opened) => opened && setImporting(opened)),
    }),
    [newProject, openProject, saveProject, saveProjectAs, readMidiFile],
  );

  const shortcuts = useMemo(() => {
    const s = store.getState();
    return {
      ...fileActions,
      togglePlay,
      toggleRecord,
      undo,
      redo,
      copyBars: s.copyBars,
      cutBars: s.cutBars,
      pasteBars: s.pasteBars,
      selectAllBars: s.selectAllBars,
      clearSelection: s.clearSelection,
      // In step input, Delete clears the cursor's cell instead (see useDrumKeys).
      deleteSelection: () => {
        if (!store.getState().stepMode) store.getState().clearBars();
      },
    };
  }, [store, fileActions, togglePlay, toggleRecord, undo, redo]);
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
            <SelectionBar />
            <div className="spacer" />
            <div className="segmented" role="radiogroup" aria-label={t('score.view')}>
              {(['grid', 'score'] as const).map((v) => (
                <button
                  key={v}
                  role="radio"
                  aria-checked={view === v}
                  className={view === v ? 'on' : ''}
                  onClick={() => setView(v)}
                >
                  {v === 'grid' ? t('score.grid') : t('score.score')}
                </button>
              ))}
            </div>
          </div>
          <InputBar
            recording={recording}
            countIn={countIn}
            onToggleRecord={toggleRecord}
            onOpenMapping={() => setMapping(true)}
            onOpenMidi={() => setMidiSettings(true)}
            onOpenSounds={openSounds}
          />
          {view === 'grid' ? (
            <Grid engine={engine} layout={layout} />
          ) : (
            <Suspense fallback={<p className="hint">{t('score.loading')}</p>}>
              <ScoreView />
            </Suspense>
          )}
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
      {importing && (
        <ImportDialog
          opened={importing}
          onReplace={replaceWithImport}
          onClose={() => setImporting(null)}
        />
      )}
      {mapping && <KeyMappingDialog layout={layout} onClose={() => setMapping(false)} />}
      {midiSettings && <MidiDialog engine={engine} onClose={() => setMidiSettings(false)} />}
      {soundsOpen && <SoundsDialog engine={engine} onClose={() => setSoundsOpen(false)} />}
    </div>
  );
}
