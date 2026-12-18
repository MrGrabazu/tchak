import { RustEngine } from '../engine/rustEngine';
import type { Engine } from '../engine/types';
import { useI18n } from '../i18n/context';
import { useApp } from '../store/context';
import type { EditorView } from './PatternBar';
import { round1, useEngineStatus } from './useEngineStatus';

function EngineStatusText({ engine }: { engine: Engine }) {
  const { t } = useI18n();
  const status = useEngineStatus(engine, 3000);
  if (!(engine instanceof RustEngine)) return <span>{t('engine.shortWeb')}</span>;
  if (!status || status.blockFrames === 0) return <span>{t('engine.shortNative')}</span>;
  return (
    <span title={engine.info.device}>
      {t('engine.shortDetails', {
        rate: status.sampleRate,
        block: round1((status.blockFrames / status.sampleRate) * 1000),
        latency: round1(status.outputLatencyMs),
      })}
    </span>
  );
}

/** Bottom bar: help for what is being done, the hit legend, and the audio engine. */
export function StatusBar({
  engine,
  view,
  recording,
}: {
  engine: Engine;
  view: EditorView;
  recording: boolean;
}) {
  const { t } = useI18n();
  const stepMode = useApp((s) => s.stepMode);
  const help = recording
    ? t('input.padsHint')
    : stepMode
      ? t('input.stepHint')
      : view === 'score'
        ? t('score.readOnly')
        : t('editor.mouseHint');

  return (
    <footer className="status-bar">
      <span className="status-help" title={t('editor.keyHint')}>
        {help}
      </span>
      <span className="spacer" />
      {view === 'grid' && (
        <span className="legend">
          <span>
            <i className="legend-bar ghost" />
            {t('velocity.ghost')}
          </span>
          <span>
            <i className="legend-bar normal" />
            {t('velocity.normal')}
          </span>
          <span>
            <i className="legend-bar accent" />
            {t('velocity.accent')}
          </span>
          <span>
            <i className="legend-off-grid" />
            {t('editor.offGrid')}
          </span>
        </span>
      )}
      <EngineStatusText engine={engine} />
    </footer>
  );
}
