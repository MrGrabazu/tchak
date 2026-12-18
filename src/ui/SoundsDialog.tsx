import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { RustEngine } from '../engine/rustEngine';
import type { Engine } from '../engine/types';
import { useI18n } from '../i18n/context';
import {
  addKitFromDisk,
  cancelDownload,
  defaultProgram,
  downloadKit,
  type DownloadProgress,
  type InstalledKit,
} from '../platform/kits';
import { showError } from '../platform/files';
import { soundStore, type SoundState } from '../store/soundStore';
import { chooseBuiltIn, chooseKit, refreshKits, removeKit } from './useSoundKits';

const useSounds = <T,>(selector: (s: SoundState) => T) => useStore(soundStore, selector);

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** "1.1 GB", "133 MB" (translated units). */
function useSize() {
  const { t, locale } = useI18n();
  return (bytes: number) => {
    const gb = bytes >= 1e9;
    const value = new Intl.NumberFormat(locale, { maximumFractionDigits: gb ? 1 : 0 }).format(
      gb ? bytes / 1e9 : Math.max(1, bytes / 1e6),
    );
    return gb ? t('sounds.gigabytes', { value }) : t('sounds.megabytes', { value });
  };
}

/** Name of a program for the menus: "Programs/02-full-kit.sfz" → "02-full-kit". */
const programLabel = (program: string) =>
  (program.split('/').pop() ?? program).replace(/\.sfz$/i, '');

function DownloadState({ progress }: { progress: DownloadProgress }) {
  const { t } = useI18n();
  const size = useSize();
  switch (progress.state) {
    case 'downloading': {
      const percent = progress.total
        ? Math.floor((progress.received / progress.total) * 100)
        : null;
      return (
        <span className="kit-progress">
          <progress max={100} value={percent ?? undefined} />
          {t('sounds.downloading', {
            received: size(progress.received),
            total: progress.total ? size(progress.total) : '?',
          })}
        </span>
      );
    }
    case 'extracting':
      return (
        <span className="kit-progress">
          <progress max={progress.total} value={progress.done} />
          {t('sounds.extracting')}
        </span>
      );
    case 'failed':
      return (
        <span className="warning">{t('sounds.downloadFailed', { error: progress.error })}</span>
      );
    default:
      return null;
  }
}

function InstalledRow({ kit, engine }: { kit: InstalledKit; engine: Engine }) {
  const { t } = useI18n();
  const size = useSize();
  const choice = useSounds((s) => s.choice);
  const inUse = choice.kind === 'kit' && choice.id === kit.id;
  const [program, setProgram] = useState(
    inUse ? choice.program : (defaultProgram(kit.programs) ?? ''),
  );

  const remove = async () => {
    const question = kit.custom
      ? t('sounds.forgetQuestion', { name: kit.name })
      : t('sounds.deleteQuestion', { name: kit.name, size: size(kit.diskBytes) });
    if (!window.confirm(question)) return;
    try {
      await removeKit(engine, kit.id);
    } catch (e) {
      await showError(t('sounds.title'), errorText(e));
    }
  };

  return (
    <li className={`kit-row ${inUse ? 'in-use' : ''}`}>
      <div className="kit-name">
        <strong>{kit.name}</strong>
        <span className="hint">
          {kit.custom
            ? t('sounds.fromDisk', { path: kit.path })
            : `${kit.author} · ${kit.license} · ${size(kit.diskBytes)}`}
        </span>
      </div>
      {kit.programs.length > 0 ? (
        <select
          value={program}
          aria-label={t('sounds.program')}
          onChange={(e) => {
            setProgram(e.target.value);
            if (inUse) void chooseKit(kit.id, e.target.value);
          }}
        >
          {kit.programs.map((p) => (
            <option key={p} value={p}>
              {programLabel(p)}
            </option>
          ))}
        </select>
      ) : (
        <span className="warning">{t('sounds.noProgram')}</span>
      )}
      <button
        type="button"
        className="primary-button"
        disabled={inUse || !program}
        onClick={() => void chooseKit(kit.id, program)}
      >
        {inUse ? t('sounds.inUse') : t('sounds.use')}
      </button>
      <button type="button" className="text-button" onClick={() => void remove()}>
        {kit.custom ? t('sounds.forget') : t('sounds.delete')}
      </button>
    </li>
  );
}

