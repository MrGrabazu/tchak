import { useMemo, useState } from 'react';
import { useI18n } from '../i18n/context';
import { importMidiPart, projectFromImport } from '../import/midi';
import { createDefaultKit } from '../model';
import { useApp } from '../store/context';
import type { OpenedMidi } from './useDocument';

/** Bars per pattern offered when importing ('all' = one pattern per time signature). */
const BLOCK_SIZES = [1, 2, 4, 8, 'all'] as const;
type BlockSize = (typeof BLOCK_SIZES)[number];

/** "A", "B"… "Z", then "27", "28"… */
function patternLetter(index: number): string {
  return index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
}

/**
 * MIDI import: shows what the file holds and how it will be cut into patterns, then makes a
 * new project or adds the part to the current one.
 */
export function ImportDialog({
  opened,
  onReplace,
  onClose,
}: {
  opened: OpenedMidi;
  /** Replaces the project (asks about unsaved changes first); false when cancelled. */
  onReplace: (project: ReturnType<typeof projectFromImport>) => Promise<boolean>;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const project = useApp((s) => s.history.present);
  const addImport = useApp((s) => s.addImport);
  const [target, setTarget] = useState<'new' | 'add'>('new');
  const [blockSize, setBlockSize] = useState<BlockSize>(4);
  const [busy, setBusy] = useState(false);
  const { part } = opened;

  const imported = useMemo(
    () =>
      importMidiPart(part, target === 'new' ? createDefaultKit() : project.kit, {
        barsPerPattern: blockSize,
        patternName: (i) => t('import.patternName', { letter: patternLetter(i) }),
      }),
    [part, target, project.kit, blockSize, t],
  );
  const byId = new Map(imported.patterns.map((p) => [p.id, p]));
  const bars = imported.song.reduce(
    (sum, s) => sum + (byId.get(s.patternId)?.bars ?? 0) * s.repeat,
    0,
  );
  const tempo = Math.round(part.tempo);

  const run = async () => {
    if (target === 'add') {
      addImport(imported);
      onClose();
      return;
    }
    setBusy(true);
    try {
      const replaced = await onReplace(projectFromImport(imported, { name: opened.name, tempo }));
      if (replaced) onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="dialog-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
        // Keys stay in the dialog: Space must not start playback behind it.
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') onClose();
        }}
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <h2 id="import-title">{t('import.title', { name: opened.name })}</h2>

        <p>{t('import.summary', { notes: part.notes.length, bars, tempo })}</p>
        {!part.drumChannel && <p className="hint">{t('import.noDrumChannel')}</p>}
        {part.tempoChanges > 0 && <p className="hint">{t('import.tempoChanges', { tempo })}</p>}
        {imported.addedNotes.length > 0 && (
          <p className="hint">
            {t('import.addedNotes', { notes: imported.addedNotes.join(', ') })}
          </p>
        )}

        <label className="field">
          {t('import.blockSize')}
          <select
            value={String(blockSize)}
            onChange={(e) =>
              setBlockSize(e.target.value === 'all' ? 'all' : (Number(e.target.value) as BlockSize))
            }
          >
            {BLOCK_SIZES.map((size) => (
              <option key={size} value={String(size)}>
                {size === 'all'
                  ? t('import.blockAll')
                  : size === 1
                    ? t('import.blockOne')
                    : t('import.blockBars', { count: size })}
              </option>
            ))}
          </select>
        </label>
        <p className="hint">
          {t('import.result', {
            patterns: imported.patterns.length,
            sections: imported.song.length,
          })}
        </p>

        <fieldset>
          <legend>{t('import.target')}</legend>
          <label className="choice">
            <input
              type="radio"
              name="target"
              checked={target === 'new'}
              onChange={() => setTarget('new')}
            />
            {t('import.newProject')}
          </label>
          <label className="choice">
            <input
              type="radio"
              name="target"
              checked={target === 'add'}
              onChange={() => setTarget('add')}
            />
            {t('import.addToProject')}
          </label>
          {target === 'add' && <p className="hint">{t('import.addHint')}</p>}
        </fieldset>

        <div className="dialog-buttons">
          <button type="button" className="text-button" onClick={onClose}>
            {t('export.cancel')}
          </button>
          <button type="submit" className="primary-button" disabled={busy} autoFocus>
            {t('import.confirm')}
          </button>
        </div>
      </form>
    </div>
  );
}
