import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Engine } from '../engine/types';
import { useI18n } from '../i18n/context';
import { playbackSnapshot } from '../store/appStore';
import { useApp, useAppStore } from '../store/context';
import { ExportDialog } from './ExportDialog';
import { FileMenu } from './FileMenu';
import { Grid } from './Grid';
import { ImportDialog } from './ImportDialog';
import { InputBar } from './InputBar';
import { KeyMappingDialog } from './KeyMappingDialog';
import { MidiDialog } from './MidiDialog';
import { PatternBar, type EditorView } from './PatternBar';
import { PatternList } from './PatternList';
import { SongTimeline } from './SongTimeline';
import { StatusBar } from './StatusBar';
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
  const playMode = useApp((s) => s.playMode);
  const undo = useApp((s) => s.undo);
  const redo = useApp((s) => s.redo);
  const [playing, setPlaying] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [mapping, setMapping] = useState(false);
  const [midiSettings, setMidiSettings] = useState(false);
  const [soundsOpen, setSoundsOpen] = useState(false);
  const openSounds = useCallback(() => setSoundsOpen(true), []);
  useSoundKits(engine, openSounds);
  /** Grid (editing) or drum score (reading, printing). */
  const [view, setView] = useState<EditorView>('grid');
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
    <div className={['app', recording ? 'recording' : '', countIn ? 'counting' : ''].join(' ')}>
      <Transport
        engine={engine}
        playing={playing}
        recording={recording}
        countIn={countIn}
        onTogglePlay={togglePlay}
        onToggleRecord={toggleRecord}
        fileMenu={<FileMenu actions={fileActions} name={name} dirty={dirty} />}
      />
      <div className="workspace">
        <PatternList />
        <main className="editor">
          <PatternBar view={view} onViewChange={setView} />
          <InputBar
            recording={recording}
            countIn={countIn}
            onOpenMapping={() => setMapping(true)}
            onOpenMidi={() => setMidiSettings(true)}
            onOpenSounds={openSounds}
          />
          <div className="grid-well">
            {view === 'grid' ? (
              <Grid engine={engine} layout={layout} />
            ) : (
              <Suspense fallback={<p className="hint">{t('score.loading')}</p>}>
                <ScoreView />
              </Suspense>
            )}
            {countIn && view === 'grid' && (
              <div className="count-in-overlay" aria-hidden="true">
                <b key={countIn.beat}>{countIn.beat}</b>
                <div className="count-in-pips">
                  {Array.from({ length: countIn.beats }, (_, i) => (
                    <s key={i} className={i < countIn.beat ? 'on' : ''} />
                  ))}
                </div>
                <span>{t('input.countInBar')}</span>
              </div>
            )}
          </div>
        </main>
      </div>
      <SongTimeline engine={engine} />
      <StatusBar engine={engine} view={view} recording={recording} />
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
