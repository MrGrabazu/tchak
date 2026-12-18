import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { Engine } from '../engine/types';
import { SmfError } from '../export/smf';
import { useI18n } from '../i18n/context';
import { readMidiPart, type MidiPart } from '../import/midi';
import {
  FILE_EXTENSION,
  TchakFileError,
  createProject,
  parseProject,
  serializeProject,
  type Project,
} from '../model';
import {
  askUnsavedChanges,
  guardWindowClose,
  onOpenFileRequest,
  openBinaryFile,
  openTextFile,
  readTextFile,
  saveFile,
  setWindowTitle,
  showError,
  startupFile,
  type FileType,
  type OpenedFile,
} from '../platform/files';
import { baseName, safeFileName } from '../platform/paths';
import { isDirty, type AppState } from '../store/appStore';
import { useApp, useAppStore } from '../store/context';

/** Name shown for the project: its file name, or the project name while it is not saved. */
export function documentName(state: Pick<AppState, 'filePath' | 'history'>): string {
  return state.filePath ? baseName(state.filePath) : state.history.present.name;
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

const MIDI_EXTENSIONS = ['mid', 'midi'];

/** A MIDI file read for import, before the import options are chosen. */
export interface OpenedMidi {
  part: MidiPart;
  /** File name without extension: the new project's name. */
  name: string;
}

/**
 * New / open / save, the window title, and the unsaved-changes question (also when the
 * window is closed).
 */
export function useDocument(engine: Engine) {
  const { t } = useI18n();
  const store = useAppStore();
  const name = useApp(documentName);
  const dirty = useApp(isDirty);
  /** One file dialog at a time (a shortcut pressed twice must not open two). */
  const busy = useRef(false);

  const projectType: FileType = useMemo(
    () => ({ name: t('file.projectType'), extensions: [FILE_EXTENSION] }),
    [t],
  );

  useEffect(() => {
    setWindowTitle(`${dirty ? '• ' : ''}${name} — Tchak`);
  }, [name, dirty]);

  /** Writes the project. Returns false if it was not saved (cancelled or failed). */
  const save = useCallback(
    async (saveAs: boolean): Promise<boolean> => {
      const state = store.getState();
      const project = state.history.present;
      try {
        const result = await saveFile(new TextEncoder().encode(serializeProject(project)), {
          type: projectType,
          path: saveAs ? null : state.filePath,
          suggestedName: safeFileName(documentName(state), t('defaults.projectName')),
        });
        if (!result) return false;
        store.getState().markSaved(result.path ?? state.filePath, project);
        return true;
      } catch (e) {
        await showError(t('file.saveErrorTitle'), t('file.systemError', { error: errorText(e) }));
        return false;
      }
    },
    [store, projectType, t],
  );

  /** True when the current project may be replaced or closed (saved, or changes discarded). */
  const confirmDiscard = useCallback(async (): Promise<boolean> => {
    const state = store.getState();
    if (!isDirty(state)) return true;
    const name = documentName(state);
    const answer = await askUnsavedChanges({
      title: t('file.unsavedTitle'),
      message: t('file.unsavedMessage', { name }),
      save: t('file.saveButton'),
      discard: t('file.discardButton'),
      cancel: t('file.cancelButton'),
      discardQuestion: t('file.discardQuestion', { name }),
    });
    if (answer === 'save') return save(false);
    return answer === 'discard';
  }, [store, save, t]);

  /** Runs a file action unless another one is in progress. */
  const exclusive = useCallback(
    (action: () => Promise<unknown>) => async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        await action();
      } finally {
        busy.current = false;
      }
    },
    [],
  );

  const newProject = useMemo(
    () =>
      exclusive(async () => {
        if (!(await confirmDiscard())) return;
        engine.stop();
        const project = createProject({
          name: t('defaults.projectName'),
          firstPatternName: t('defaults.firstPattern'),
        });
        store.getState().loadProject(project, null);
      }),
    [exclusive, confirmDiscard, engine, store, t],
  );

  /** Replaces the project with a file, after the unsaved-changes question. */
  const loadFile = useCallback(
    async (getFile: () => Promise<OpenedFile | null>) => {
      if (!(await confirmDiscard())) return;
      try {
        const file = await getFile();
        if (!file) return;
        const project = parseProject(file.text);
        engine.stop();
        store.getState().loadProject(project, file.path);
      } catch (e) {
        const text =
          e instanceof TchakFileError
            ? t(`fileError.${e.code}`)
            : t('file.systemError', { error: errorText(e) });
        await showError(t('file.openErrorTitle'), text);
      }
    },
    [confirmDiscard, engine, store, t],
  );

  const openProject = useMemo(
    () => exclusive(() => loadFile(() => openTextFile(projectType))),
    [exclusive, loadFile, projectType],
  );

  // A project double-clicked in Explorer: at launch, or while the app is running.
  const openPath = useCallback(
    (path: string) => void exclusive(() => loadFile(() => readTextFile(path)))(),
    [exclusive, loadFile],
  );
  const startupChecked = useRef(false);
  useEffect(() => {
    if (startupChecked.current) return;
    startupChecked.current = true;
    void startupFile().then((path) => path && openPath(path));
  }, [openPath]);
  useEffect(() => onOpenFileRequest(openPath), [openPath]);

  /** Asks for a MIDI file and reads it. Null when cancelled, unreadable or without notes. */
  const readMidiFile = useCallback(async (): Promise<OpenedMidi | null> => {
    if (busy.current) return null;
    busy.current = true;
    try {
      const file = await openBinaryFile({
        name: t('export.midiType'),
        extensions: MIDI_EXTENSIONS,
      });
      if (!file) return null;
      const part = readMidiPart(file.bytes);
      if (part.notes.length === 0) {
        await showError(t('import.errorTitle'), t('import.empty'));
        return null;
      }
      return { part, name: baseName(file.name) };
    } catch (e) {
      const text =
        e instanceof SmfError
          ? t('import.invalid')
          : t('file.systemError', { error: errorText(e) });
      await showError(t('import.errorTitle'), text);
      return null;
    } finally {
      busy.current = false;
    }
  }, [t]);

  /**
   * Replaces the project with one made from a MIDI file, after the unsaved-changes question.
   * Returns false when the user cancelled.
   */
  const replaceWithImport = useCallback(
    async (project: Project): Promise<boolean> => {
      if (!(await confirmDiscard())) return false;
      engine.stop();
      store.getState().loadProject(project, null, false);
      return true;
    },
    [confirmDiscard, engine, store],
  );

  const saveProject = useMemo(() => exclusive(() => save(false)), [exclusive, save]);
  const saveProjectAs = useMemo(() => exclusive(() => save(true)), [exclusive, save]);

  // Closing the window asks about unsaved changes too.
  useEffect(
    () => guardWindowClose(() => isDirty(store.getState()), confirmDiscard),
    [store, confirmDiscard],
  );

  return {
    name,
    dirty,
    newProject,
    openProject,
    saveProject,
    saveProjectAs,
    readMidiFile,
    replaceWithImport,
  };
}
