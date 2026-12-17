import type { ReactNode } from 'react';
import { LOCALES, LOCALE_NAMES, isLocale } from '../i18n';
import { useI18n } from '../i18n/context';
import { beatUnitSymbol, displayTempo, isCompound, type TimeSignature } from '../model';
import { BARS_RANGE, TEMPO_RANGE, currentPattern } from '../store/appStore';
import { useApp } from '../store/context';
import { GRID_DIVISIONS, gridDivisionLabel } from './labels';
import { NumberField } from './NumberField';

const TIME_SIGNATURES: readonly TimeSignature[] = [
  [2, 4],
  [3, 4],
  [4, 4],
  [5, 4],
  [6, 8],
  [7, 8],
  [9, 8],
  [12, 8],
];

const tsLabel = (ts: TimeSignature) => `${ts[0]}/${ts[1]}`;

export function Transport({
  playing,
  onTogglePlay,
  fileMenu,
}: {
  playing: boolean;
  onTogglePlay: () => void;
  fileMenu: ReactNode;
}) {
  const { t, locale, setLocale } = useI18n();
  const pattern = useApp(currentPattern);
  const tempo = useApp((s) => s.history.present.tempo);
  const swing = useApp((s) => s.history.present.swing);
  const swingUnit = useApp((s) => s.history.present.swingUnit);
  const metronome = useApp((s) => s.metronome);
  const playMode = useApp((s) => s.playMode);
  const songLoop = useApp((s) => s.songLoop);
  const canUndo = useApp((s) => s.history.past.length > 0);
  const canRedo = useApp((s) => s.history.future.length > 0);
  const actions = useApp((s) => s);

  const ts = pattern.timeSignature;
  const tempoRange = {
    min: Math.ceil(displayTempo(TEMPO_RANGE.min, ts)),
    max: Math.floor(displayTempo(TEMPO_RANGE.max, ts)),
  };

  return (
    <header className="transport">
      <div className="logo" title={t('app.tagline')}>
        tch<span>a</span>k
      </div>

      {fileMenu}

      <span className="separator" />

      <button
        className={`icon-button play ${playing ? 'on' : ''}`}
        onClick={onTogglePlay}
        title={playing ? t('transport.stop') : t('transport.play')}
        aria-label={playing ? t('transport.stop') : t('transport.play')}
      >
        {playing ? '■' : '▶'}
      </button>

      <div className="segmented" role="radiogroup" title={t('transport.playModeHint')}>
        {(['pattern', 'song'] as const).map((mode) => (
          <button
            key={mode}
            role="radio"
            aria-checked={playMode === mode}
            className={playMode === mode ? 'on' : ''}
            onClick={() => actions.setPlayMode(mode)}
          >
            {mode === 'pattern' ? t('transport.modePattern') : t('transport.modeSong')}
          </button>
        ))}
      </div>

      {playMode === 'song' && (
        <label className="toggle">
          <input
            type="checkbox"
            checked={songLoop}
            onChange={(e) => actions.setSongLoop(e.target.checked)}
          />
          {t('transport.loop')}
        </label>
      )}

      <span className="separator" />

      <label className="field">
        {t('transport.tempo')}
        <span className="beat-unit">{beatUnitSymbol(ts)} =</span>
        <NumberField
          label={t('transport.tempo')}
          value={displayTempo(tempo, ts)}
          min={tempoRange.min}
          max={tempoRange.max}
          onChange={actions.setDisplayTempo}
          width="3.5em"
        />
      </label>

      <label className="field">
        {t('transport.swing')}
        <input
          type="range"
          min={0}
          max={100}
          value={swing}
          onChange={(e) => actions.setSwing(Number(e.target.value))}
        />
        <span className="value">{swing} %</span>
      </label>

      <label className="field">
        {t('transport.swingOn')}
        <select
          value={swingUnit}
          onChange={(e) => actions.setSwingUnit(e.target.value === '8' ? 8 : 16)}
        >
          <option value="8">{t('transport.eighths')}</option>
          <option value="16">{t('transport.sixteenths')}</option>
        </select>
      </label>

      <span className="separator" />

      <label className="field">
        {t('transport.timeSignature')}
        <select
          value={tsLabel(ts)}
          onChange={(e) => {
            const next = TIME_SIGNATURES.find((x) => tsLabel(x) === e.target.value);
            if (next) actions.setTimeSignature(next);
          }}
        >
          {TIME_SIGNATURES.map((x) => (
            <option key={tsLabel(x)} value={tsLabel(x)}>
              {tsLabel(x)}
            </option>
          ))}
        </select>
      </label>

      <label className="field">
        {t('transport.bars')}
        <NumberField
          label={t('transport.bars')}
          value={pattern.bars}
          min={BARS_RANGE.min}
          max={BARS_RANGE.max}
          onChange={actions.setBars}
          width="2.5em"
        />
      </label>

      <label className="field">
        {t('transport.grid')}
        <select
          value={pattern.gridDivision}
          onChange={(e) => actions.setGridDivision(Number(e.target.value))}
        >
          {GRID_DIVISIONS.map((d) => (
            <option key={d} value={d}>
              {gridDivisionLabel(d, t)}
            </option>
          ))}
        </select>
      </label>

      <span className="separator" />

      <label className="toggle">
        <input
          type="checkbox"
          checked={metronome.enabled}
          onChange={(e) => actions.setMetronome({ enabled: e.target.checked })}
        />
        {t('transport.metronome')}
      </label>

      {isCompound(ts) && (
        <label className="toggle">
          <input
            type="checkbox"
            checked={metronome.clickEveryEighth}
            onChange={(e) => actions.setMetronome({ clickEveryEighth: e.target.checked })}
          />
          {t('transport.clickEveryEighth')}
        </label>
      )}

      <div className="spacer" />

      <button
        className="icon-button"
        onClick={actions.undo}
        disabled={!canUndo}
        title={t('transport.undo')}
        aria-label={t('transport.undo')}
      >
        ↶
      </button>
      <button
        className="icon-button"
        onClick={actions.redo}
        disabled={!canRedo}
        title={t('transport.redo')}
        aria-label={t('transport.redo')}
      >
        ↷
      </button>

      <select
        className="language"
        value={locale}
        aria-label={t('settings.language')}
        title={t('settings.language')}
        onChange={(e) => isLocale(e.target.value) && setLocale(e.target.value)}
      >
        {LOCALES.map((l) => (
          <option key={l} value={l}>
            {LOCALE_NAMES[l]}
          </option>
        ))}
      </select>
    </header>
  );
}
