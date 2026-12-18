import { useState } from 'react';
import { canExport, exportMidi, type MidiScope } from '../export/midi';
import { exportMusicXml } from '../export/musicxml';
import { useI18n } from '../i18n/context';
import { saveFile, showError } from '../platform/files';
import { safeFileName } from '../platform/paths';
import { currentPattern } from '../store/appStore';
import { useApp } from '../store/context';
import { elementName } from './labels';
import { documentName } from './useDocument';

export const MIDI_EXTENSION = 'mid';
export const MUSICXML_EXTENSION = 'musicxml';

/**
 * Export: MIDI (swing and humanize optional) or MusicXML (drum score), for the whole song or
 * the current pattern.
 */
export function ExportDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const project = useApp((s) => s.history.present);
  const pattern = useApp(currentPattern);
  const name = useApp(documentName);
  const songExportable = canExport(project, { kind: 'song' });
  const [content, setContent] = useState<'song' | 'pattern'>(songExportable ? 'song' : 'pattern');
  const [format, setFormat] = useState<'midi' | 'musicxml'>('midi');
  const [withSwing, setWithSwing] = useState(true);
  const [humanize, setHumanize] = useState(false);
  const [timingMs, setTimingMs] = useState(5);
  const [velocityRange, setVelocityRange] = useState(8);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    const scope: MidiScope =
      content === 'song' ? { kind: 'song' } : { kind: 'pattern', patternId: pattern.id };
    const fileName = content === 'song' ? name : `${name} - ${pattern.name}`;
    const bytes =
      format === 'midi'
        ? exportMidi(
            { ...project, name },
            {
              scope,
              swing: withSwing && project.swing > 0,
              drumTrackName: t('export.drumTrack'),
              humanize: humanize ? { timingMs, velocity: velocityRange } : undefined,
            },
          )
        : new TextEncoder().encode(
            exportMusicXml(project, {
              scope,
              title: fileName,
              partName: t('export.drumTrack'),
              elementName: (e) => elementName(e, t),
            }),
          );
    const type =
      format === 'midi'
        ? { name: t('export.midiType'), extensions: [MIDI_EXTENSION] }
        : { name: t('export.musicXmlType'), extensions: [MUSICXML_EXTENSION] };
    setBusy(true);
    try {
      const saved = await saveFile(bytes, {
        type,
        suggestedName: safeFileName(fileName, t('defaults.projectName')),
      });
      if (saved) onClose();
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      await showError(t('file.saveErrorTitle'), t('file.systemError', { error }));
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
        aria-labelledby="export-title"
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
        <h2 id="export-title">{t('export.title')}</h2>

        <fieldset>
          <legend>{t('export.format')}</legend>
          <label className="choice">
            <input
              type="radio"
              name="format"
              checked={format === 'midi'}
              onChange={() => setFormat('midi')}
            />
            {t('export.formatMidi')}
          </label>
          <label className="choice">
            <input
              type="radio"
              name="format"
              checked={format === 'musicxml'}
              onChange={() => setFormat('musicxml')}
            />
            {t('export.formatMusicXml')}
          </label>
        </fieldset>

        <fieldset>
          <legend>{t('export.content')}</legend>
          <label className="choice">
            <input
              type="radio"
              name="content"
              checked={content === 'song'}
              disabled={!songExportable}
              onChange={() => setContent('song')}
            />
            {t('export.song')}
          </label>
          {!songExportable && <p className="hint">{t('export.songEmpty')}</p>}
          <label className="choice">
            <input
              type="radio"
              name="content"
              checked={content === 'pattern'}
              onChange={() => setContent('pattern')}
            />
            {t('export.pattern', { name: pattern.name })}
          </label>
        </fieldset>

        {format === 'midi' && project.swing > 0 && (
          <div className="dialog-option">
            <label className="choice">
              <input
                type="checkbox"
                checked={withSwing}
                onChange={(e) => setWithSwing(e.target.checked)}
              />
              {t('export.swing', { amount: project.swing })}
            </label>
            <p className="hint">{t('export.swingHint')}</p>
          </div>
        )}

        <div className="dialog-option" hidden={format !== 'midi'}>
          <label className="choice">
            <input
              type="checkbox"
              checked={humanize}
              onChange={(e) => setHumanize(e.target.checked)}
            />
            {t('export.humanize')}
          </label>
          <p className="hint">{t('export.humanizeHint')}</p>
          {humanize && (
            <div className="humanize-fields">
              <label className="field">
                {t('export.humanizeTiming')}
                <input
                  type="range"
                  min={0}
                  max={30}
                  value={timingMs}
                  onChange={(e) => setTimingMs(Number(e.target.value))}
                />
                <span className="value">{timingMs}</span>
              </label>
              <label className="field">
                {t('export.humanizeVelocity')}
                <input
                  type="range"
                  min={0}
                  max={30}
                  value={velocityRange}
                  onChange={(e) => setVelocityRange(Number(e.target.value))}
                />
                <span className="value">{velocityRange}</span>
              </label>
            </div>
          )}
        </div>

        <p className="hint">{format === 'midi' ? t('export.notes') : t('export.musicXmlNotes')}</p>

        <div className="dialog-buttons">
          <button type="button" className="text-button" onClick={onClose}>
            {t('export.cancel')}
          </button>
          <button type="submit" className="primary-button" disabled={busy} autoFocus>
            {t('export.confirm')}
          </button>
        </div>
      </form>
    </div>
  );
}
