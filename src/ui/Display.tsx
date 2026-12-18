import { useEffect, useRef } from 'react';
import type { CountIn, Engine } from '../engine/types';
import { useI18n } from '../i18n/context';
import { beatUnitSymbol, displayTempo, type Project, type TimeSignature } from '../model';
import { TEMPO_RANGE, currentPattern, songSequence } from '../store/appStore';
import { useApp, useAppStore } from '../store/context';
import { Knob } from './controls';
import { barsBefore, positionParts } from './labels';
import { NumberField } from './NumberField';
import { useValueDrag } from './useValueDrag';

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

/** Playhead position, written straight into the DOM on every frame (no React render). */
function Position({ engine, countIn }: { engine: Engine; countIn: CountIn | null }) {
  const { t } = useI18n();
  const store = useAppStore();
  const bar = useRef<HTMLSpanElement>(null);
  const beat = useRef<HTMLSpanElement>(null);
  const sub = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let last = '';
    let songOf: Project | null = null;
    let song: ReturnType<typeof songSequence> = [];
    const show = (parts: readonly number[]) => {
      const text = parts.join('.');
      if (text === last || !bar.current || !beat.current || !sub.current) return;
      last = text;
      bar.current.textContent = String(parts[0]);
      beat.current.textContent = String(parts[1]);
      sub.current.textContent = String(parts[2]);
    };
    show([1, 1, 1]);
    return engine.onPosition((pos) => {
      if (!pos) return show([1, 1, 1]);
      const s = store.getState();
      const project = s.history.present;
      const pattern = project.patterns.find((p) => p.id === pos.patternId);
      if (!pattern) return;
      const parts = positionParts(pos.patternTick, pattern.timeSignature);
      // In song playback, the bar counts from the start of the song.
      if (s.playMode === 'song' && !s.take) {
        if (songOf !== project) {
          songOf = project;
          song = songSequence(project);
        }
        parts[0] += barsBefore(song, pos.sectionIndex, pos.repeatIndex);
      }
      show(parts);
    });
  }, [engine, store]);

  return (
    <div className={`display-cell position ${countIn ? 'counting' : ''}`}>
      <span className="label">{countIn ? t('input.countIn') : t('transport.position')}</span>
      <b className="playing-position" aria-hidden={countIn !== null}>
        <span ref={bar} />
        <em>.</em>
        <span ref={beat} />
        <em>.</em>
        <span ref={sub} />
      </b>
      {countIn && (
        <b className="count-in-position">
          −1<em>.</em>
          {countIn.beat}
          <em>.</em>1
        </b>
      )}
    </div>
  );
}

/** The console's display: position, tempo, time signature and swing. */
export function Display({ engine, countIn }: { engine: Engine; countIn: CountIn | null }) {
  const { t } = useI18n();
  const ts = useApp((s) => currentPattern(s).timeSignature);
  const tempo = useApp((s) => s.history.present.tempo);
  const swing = useApp((s) => s.history.present.swing);
  const swingUnit = useApp((s) => s.history.present.swingUnit);
  const setDisplayTempo = useApp((s) => s.setDisplayTempo);
  const setTimeSignature = useApp((s) => s.setTimeSignature);
  const setSwing = useApp((s) => s.setSwing);
  const setSwingUnit = useApp((s) => s.setSwingUnit);

  const shownTempo = displayTempo(tempo, ts);
  const tempoMin = Math.ceil(displayTempo(TEMPO_RANGE.min, ts));
  const tempoMax = Math.floor(displayTempo(TEMPO_RANGE.max, ts));
  const tempoDrag = useValueDrag({
    value: Math.round(shownTempo),
    min: tempoMin,
    max: tempoMax,
    onChange: setDisplayTempo,
  });

  return (
    <div className="display">
      <Position engine={engine} countIn={countIn} />

      <div
        className="display-cell draggable"
        title={t('transport.dragHint')}
        onPointerDown={tempoDrag.onPointerDown}
        onWheel={tempoDrag.onWheel}
      >
        <span className="label">{t('transport.tempo')}</span>
        <b>
          <em>{beatUnitSymbol(ts)} = </em>
          <NumberField
            label={t('transport.tempo')}
            value={shownTempo}
            min={tempoMin}
            max={tempoMax}
            onChange={setDisplayTempo}
            width="3.2ch"
          />
        </b>
      </div>

      <label className="display-cell">
        <span className="label">{t('transport.timeSignature')}</span>
        <select
          value={tsLabel(ts)}
          onChange={(e) => {
            const next = TIME_SIGNATURES.find((x) => tsLabel(x) === e.target.value);
            if (next) setTimeSignature(next);
          }}
        >
          {TIME_SIGNATURES.map((x) => (
            <option key={tsLabel(x)} value={tsLabel(x)}>
              {tsLabel(x)}
            </option>
          ))}
        </select>
      </label>

      <div className="display-cell">
        <button
          type="button"
          className="label label-button"
          title={t('transport.swingUnitHint')}
          onClick={() => setSwingUnit(swingUnit === 16 ? 8 : 16)}
        >
          {t('transport.swingOn')}{' '}
          {swingUnit === 16 ? t('transport.sixteenths') : t('transport.eighths')}
        </button>
        <div className="display-row">
          <Knob value={swing} min={0} max={100} onChange={setSwing} label={t('transport.swing')} />
          <b>
            {swing}
            <em> %</em>
          </b>
        </div>
      </div>
    </div>
  );
}
