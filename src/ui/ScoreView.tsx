import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Engine } from '../engine/types';
import { useI18n } from '../i18n/context';
import { beatUnitSymbol, displayTempo, ticksPerBar } from '../model';
import { notatePattern } from '../notation/drumNotation';
import { drawScore, type DrawnBar } from '../notation/renderScore';
import { currentPattern } from '../store/appStore';
import { useApp } from '../store/context';
import { Icon } from './Icon';
import { scoreCursor } from './labels';
import { documentName } from './useDocument';

/** Waits for the music font (embedded in VexFlow) before the first drawing. */
function useMusicFont(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    document.fonts
      .load('30px Bravura')
      .catch(() => [])
      .then(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, []);
  return ready;
}

/** Notehead legend of the sheet's footer. */
function Legend() {
  const { t } = useI18n();
  return (
    <footer className="sheet-legend">
      <span>
        <svg viewBox="0 0 16 14" aria-hidden="true">
          <path d="M4 3l8 8M12 3l-8 8" stroke="currentColor" strokeWidth="1.6" />
        </svg>
        {t('score.legendCymbals')}
      </span>
      <span>
        <svg viewBox="0 0 16 14" aria-hidden="true">
          <ellipse cx="8" cy="7" rx="5" ry="3.6" transform="rotate(-20 8 7)" fill="currentColor" />
        </svg>
        {t('score.legendDrums')}
      </span>
      <span>
        <b>&gt;</b> {t('velocity.accent')}
      </span>
      <span>
        <b>( )</b> {t('velocity.ghost')}
      </span>
      <span>
        <b>o</b> {t('kit.hh_open')}
      </span>
      <span className="sheet-legend-end">{t('score.legendVoices')}</span>
    </footer>
  );
}

/**
 * The current pattern as a drum score (read only: editing happens in the grid), on an ivory
 * sheet. Hands on stems up, feet on stems down; accents, ghost notes in brackets, open
 * hi-hat "o". A cursor follows playback (placed in proportion inside each bar).
 */
export function ScoreView({ engine }: { engine: Engine }) {
  const { t } = useI18n();
  const pattern = useApp(currentPattern);
  const kit = useApp((s) => s.history.present.kit);
  const velocities = useApp((s) => s.history.present.velocities);
  const tempo = useApp((s) => s.history.present.tempo);
  const swing = useApp((s) => s.history.present.swing);
  const swingUnit = useApp((s) => s.history.present.swingUnit);
  const project = useApp(documentName);
  const fontReady = useMusicFont();
  const container = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const drawn = useRef<DrawnBar[]>([]);
  const [width, setWidth] = useState(900);

  const bars = useMemo(() => notatePattern(pattern, kit, velocities), [pattern, kit, velocities]);

  useLayoutEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(320, Math.floor(entry.contentRect.width)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = container.current;
    if (!element || !fontReady) return;
    try {
      drawn.current = drawScore(element, bars, width);
    } catch (e) {
      drawn.current = [];
      // Written into the sheet itself: the drawing happens outside React.
      const error = e instanceof Error ? e.message : String(e);
      element.innerHTML = '';
      const message = document.createElement('p');
      message.className = 'warning';
      message.setAttribute('role', 'alert');
      message.textContent = t('score.error', { error });
      element.append(message);
    }
  }, [bars, width, fontReady, t]);

  // Playback cursor, moved in the DOM on every frame. It never touches the drawing.
  const barTicks = ticksPerBar(pattern.timeSignature);
  useEffect(() => {
    const element = cursor.current;
    if (!element) return;
    const hide = () => element.classList.remove('visible');
    const unsubscribe = engine.onPosition((pos) => {
      if (!pos || pos.patternId !== pattern.id) return hide();
      const box = scoreCursor(drawn.current, pos.patternTick, barTicks);
      if (!box) return hide();
      element.style.transform = `translate(${box.x.toFixed(1)}px, ${box.y.toFixed(1)}px)`;
      element.style.height = `${box.height}px`;
      element.classList.add('visible');
    });
    return () => {
      unsubscribe();
      hide();
    };
  }, [engine, pattern.id, barTicks]);

  const ts = pattern.timeSignature;
  return (
    <section className="score-view" aria-label={t('score.title')}>
      <div className="score-header no-print">
        <span className="label">{t('score.title')}</span>
        <span className="hint">{t('score.readOnly')}</span>
        <div className="spacer" />
        <button className="toggle-button" onClick={() => window.print()}>
          <Icon name="print" />
          {t('score.print')}
        </button>
      </div>
      <article className="sheet">
        <h2 className="score-title">{pattern.name}</h2>
        <div className="sheet-meta">
          <b>
            {beatUnitSymbol(ts)} = {Math.round(displayTempo(tempo, ts))}
          </b>
          {swing > 0 && (
            <i>
              {t('score.swing', {
                amount: swing,
                unit: swingUnit === 16 ? t('transport.sixteenths') : t('transport.eighths'),
              })}
            </i>
          )}
          <span className="sheet-meta-end">{t('score.subtitle', { project })}</span>
        </div>
        <div className="score-stage">
          <div ref={container} className="score-canvas" />
          <div ref={cursor} className="score-cursor" aria-hidden="true" />
        </div>
        <Legend />
      </article>
    </section>
  );
}
