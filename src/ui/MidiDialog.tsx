import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { RustEngine, type EngineStatus } from '../engine/rustEngine';
import type { Engine } from '../engine/types';
import { useI18n } from '../i18n/context';
import { notesForElement } from '../input/midiMap';
import { useApp } from '../store/context';
import { midiStore, type MidiState } from '../store/midiStore';
import { elementName } from './labels';
import { openMidiDevice, refreshMidiDevices } from './useMidiDrums';

const useMidi = <T,>(selector: (s: MidiState) => T) => useStore(midiStore, selector);

const round1 = (x: number) => Math.round(x * 10) / 10;

/** Which audio engine plays, and its measured delays (refreshed every second). */
function EngineLine({ engine }: { engine: Engine }) {
  const { t } = useI18n();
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
    const timer = setInterval(refresh, 1000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [engine]);

  if (!(engine instanceof RustEngine)) return <p className="hint">{t('engine.web')}</p>;
  if (!status || status.blockFrames === 0) return <p className="hint">{t('engine.native')}</p>;
  return (
    <p className="hint">
      {t('engine.nativeDetails', {
        device: engine.info.device,
        rate: status.sampleRate,
        block: round1((status.blockFrames / status.sampleRate) * 1000),
        latency: round1(status.outputLatencyMs),
      })}
    </p>
  );
}

/**
 * Electronic drum kit: choose the MIDI device, see what each pad sends, and teach Tchak the
 * pads it does not know (learn mode: click "Learn", then strike the pad).
 */
export function MidiDialog({ engine, onClose }: { engine: Engine; onClose: () => void }) {
  const { t } = useI18n();
  const kit = useApp((s) => s.history.present.kit);
  const device = useMidi((s) => s.device);
  const devices = useMidi((s) => s.devices);
  const status = useMidi((s) => s.status);
  const error = useMidi((s) => s.error);
  const learning = useMidi((s) => s.learning);
  const overrides = useMidi((s) => s.overrides);
  const lastHit = useMidi((s) => s.lastHit);
  const midi = midiStore.getState();

  useEffect(() => {
    void refreshMidiDevices();
    // Learning stops with the dialog.
    return () => midiStore.getState().setLearning(null);
  }, []);

  const lastElement = lastHit?.elementId && kit.find((e) => e.id === lastHit.elementId);
  // A saved device that is not plugged in stays in the list, so it can be seen and changed.
  const choices = device && !devices.includes(device) ? [device, ...devices] : devices;

  return (
    <div
      className="dialog-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="dialog mapping-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="midi-title"
        onKeyDown={(e) => {
          // Keys stay in the dialog: they must not play the kit or start playback behind it.
          e.stopPropagation();
          if (e.key !== 'Escape') return;
          if (learning) midi.setLearning(null);
          else onClose();
        }}
      >
        <h2 id="midi-title">{t('midi.title')}</h2>

        <div className="dialog-option midi-device">
          <label className="field">
            {t('midi.device')}
            <select
              value={device ?? ''}
              onChange={(e) => void openMidiDevice(e.target.value || null)}
            >
              <option value="">{t('midi.none')}</option>
              {choices.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="text-button" onClick={() => void refreshMidiDevices()}>
            ⟳ {t('midi.refresh')}
          </button>
          <span className={`midi-status ${status}`} role="status">
            {t(`midi.status.${status}`)}
          </span>
        </div>
        {status === 'error' && error && (
          <p className="warning" role="alert">
            {t('file.systemError', { error })}
          </p>
        )}
        {devices.length === 0 && <p className="hint">{t('midi.noDevice')}</p>}

        <p className="midi-monitor" aria-live="polite">
          {lastHit
            ? t('midi.lastHit', {
                note: lastHit.note,
                velocity: lastHit.velocity,
                element: lastElement ? elementName(lastElement, t) : t('midi.unassigned'),
              })
            : t('midi.strikeAPad')}
        </p>

        <table className="mapping-table">
          <thead>
            <tr>
              <th>{t('mapping.element')}</th>
              <th>{t('midi.notes')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {kit.map((element) => (
              <tr key={element.id}>
                <td>{elementName(element, t)}</td>
                <td className="midi-notes">
                  {notesForElement(element.id, kit, overrides).map((note) => (
                    <button
                      key={note}
                      type="button"
                      className={`note-chip ${note in overrides ? 'learned' : ''}`}
                      title={t('midi.removeNote', { note })}
                      onClick={() => midi.setNote(note, null)}
                    >
                      {note} ×
                    </button>
                  ))}
                </td>
                <td>
                  <button
                    type="button"
                    className={`keycap ${learning === element.id ? 'listening' : ''}`}
                    onClick={() => midi.setLearning(learning === element.id ? null : element.id)}
                  >
                    {learning === element.id ? t('midi.strike') : t('midi.learn')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <p className="hint">{t('midi.hint')}</p>
        <p className="hint">{t('midi.velocityHint')}</p>
        <EngineLine engine={engine} />

        <div className="dialog-buttons">
          <button type="button" className="text-button" onClick={midi.resetAll}>
            {t('midi.reset')}
          </button>
          <button type="button" className="primary-button" onClick={onClose} autoFocus>
            {t('mapping.close')}
          </button>
        </div>
      </div>
    </div>
  );
}