/**
 * Drum sounds: the built-in synthesized sounds, or a sampled kit. Kits are downloaded from
 * their author's official address (size and license shown first), kept whole, and can be
 * deleted at any time; kits already on the disk can be added.
 */
export function SoundsDialog({ engine, onClose }: { engine: Engine; onClose: () => void }) {
  const { t } = useI18n();
  const size = useSize();
  const list = useSounds((s) => s.list);
  const choice = useSounds((s) => s.choice);
  const downloads = useSounds((s) => s.downloads);
  const load = useSounds((s) => s.load);
  const native = engine instanceof RustEngine;

  useEffect(() => {
    if (native) void refreshKits();
  }, [native]);

  const installedIds = new Set(list?.installed.map((k) => k.id));
  const available = list?.catalog.filter((k) => !installedIds.has(k.id)) ?? [];
  const busy = new Set(list?.downloading);

  const download = async (id: string) => {
    soundStore.getState().setDownload(id, { state: 'downloading', received: 0, total: null });
    try {
      await downloadKit(id);
    } catch (e) {
      soundStore.getState().setDownload(id, { state: 'failed', error: errorText(e) });
    }
  };

  const addFromDisk = async () => {
    try {
      const kit = await addKitFromDisk(t('sounds.sfzType'));
      if (kit) await refreshKits();
    } catch (e) {
      await showError(t('sounds.title'), errorText(e));
    }
  };

  return (
    <div
      className="dialog-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="dialog sounds-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sounds-title"
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') onClose();
        }}
      >
        <h2 id="sounds-title">{t('sounds.title')}</h2>

        {!native ? (
          <p className="hint">{t('sounds.desktopOnly')}</p>
        ) : (
          <>
            <p className="hint">{t('sounds.intro')}</p>

            <ul className="kit-list">
              <li className={`kit-row ${choice.kind === 'builtIn' ? 'in-use' : ''}`}>
                <div className="kit-name">
                  <strong>{t('sounds.builtIn')}</strong>
                  <span className="hint">{t('sounds.builtInHint')}</span>
                </div>
                <button
                  type="button"
                  className="primary-button"
                  disabled={choice.kind === 'builtIn'}
                  onClick={() => void chooseBuiltIn(engine)}
                >
                  {choice.kind === 'builtIn' ? t('sounds.inUse') : t('sounds.use')}
                </button>
              </li>
              {list?.installed.map((kit) => (
                <InstalledRow key={kit.id} kit={kit} engine={engine} />
              ))}
            </ul>

            {load && (
              <p className={load.state === 'failed' ? 'warning' : 'hint'} role="status">
                {load.state === 'loading' &&
                  t('sounds.loading', {
                    percent: load.total ? Math.floor((load.done / load.total) * 100) : 0,
                  })}
                {load.state === 'done' && t('sounds.loaded', { size: size(load.bytes) })}
                {load.state === 'failed' && t('sounds.loadFailed', { error: load.error })}
              </p>
            )}

            {available.length > 0 && (
              <>
                <h3>{t('sounds.download')}</h3>
                <ul className="kit-list">
                  {available.map((kit) => {
                    const progress = downloads[kit.id];
                    const running = busy.has(kit.id);
                    return (
                      <li key={kit.id} className="kit-row">
                        <div className="kit-name">
                          <strong>{kit.name}</strong>
                          <span className="hint">
                            {t('sounds.catalogLine', {
                              author: kit.author,
                              license: kit.license,
                              size: size(kit.approxBytes),
                            })}
                          </span>
                          <span className="hint kit-source">{kit.homepage}</span>
                          {progress && <DownloadState progress={progress} />}
                        </div>
                        {running ? (
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => void cancelDownload(kit.id)}
                          >
                            {t('sounds.cancel')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="primary-button"
                            onClick={() => void download(kit.id)}
                          >
                            {progress?.state === 'failed'
                              ? t('sounds.retry')
                              : t('sounds.downloadButton', { size: size(kit.approxBytes) })}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <p className="hint">{t('sounds.downloadHint')}</p>
              </>
            )}
          </>
        )}

        <div className="dialog-buttons">
          {native && (
            <button type="button" className="text-button" onClick={() => void addFromDisk()}>
              {t('sounds.addFromDisk')}
            </button>
          )}
          <button type="button" className="primary-button" onClick={onClose} autoFocus>
            {t('mapping.close')}
          </button>
        </div>
      </div>
    </div>
  );
}
