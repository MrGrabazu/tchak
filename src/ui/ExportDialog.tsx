import { useState, type CSSProperties } from 'react';
import { canExport, exportMidi, type MidiScope } from '../export/midi';
import { exportMusicXml } from '../export/musicxml';
import { useI18n } from '../i18n/context';
import { saveFile, showError } from '../platform/files';
import { safeFileName } from '../platform/paths';
import { currentPattern } from '../store/appStore';
import { useApp } from '../store/context';
import { ChoiceList, Switch } from './controls';
import { elementName } from './labels';
import { documentName } from './useDocument';
import { Window } from './Window';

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
    <Window
      id="export"
      className="small-window"
      title={t('export.title')}
      onClose={onClose}
      onSubmit={() => void run()}
      footer={
        <>
          <div className="spacer" />
          <button type="button" className="text-button" onClick={onClose}>
            {t('export.cancel')}
          </button>
          <button type="submit" className="primary-button" disabled={busy} autoFocus>
            {t('export.confirm')}
          </button>
        </>
      }
    >
      <div className="win-section">
        <h3 className="column-title">{t('export.format')}</h3>
        <ChoiceList
          label={t('export.format')}
          value={format}
          onChange={setFormat}
          options={[
            { value: 'midi', label: t('export.formatMidi') },
            { value: 'musicxml', label: t('export.formatMusicXml') },
          ]}
        />
      </div>

      <div className="win-section">
        <h3 className="column-title">{t('export.content')}</h3>
        <ChoiceList
          label={t('export.content')}
          value={content}
          onChange={setContent}
          options={[
            {
              value: 'song',
              label: t('export.song'),
              hint: songExportable ? undefined : t('export.songEmpty'),
              disabled: !songExportable,
            },
            { value: 'pattern', label: t('export.pattern', { name: pattern.name }) },
          ]}
        />
      </div>

      {format === 'midi' && project.swing > 0 && (
        <div className="win-section">
          <Switch checked={withSwing} onChange={setWithSwing}>
            {t('export.swing', { amount: project.swing })}
          </Switch>
          <p className="hint">{t('export.swingHint')}</p>
        </div>
      )}

      {format === 'midi' && (
        <div className="win-section">
          <Switch checked={humanize} onChange={setHumanize}>
            {t('export.humanize')}
          </Switch>
          <p className="hint">{t('export.humanizeHint')}</p>
          {humanize && (
            <div className="humanize-fields">
              <label className="field">
                <span className="label">{t('export.humanizeTiming')}</span>
                <input
                  className="fader"
                  type="range"
                  min={0}
                  max={30}
                  value={timingMs}
                  style={{ '--p': `${(timingMs / 30) * 100}%` } as CSSProperties}
                  onChange={(e) => setTimingMs(Number(e.target.value))}
                />
                <span className="value">{timingMs}</span>
              </label>
              <label className="field">
                <span className="label">{t('export.humanizeVelocity')}</span>
                <input
                  className="fader"
                  type="range"
                  min={0}
                  max={30}
                  value={velocityRange}
                  style={{ '--p': `${(velocityRange / 30) * 100}%` } as CSSProperties}
                  onChange={(e) => setVelocityRange(Number(e.target.value))}
                />
                <span className="value">{velocityRange}</span>
              </label>
            </div>
          )}
        </div>
      )}

      <p className="hint">{format === 'midi' ? t('export.notes') : t('export.musicXmlNotes')}</p>
    </Window>
  );
}
