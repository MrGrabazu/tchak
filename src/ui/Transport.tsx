import { useCallback, useRef, useState, type ReactNode } from 'react';
import type { CountIn, Engine } from '../engine/types';
import { LOCALES, LOCALE_NAMES, isLocale } from '../i18n';
import { useI18n } from '../i18n/context';
import { isCompound } from '../model';
import { currentPattern } from '../store/appStore';
import { useApp } from '../store/context';
import { ContextMenu } from './ContextMenu';
import { Display } from './Display';
import { Icon, Logo } from './Icon';

/** Metronome on / off; in compound meters, its menu offers a click on every eighth. */
function MetronomeButton() {
  const { t } = useI18n();
  const enabled = useApp((s) => s.metronome.enabled);
  const everyEighth = useApp((s) => s.metronome.clickEveryEighth);
  const compound = useApp((s) => isCompound(currentPattern(s).timeSignature));
  const setMetronome = useApp((s) => s.setMetronome);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const more = useRef<HTMLButtonElement>(null);

  const openMenu = (x: number, y: number) => compound && setMenu(menu ? null : { x, y });

  return (
    <span className="button-pair">
      <button
        className={`icon-button ${enabled ? 'on' : ''}`}
        aria-pressed={enabled}
        aria-label={t('transport.metronome')}
        title={
          compound
            ? `${t('transport.metronome')} · ${t('transport.rightClickOptions')}`
            : t('transport.metronome')
        }
        onClick={() => setMetronome({ enabled: !enabled })}
        onContextMenu={(e) => {
          e.preventDefault();
          openMenu(e.clientX, e.clientY);
        }}
      >
        <Icon name="metronome" />
      </button>
      {compound && (
        <button
          ref={more}
          className="icon-button flat narrow"
          aria-haspopup="menu"
          aria-expanded={menu !== null}
          aria-label={t('transport.metronomeOptions')}
          title={t('transport.metronomeOptions')}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            openMenu(rect.left, rect.bottom + 4);
          }}
        >
          <Icon name="chevron" size={12} />
        </button>
      )}
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          opener={more}
          onClose={closeMenu}
          items={[
            {
              label: t('transport.clickEveryEighth'),
              checked: everyEighth,
              onSelect: () => setMetronome({ clickEveryEighth: !everyEighth }),
            },
          ]}
        />
      )}
    </span>
  );
}

/** The console: fixed top bar with the file, the transport keys, the display and the listening options. */
export function Transport({
  engine,
  playing,
  recording,
  countIn,
  onTogglePlay,
  onToggleRecord,
  fileMenu,
}: {
  engine: Engine;
  playing: boolean;
  recording: boolean;
  countIn: CountIn | null;
  onTogglePlay: () => void;
  onToggleRecord: () => void;
  fileMenu: ReactNode;
}) {
  const { t, locale, setLocale } = useI18n();
  const playMode = useApp((s) => s.playMode);
  const songLoop = useApp((s) => s.songLoop);
  const canUndo = useApp((s) => s.history.past.length > 0);
  const canRedo = useApp((s) => s.history.future.length > 0);
  const setPlayMode = useApp((s) => s.setPlayMode);
  const setSongLoop = useApp((s) => s.setSongLoop);
  const undo = useApp((s) => s.undo);
  const redo = useApp((s) => s.redo);
  const ctrl = t('keys.ctrl');
  const song = playMode === 'song';

  return (
    <header className="console">
      <div className="brand" title={t('app.tagline')}>
        <Logo />
        tchak
      </div>

      {fileMenu}

      <span className="separator" />

      <div className="transport-keys">
        <button
          className={`transport-key play ${playing ? 'on' : ''}`}
          onClick={onTogglePlay}
          title={playing ? t('transport.stop') : t('transport.play')}
          aria-label={playing ? t('transport.stop') : t('transport.play')}
        >
          <Icon name={playing ? 'stop' : 'play'} />
        </button>
        <button
          className={`transport-key record ${recording ? 'on' : ''}`}
          aria-pressed={recording}
          aria-label={recording ? t('input.stopRecording') : t('input.record')}
          title={`${recording ? t('input.stopRecording') : t('input.record')} (${ctrl}+R)`}
          onClick={onToggleRecord}
        >
          <Icon name={recording ? 'stop' : 'record'} />
        </button>
      </div>

      <Display engine={engine} countIn={countIn} />

      <div className="segmented" role="radiogroup" title={t('transport.playModeHint')}>
        {(['pattern', 'song'] as const).map((mode) => (
          <button
            key={mode}
            role="radio"
            aria-checked={playMode === mode}
            className={playMode === mode ? 'on' : ''}
            onClick={() => setPlayMode(mode)}
          >
            {mode === 'pattern' ? t('transport.modePattern') : t('transport.modeSong')}
          </button>
        ))}
      </div>

      <button
        className={`icon-button ${!song || songLoop ? 'on' : ''}`}
        aria-pressed={!song || songLoop}
        aria-label={t('transport.loop')}
        title={song ? t('transport.loop') : t('transport.loopPatternHint')}
        disabled={!song}
        onClick={() => setSongLoop(!songLoop)}
      >
        <Icon name="loop" />
      </button>

      <MetronomeButton />

      <div className="spacer" />

      <button
        className="icon-button flat"
        onClick={undo}
        disabled={!canUndo}
        title={`${t('transport.undo')} (${ctrl}+Z)`}
        aria-label={t('transport.undo')}
      >
        <Icon name="undo" />
      </button>
      <button
        className="icon-button flat"
        onClick={redo}
        disabled={!canRedo}
        title={`${t('transport.redo')} (${ctrl}+Y)`}
        aria-label={t('transport.redo')}
      >
        <Icon name="redo" />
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
