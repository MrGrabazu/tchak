import { useMemo, useState } from 'react';
import { useI18n } from '../i18n/context';
import { importMidiPart, projectFromImport } from '../import/midi';
import { createDefaultKit } from '../model';
import { useApp } from '../store/context';
import { ChoiceList } from './controls';
import type { OpenedMidi } from './useDocument';
import { Window } from './Window';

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
    <Window
      id="import"
      className="small-window"
      title={t('import.title', { name: opened.name })}
      intro={t('import.summary', { notes: part.notes.length, bars, tempo })}
      onClose={onClose}
      onSubmit={() => void run()}
      footer={
        <>
          <div className="spacer" />
          <button type="button" className="text-button" onClick={onClose}>
            {t('export.cancel')}
          </button>
          <button type="submit" className="primary-button" disabled={busy} autoFocus>
            {t('import.confirm')}
          </button>
        </>
      }
    >
      {!part.drumChannel && <p className="hint">{t('import.noDrumChannel')}</p>}
      {part.tempoChanges > 0 && <p className="hint">{t('import.tempoChanges', { tempo })}</p>}
      {imported.addedNotes.length > 0 && (
        <p className="hint">{t('import.addedNotes', { notes: imported.addedNotes.join(', ') })}</p>
      )}

      <div className="win-section">
        <h3 className="column-title">{t('import.blockSize')}</h3>
        <div className="segmented" role="radiogroup" aria-label={t('import.blockSize')}>
          {BLOCK_SIZES.map((size) => (
            <button
              key={size}
              type="button"
              role="radio"
              aria-checked={blockSize === size}
              className={blockSize === size ? 'on' : ''}
              onClick={() => setBlockSize(size)}
            >
              {size === 'all'
                ? t('import.blockAll')
                : size === 1
                  ? t('import.blockOne')
                  : t('import.blockBars', { count: size })}
            </button>
          ))}
        </div>
        <p className="hint">
          {t('import.result', {
            patterns: imported.patterns.length,
            sections: imported.song.length,
          })}
        </p>
      </div>

      <div className="win-section">
        <h3 className="column-title">{t('import.target')}</h3>
        <ChoiceList
          label={t('import.target')}
          value={target}
          onChange={setTarget}
          options={[
            { value: 'new', label: t('import.newProject') },
            {
              value: 'add',
              label: t('import.addToProject'),
              hint: target === 'add' ? t('import.addHint') : undefined,
            },
          ]}
        />
      </div>
    </Window>
  );
}
