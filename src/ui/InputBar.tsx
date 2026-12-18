import { useStore } from 'zustand';
import type { CountIn } from '../engine/types';
import { midiStore } from '../store/midiStore';
import { useI18n } from '../i18n/context';
import { currentPattern, type RecordMode } from '../store/appStore';
import { useApp } from '../store/context';
import { GRID_DIVISIONS, gridDivisionLabel } from './labels';

/** Input controls: step input, live recording, electronic kit, keyboard mapping. */
export function InputBar({
  recording,
  countIn,
  onToggleRecord,
  onOpenMapping,
  onOpenMidi,
  onOpenSounds,
}: {
  recording: boolean;
  countIn: CountIn | null;
  onToggleRecord: () => void;
  onOpenMapping: () => void;
  onOpenMidi: () => void;
  onOpenSounds: () => void;
}) {
  const { t } = useI18n();
  const midiStatus = useStore(midiStore, (s) => s.status);
  const pattern = useApp(currentPattern);
  const stepMode = useApp((s) => s.stepMode);
  const autoAdvance = useApp((s) => s.autoAdvance);
  const settings = useApp((s) => s.recordSettings);
  const passes = useApp((s) => s.take?.passes.length ?? 0);
  const actions = useApp((s) => s);

  return (
    <div className="input-bar">
      <div className="input-row">
        <button
          className={`toggle-button ${stepMode ? 'on' : ''}`}
          aria-pressed={stepMode}
          onClick={() => actions.setStepMode(!stepMode)}
        >
          ✎ {t('input.step')}
        </button>
        {stepMode && (
          <label className="toggle">
            <input
              type="checkbox"
              checked={autoAdvance}
              onChange={(e) => actions.setAutoAdvance(e.target.checked)}
            />
            {t('input.autoAdvance')}
          </label>
        )}

        <span className="separator" />

        <button
          className={`toggle-button record ${recording ? 'on' : ''}`}
          aria-pressed={recording}
          title={`${t('input.record')} (${t('keys.ctrl')}+R)`}
          onClick={onToggleRecord}
        >
          {recording ? `■ ${t('input.stopRecording')}` : `● ${t('input.record')}`}
        </button>

        <label className="field">
          {t('input.quantize')}
          <select
            value={settings.division}
            onChange={(e) =>
              actions.setRecordSettings({
                division: e.target.value === 'grid' ? 'grid' : Number(e.target.value),
              })
            }
          >
            <option value="grid">
              {t('input.quantizeGrid', { grid: gridDivisionLabel(pattern.gridDivision, t) })}
            </option>
            {GRID_DIVISIONS.map((d) => (
              <option key={d} value={d}>
                {gridDivisionLabel(d, t)}
              </option>
            ))}
          </select>
        </label>

        <label className="field" title={t('input.strengthHint')}>
          {t('input.strength')}
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={settings.strength}
            onChange={(e) => actions.setRecordSettings({ strength: Number(e.target.value) })}
          />
          <span className="value">{settings.strength} %</span>
        </label>

        <div className="segmented" role="radiogroup" title={t('input.modeHint')}>
          {(['replace', 'overdub'] as RecordMode[]).map((mode) => (
            <button
              key={mode}
              role="radio"
              aria-checked={settings.mode === mode}
              className={settings.mode === mode ? 'on' : ''}
              onClick={() => actions.setRecordSettings({ mode })}
            >
              {mode === 'replace' ? t('input.modeReplace') : t('input.modeOverdub')}
            </button>
          ))}
        </div>

        <label className="toggle">
          <input
            type="checkbox"
            checked={settings.countIn}
            onChange={(e) => actions.setRecordSettings({ countIn: e.target.checked })}
          />
          {t('input.countIn')}
        </label>

        <div className="spacer" />

        <button className="text-button" onClick={onOpenSounds}>
          {t('input.sounds')}
        </button>
        <button className="text-button" onClick={onOpenMidi} title={t(`midi.status.${midiStatus}`)}>
          <span className={`midi-dot ${midiStatus}`} aria-hidden="true" />
          {t('input.drumKit')}
        </button>
        <button className="text-button" onClick={onOpenMapping}>
          ⌨ {t('input.keyboard')}
        </button>
      </div>

      {recording ? (
        <div className="input-row record-status" role="status">
          <span className="rec-dot">●</span>
          {countIn ? (
            <strong className="count-in">
              {t('input.countingIn', { beat: countIn.beat, beats: countIn.beats })}
            </strong>
          ) : (
            <strong>{t('input.recording')}</strong>
          )}
          <span>{t('input.passes', { count: passes })}</span>
          <button className="text-button" disabled={passes === 0} onClick={actions.undoLastPass}>
            {t('input.undoPass')}
          </button>
        </div>
      ) : (
        <p className="hint">{stepMode ? t('input.stepHint') : t('input.padsHint')}</p>
      )}
    </div>
  );
}
