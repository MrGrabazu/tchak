import type { CSSProperties } from 'react';
import { useStore } from 'zustand';
import type { CountIn } from '../engine/types';
import { midiStore } from '../store/midiStore';
import { useI18n } from '../i18n/context';
import { currentPattern, type RecordMode } from '../store/appStore';
import { useApp } from '../store/context';
import { Switch } from './controls';
import { Icon } from './Icon';
import { GRID_DIVISIONS, gridDivisionLabel, timingZone } from './labels';

/** Offsets shown by the early/late meter, in milliseconds each side of the grid line. */
const METER_RANGE = 30;

/**
 * Early/late indicator: where the last hits fell around the grid line, before quantization
 * (newest brightest), and their average.
 */
function TimingMeter() {
  const { t, locale } = useI18n();
  const offsets = useApp((s) => s.take?.offsets);
  const list = offsets ?? [];
  const average = list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
  const format = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1,
    minimumFractionDigits: 1,
    signDisplay: 'exceptZero',
  });

  return (
    <div className="field timing" title={t('input.timingHint')}>
      <span className="label">{t('input.early')}</span>
      <div className="timing-meter" aria-hidden="true">
        {list.map((ms, i) => (
          <s
            key={`${list.length - i}:${ms}`}
            className={`zone-${timingZone(ms)} ${i === list.length - 1 ? 'latest' : ''}`}
            style={
              {
                left: `${50 + (Math.max(-METER_RANGE, Math.min(METER_RANGE, ms)) / METER_RANGE) * 50}%`,
                opacity: 0.25 + (0.75 * (i + 1)) / list.length,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <span className="label">{t('input.late')}</span>
      <span
        className={`timing-value ${average === null ? '' : `zone-${timingZone(average)}`}`}
        role="status"
      >
        {average === null
          ? t('input.noTiming')
          : t('input.timingMs', { ms: format.format(average) })}
      </span>
    </div>
  );
}

/** While recording: the take's state, its passes, and the settings it uses. */
function TakeBar({ countIn }: { countIn: CountIn | null }) {
  const { t } = useI18n();
  const pattern = useApp(currentPattern);
  const settings = useApp((s) => s.recordSettings);
  const passes = useApp((s) => s.take?.passes.length ?? 0);
  const undoLastPass = useApp((s) => s.undoLastPass);
  const quantize =
    settings.division === 'grid'
      ? t('input.quantizeGrid', { grid: gridDivisionLabel(pattern.gridDivision, t) })
      : gridDivisionLabel(settings.division, t);

  return (
    <div className="input-bar take-bar">
      <span className={`take-state ${countIn ? 'counting' : ''}`} role="status">
        {countIn
          ? t('input.countingIn', { beat: countIn.beat, beats: countIn.beats })
          : t('input.recording')}
      </span>
      <div className="passes" title={t('input.passes', { count: passes })}>
        <span className="label">{t('input.passesLabel')}</span>
        {Array.from({ length: passes }, (_, i) => (
          <span key={i} className={`pass ${i === passes - 1 ? 'live' : ''}`}>
            {i + 1}
          </span>
        ))}
      </div>
      <button className="toggle-button" disabled={passes === 0} onClick={undoLastPass}>
        <Icon name="undo" />
        {t('input.undoPass')}
      </button>
      <TimingMeter />
      <div className="spacer" />
      <div className="take-settings">
        <b>{quantize}</b>·
        <b>
          {t('input.strength')} {settings.strength} %
        </b>
        ·<b>{settings.mode === 'replace' ? t('input.modeReplace') : t('input.modeOverdub')}</b>
      </div>
    </div>
  );
}

/** Input controls: step input or recording settings, sounds, electronic kit, keyboard mapping. */
export function InputBar({
  recording,
  countIn,
  onOpenMapping,
  onOpenMidi,
  onOpenSounds,
}: {
  recording: boolean;
  countIn: CountIn | null;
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
  const setStepMode = useApp((s) => s.setStepMode);
  const setAutoAdvance = useApp((s) => s.setAutoAdvance);
  const setRecordSettings = useApp((s) => s.setRecordSettings);

  if (recording) return <TakeBar countIn={countIn} />;

  return (
    <div className="input-bar">
      <button
        className={`toggle-button ${stepMode ? 'on' : ''}`}
        aria-pressed={stepMode}
        onClick={() => setStepMode(!stepMode)}
      >
        <Icon name="step" />
        {t('input.step')}
      </button>

      {stepMode ? (
        <Switch checked={autoAdvance} onChange={setAutoAdvance}>
          {t('input.autoAdvance')}
        </Switch>
      ) : (
        <>
          <span className="separator" />
          <label className="field">
            <span className="label">{t('input.quantize')}</span>
            <select
              className="pick"
              value={settings.division}
              onChange={(e) =>
                setRecordSettings({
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
            <span className="label">{t('input.strength')}</span>
            <input
              className="fader"
              type="range"
              min={0}
              max={100}
              step={5}
              value={settings.strength}
              style={{ '--p': `${settings.strength}%` } as CSSProperties}
              onChange={(e) => setRecordSettings({ strength: Number(e.target.value) })}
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
                onClick={() => setRecordSettings({ mode })}
              >
                {mode === 'replace' ? t('input.modeReplace') : t('input.modeOverdub')}
              </button>
            ))}
          </div>

          <Switch checked={settings.countIn} onChange={(countIn) => setRecordSettings({ countIn })}>
            {t('input.countIn')}
          </Switch>
        </>
      )}

      <div className="spacer" />

      <button className="text-button" onClick={onOpenSounds}>
        <Icon name="wave" />
        {t('input.sounds')}
      </button>
      <button className="text-button" onClick={onOpenMidi} title={t(`midi.status.${midiStatus}`)}>
        <span className={`midi-dot ${midiStatus}`} aria-hidden="true" />
        <Icon name="drum" />
        {t('input.drumKit')}
      </button>
      <button
        className="icon-button flat"
        onClick={onOpenMapping}
        title={t('input.keyboard')}
        aria-label={t('input.keyboard')}
      >
        <Icon name="keyboard" />
      </button>
    </div>
  );
}
