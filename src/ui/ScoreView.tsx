import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n/context';
import { notatePattern } from '../notation/drumNotation';
import { drawScore } from '../notation/renderScore';
import { currentPattern } from '../store/appStore';
import { useApp } from '../store/context';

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

/**
 * The current pattern as a drum score (read only: editing happens in the grid).
 * Hands on stems up, feet on stems down; accents, ghost notes in brackets, open hi-hat "o".
 */
export function ScoreView() {
  const { t } = useI18n();
  const pattern = useApp(currentPattern);
  const kit = useApp((s) => s.history.present.kit);
  const velocities = useApp((s) => s.history.present.velocities);
  const fontReady = useMusicFont();
  const container = useRef<HTMLDivElement>(null);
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
      drawScore(element, bars, width);
    } catch (e) {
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

  return (
    <section className="score-view" aria-label={t('score.title')}>
      <div className="score-header">
        <strong className="score-title">{pattern.name}</strong>
        <span className="hint">{t('score.readOnly')}</span>
        <div className="spacer" />
        <button className="text-button no-print" onClick={() => window.print()}>
          {t('score.print')}
        </button>
      </div>
      <div ref={container} className="score-canvas" />
    </section>
  );
}
