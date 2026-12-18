import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useStore } from 'zustand';
import { RustEngine } from '../engine/rustEngine';
import type { Engine } from '../engine/types';
import { useI18n } from '../i18n/context';
import {
  addKitFromDisk,
  cancelDownload,
  defaultProgram,
  downloadKit,
  type CatalogKit,
  type DownloadProgress,
  type InstalledKit,
} from '../platform/kits';
import { showError } from '../platform/files';
import { soundStore, type SoundState } from '../store/soundStore';
import { Icon } from './Icon';
import { patternColour } from './labels';
import { chooseBuiltIn, chooseKit, refreshKits, removeKit } from './useSoundKits';
import { Window } from './Window';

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

/** Kit colour, by its place in the list (the built-in sounds are ivory). */
const kitColour = (index: number) => patternColour(index + 1);

/** A kit's cover: a drum head seen from above (or a waveform for the built-in sounds). */
function Cover({ synth }: { synth?: boolean }) {
  return (
    <svg className="kit-cover" viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" fill="#0a0908" />
      {synth ? (
        <path
          d="M6 32h8l4-14 6 30 6-38 6 34 5-20 4 8h13"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <>
          <circle cx="32" cy="32" r="25" fill="none" stroke="currentColor" strokeWidth="3" />
          <circle cx="32" cy="32" r="19" fill="currentColor" opacity=".16" />
          <circle cx="32" cy="32" r="5" fill="currentColor" opacity=".5" />
          <path
            d="M32 3v6M32 55v6M3 32h6M55 32h6M11.5 11.5l4.2 4.2M48.3 48.3l4.2 4.2M11.5 52.5l4.2-4.2M48.3 15.7l4.2-4.2"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  );
}

/** Progress bar of the design system (`value` from 0 to 1; null = unknown). */
function Progress({ value, loading }: { value: number | null; loading?: boolean }) {
  return (
    <div
      className={`progress ${loading ? 'loading' : ''} ${value === null ? 'unknown' : ''}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value === null ? undefined : Math.floor(value * 100)}
    >
      <i style={{ width: `${Math.round((value ?? 1) * 100)}%` }} />
    </div>
  );
}

/** Pads that play the kit in use without leaving the window. */
const AUDITION = [
  ['kick', 'kick', 'var(--ember)'],
  ['snare', 'snare', 'var(--skin)'],
  ['hihat', 'hh_closed', 'var(--patina)'],
  ['tom', 'tom_mid', 'var(--steel)'],
  ['crash', 'crash', 'var(--brass)'],
  ['ride', 'ride', 'var(--brass)'],
] as const;

function AuditionPads({ engine }: { engine: Engine }) {
  const { t } = useI18n();
  const [hit, setHit] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <span className="audition" role="group" aria-label={t('sounds.audition')}>
      {AUDITION.map(([pad, element, colour]) => (
        <button
          key={pad}
          type="button"
          className={`audition-pad ${hit === pad ? 'hit' : ''}`}
          style={{ '--c': colour } as CSSProperties}
          title={t(`kit.${element}`)}
          aria-label={t(`kit.${element}`)}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            engine.preview(element, e.shiftKey ? 'accent' : 'normal');
            setHit(pad);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => setHit(null), 120);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            engine.preview(element, 'normal');
          }}
        >
          {t(`sounds.pad.${pad}`)}
        </button>
      ))}
    </span>
  );
}

/** Loading of the kit in use, or "ready", with the audition pads. */
function KitStatus({ engine, kitId }: { engine: Engine; kitId: string | null }) {
  const { t } = useI18n();
  const size = useSize();
  const load = useSounds((s) => s.load);
  const mine = load && load.id === kitId ? load : null;

  if (mine?.state === 'loading') {
    const value = mine.total ? mine.done / mine.total : 0;
    return (
      <div className="kit-status">
        <Progress value={value} loading />
        <span className="progress-line" role="status">
          {t('sounds.loading', { percent: Math.floor(value * 100) })}
        </span>
      </div>
    );
  }
  if (mine?.state === 'failed') {
    return (
      <p className="note bad" role="alert">
        {t('sounds.loadFailed', { error: mine.error })}
      </p>
    );
  }
  return (
    <div className="note ok" role="status">
      {mine?.state === 'done' ? t('sounds.loaded', { size: size(mine.bytes) }) : t('sounds.ready')}
      <AuditionPads engine={engine} />
    </div>
  );
}

function BuiltInCard({ engine, inUse }: { engine: Engine; inUse: boolean }) {
  const { t } = useI18n();
  return (
    <article className={`kit-card ${inUse ? 'in-use' : ''}`} style={{ color: 'var(--tx-2)' }}>
      <Cover synth />
      <div className="kit-card-body">
        <h3>
          {t('sounds.builtIn')}
          {inUse && <span className="tag">{t('sounds.inUse')}</span>}
        </h3>
        <div className="kit-meta">{t('sounds.builtInHint')}</div>
        <div className="kit-actions">
          <button
            type="button"
            className={inUse ? 'toggle-button on' : 'toggle-button'}
            disabled={inUse}
            onClick={() => void chooseBuiltIn(engine)}
          >
            {inUse ? t('sounds.inUse') : t('sounds.use')}
          </button>
        </div>
        {inUse && <KitStatus engine={engine} kitId={null} />}
      </div>
    </article>
  );
}

function InstalledCard({
  kit,
  index,
  engine,
}: {
  kit: InstalledKit;
  index: number;
  engine: Engine;
}) {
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
    <article className={`kit-card ${inUse ? 'in-use' : ''}`} style={{ color: kitColour(index) }}>
      <Cover />
      <div className="kit-card-body">
        <h3>
          {kit.name}
          {inUse && <span className="tag">{t('sounds.inUse')}</span>}
          {kit.custom && <span className="tag quiet">{t('sounds.diskTag')}</span>}
        </h3>
        <div className="kit-meta" title={kit.custom ? kit.path : undefined}>
          {kit.custom
            ? t('sounds.fromDisk', { path: kit.path })
            : `${kit.author} · ${kit.license} · ${size(kit.diskBytes)}`}
        </div>
        <div className="kit-actions">
          {kit.programs.length > 0 ? (
            <label className="field">
              <span className="label">{t('sounds.program')}</span>
              <select
                className="pick"
                value={program}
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
            </label>
          ) : (
            <span className="warning">{t('sounds.noProgram')}</span>
          )}
          <button
            type="button"
            className={inUse ? 'toggle-button on' : 'toggle-button'}
            disabled={inUse || !program}
            onClick={() => void chooseKit(kit.id, program)}
          >
            {inUse ? t('sounds.inUse') : t('sounds.use')}
          </button>
          <button
            type="button"
            className="text-button"
            title={
              kit.custom
                ? t('sounds.forgetQuestion', { name: kit.name })
                : t('sounds.deleteQuestion', { name: kit.name, size: size(kit.diskBytes) })
            }
            onClick={() => void remove()}
          >
            {!kit.custom && <Icon name="trash" />}
            {kit.custom ? t('sounds.forget') : t('sounds.delete')}
          </button>
        </div>
        {inUse && <KitStatus engine={engine} kitId={kit.id} />}
      </div>
    </article>
  );
}

function DownloadLine({ progress }: { progress: DownloadProgress }) {
  const { t, locale } = useI18n();
  const size = useSize();
  const percent = new Intl.NumberFormat(locale, { style: 'percent' });
  switch (progress.state) {
    case 'downloading': {
      const value = progress.total ? progress.received / progress.total : null;
      return (
        <>
          <Progress value={value} />
          <span className="progress-line" role="status">
            {t('sounds.downloading', {
              received: size(progress.received),
              total: progress.total ? size(progress.total) : '?',
            })}
            <span className="spacer" />
            {value !== null && <b>{percent.format(Math.floor(value * 100) / 100)}</b>}
          </span>
        </>
      );
    }
    case 'extracting':
      return (
        <>
          <Progress value={progress.total ? progress.done / progress.total : null} loading />
          <span className="progress-line" role="status">
            {t('sounds.extracting')}
          </span>
        </>
      );
    case 'failed':
      return (
        <p className="note bad" role="alert">
          {t('sounds.downloadFailed', { error: progress.error })}
        </p>
      );
    default:
      return null;
  }
}

function CatalogCard({ kit, index }: { kit: CatalogKit; index: number }) {
  const { t } = useI18n();
  const size = useSize();
  const progress = useSounds((s) => s.downloads[kit.id]);
  const running = useSounds((s) => s.list?.downloading.includes(kit.id) ?? false);

  const download = async () => {
    soundStore.getState().setDownload(kit.id, { state: 'downloading', received: 0, total: null });
    try {
      await downloadKit(kit.id);
    } catch (e) {
      soundStore.getState().setDownload(kit.id, { state: 'failed', error: errorText(e) });
    }
  };

  return (
    <article className="kit-card" style={{ color: kitColour(index) }}>
      <Cover />
      <div className="kit-card-body">
        <h3>{kit.name}</h3>
        <div className="kit-meta">
          {t('sounds.catalogLine', {
            author: kit.author,
            license: kit.license,
            size: size(kit.approxBytes),
          })}
        </div>
        <div className="kit-source">{kit.homepage}</div>
        {progress && <DownloadLine progress={progress} />}
        <div className="kit-actions">
          {running ? (
            <button
              type="button"
              className="toggle-button"
              onClick={() => void cancelDownload(kit.id)}
            >
              {t('sounds.cancel')}
            </button>
          ) : (
            <button type="button" className="primary-button" onClick={() => void download()}>
              <Icon name={progress?.state === 'failed' ? 'retry' : 'download'} />
              {progress?.state === 'failed'
                ? t('sounds.retry')
                : t('sounds.downloadButton', { size: size(kit.approxBytes) })}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

/** Space taken by the kits, kit by kit, and by the downloads in progress. */
function DiskUsage({ installed }: { installed: readonly InstalledKit[] }) {
  const { t } = useI18n();
  const size = useSize();
  const downloads = useSounds((s) => s.downloads);
  const downloaded = installed
    .map((kit, index) => ({ kit, index }))
    .filter(({ kit }) => !kit.custom && kit.diskBytes > 0);
  const used = downloaded.reduce((sum, { kit }) => sum + kit.diskBytes, 0);
  const receiving = Object.values(downloads).reduce(
    (sum, p) => sum + (p.state === 'downloading' ? p.received : 0),
    0,
  );
  const total = used + receiving;
  if (total === 0) return null;
  return (
    <div className="disk-usage" title={t('sounds.diskHint')}>
      <span className="label">{t('sounds.diskLabel')}</span>
      <div className="disk-bar" aria-hidden="true">
        {downloaded.map(({ kit, index }) => (
          <i
            key={kit.id}
            style={{ width: `${(kit.diskBytes / total) * 100}%`, background: kitColour(index) }}
          />
        ))}
        {receiving > 0 && (
          <i className="receiving" style={{ width: `${(receiving / total) * 100}%` }} />
        )}
      </div>
      <span>
        {t('sounds.diskUsed', { size: size(used) })}
        {receiving > 0 && ` · ${t('sounds.diskReceiving', { size: size(receiving) })}`}
      </span>
    </div>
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
  const native = engine instanceof RustEngine;

  useEffect(() => {
    if (native) void refreshKits();
  }, [native]);

  const installed = list?.installed ?? [];
  const installedIds = new Set(installed.map((k) => k.id));
  const available = list?.catalog.filter((k) => !installedIds.has(k.id)) ?? [];
  const onDisk = installed.reduce((sum, k) => sum + (k.custom ? 0 : k.diskBytes), 0);
  // The kit in use comes first.
  const inUseIndex = installed.findIndex((k) => choice.kind === 'kit' && choice.id === k.id);
  const ordered = installed.map((kit, index) => ({ kit, index }));
  const builtInUse = choice.kind === 'builtIn' || inUseIndex < 0;

  const addFromDisk = async () => {
    try {
      const kit = await addKitFromDisk(t('sounds.sfzType'));
      if (kit) await refreshKits();
    } catch (e) {
      await showError(t('sounds.title'), errorText(e));
    }
  };

  return (
    <Window
      id="sounds"
      className="sounds-window"
      title={t('sounds.title')}
      intro={t('sounds.intro')}
      onClose={onClose}
      footer={
        <>
          {native && (
            <button type="button" className="toggle-button" onClick={() => void addFromDisk()}>
              <Icon name="folder" />
              {t('sounds.addFromDisk')}
            </button>
          )}
          <p className="hint">{t('sounds.downloadHint')}</p>
          <div className="spacer" />
          <button type="button" className="primary-button" onClick={onClose} autoFocus>
            {t('mapping.close')}
          </button>
        </>
      }
    >
      <div className="win-columns">
        <div className="win-column">
          <h3 className="column-title">
            {t('sounds.onComputer')}
            {onDisk > 0 && <small>{t('sounds.onDisk', { size: size(onDisk) })}</small>}
          </h3>
          {ordered
            .filter(({ index }) => index === inUseIndex)
            .map(({ kit, index }) => (
              <InstalledCard key={kit.id} kit={kit} index={index} engine={engine} />
            ))}
          <BuiltInCard engine={engine} inUse={builtInUse} />
          {ordered
            .filter(({ index }) => index !== inUseIndex)
            .map(({ kit, index }) => (
              <InstalledCard key={kit.id} kit={kit} index={index} engine={engine} />
            ))}
          <div className="spacer" />
          <DiskUsage installed={installed} />
        </div>

        <div className="win-column alt">
          <h3 className="column-title">
            {t('sounds.download')}
            <small>{t('sounds.freeKits')}</small>
          </h3>
          {!native ? (
            <p className="hint">{t('sounds.desktopOnly')}</p>
          ) : available.length === 0 ? (
            <p className="hint">{list ? t('sounds.allInstalled') : t('sounds.listing')}</p>
          ) : (
            available.map((kit, i) => (
              <CatalogCard key={kit.id} kit={kit} index={installed.length + i} />
            ))
          )}
        </div>
      </div>
    </Window>
  );
}
