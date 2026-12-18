import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useStore } from 'zustand';
import { RustEngine } from '../engine/rustEngine';
import type { Engine } from '../engine/types';
import { useI18n } from '../i18n/context';
import { notesForElement } from '../input/midiMap';
import type { KitElement } from '../model';
import { useApp } from '../store/context';
import { midiStore, type MidiState } from '../store/midiStore';
import { Icon } from './Icon';
import { elementFamily, elementName, velocityZones } from './labels';
import { round1, useEngineStatus } from './useEngineStatus';
import { openMidiDevice, refreshMidiDevices } from './useMidiDrums';
import { Window } from './Window';

const useMidi = <T,>(selector: (s: MidiState) => T) => useStore(midiStore, selector);

/** Hits remembered by the monitor. */
const HISTORY = 8;
/** How long a pad stays lit at full strength, in milliseconds (then it fades). */
const PAD_LIT = 90;

type Hit = NonNullable<MidiState['lastHit']> & { at: number };

type PadShape =
  | { kind: 'circle'; cx: number; cy: number; r: number }
  | { kind: 'rect'; x: number; y: number; width: number; height: number };

type PadLabel =
  'crash' | 'ride' | 'kick' | 'tom_high' | 'tom_mid' | 'tom_floor' | 'snare' | 'hihat' | 'pedal';

/** The kit seen from the drummer's seat (built-in elements), back to front. */
const PADS: { id: string; shape: PadShape; label?: PadLabel; at?: [number, number] }[] = [
  {
    id: 'crash',
    shape: { kind: 'circle', cx: 120, cy: 92, r: 50 },
    label: 'crash',
    at: [120, 118],
  },
  { id: 'ride', shape: { kind: 'circle', cx: 452, cy: 110, r: 58 }, label: 'ride', at: [452, 150] },
  { id: 'ride_bell', shape: { kind: 'circle', cx: 452, cy: 110, r: 16 } },
  {
    id: 'kick',
    shape: { kind: 'rect', x: 226, y: 34, width: 108, height: 72 },
    label: 'kick',
    at: [280, 74],
  },
  {
    id: 'tom_high',
    shape: { kind: 'circle', cx: 232, cy: 150, r: 34 },
    label: 'tom_high',
    at: [232, 154],
  },
  {
    id: 'tom_mid',
    shape: { kind: 'circle', cx: 322, cy: 150, r: 37 },
    label: 'tom_mid',
    at: [322, 154],
  },
  {
    id: 'tom_floor',
    shape: { kind: 'circle', cx: 408, cy: 226, r: 46 },
    label: 'tom_floor',
    at: [408, 230],
  },
  { id: 'rimshot', shape: { kind: 'circle', cx: 196, cy: 234, r: 46 } },
  {
    id: 'snare',
    shape: { kind: 'circle', cx: 196, cy: 234, r: 37 },
    label: 'snare',
    at: [196, 238],
  },
  { id: 'hh_open', shape: { kind: 'circle', cx: 78, cy: 206, r: 42 } },
  {
    id: 'hh_closed',
    shape: { kind: 'circle', cx: 78, cy: 206, r: 30 },
    label: 'hihat',
    at: [78, 210],
  },
  {
    id: 'hh_pedal',
    shape: { kind: 'rect', x: 20, y: 262, width: 34, height: 26 },
    label: 'pedal',
    at: [37, 279],
  },
];

function Shape({ shape, className }: { shape: PadShape; className: string }) {
  return shape.kind === 'circle' ? (
    <circle className={className} cx={shape.cx} cy={shape.cy} r={shape.r} />
  ) : (
    <rect
      className={className}
      x={shape.x}
      y={shape.y}
      width={shape.width}
      height={shape.height}
      rx={shape.width > 60 ? 14 : 6}
    />
  );
}

/** Top view of the kit: each pad lights up with the velocity of the hits it receives. */
function KitView({
  engine,
  kit,
  lit,
  learning,
}: {
  engine: Engine;
  kit: readonly KitElement[];
  lit: Hit | null;
  learning: string | null;
}) {
  const { t } = useI18n();
  const learned = learning ? kit.find((e) => e.id === learning) : undefined;
  return (
    <div className="kit-stage">
      <span className="label kit-stage-caption">
        {learned
          ? t('midi.learningPad', { element: elementName(learned, t) })
          : t('midi.strikeAPad')}
      </span>
      <span className="label kit-stage-side">{t('midi.drummerView')}</span>
      <svg viewBox="0 0 560 300" role="img" aria-label={t('midi.kitView')}>
        {PADS.map(({ id, shape, label, at }) => {
          const element = kit.find((e) => e.id === id);
          if (!element) return null;
          const hit = lit?.elementId === id;
          return (
            <g
              key={id}
              className={[
                'kit-pad',
                `f-${elementFamily(element)}`,
                hit ? 'hit' : '',
                learning === id ? 'learning' : '',
              ].join(' ')}
              style={hit ? ({ '--v': lit.velocity / 127 } as CSSProperties) : undefined}
              onPointerDown={() => engine.preview(id, 'normal')}
            >
              <title>{elementName(element, t)}</title>
              <Shape shape={shape} className="skin" />
              <Shape shape={shape} className="glow" />
              {label && at && (
                <text x={at[0]} y={at[1]}>
                  {t(`midi.pads.${label}`)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** The last hit, large: note, velocity on a gauge with the three levels, element. */
function LastHit({ hit, kit }: { hit: Hit | null; kit: readonly KitElement[] }) {
  const { t } = useI18n();
  const velocities = useApp((s) => s.history.present.velocities);
  const [low, high] = velocityZones(velocities);
  const element = hit?.elementId ? kit.find((e) => e.id === hit.elementId) : undefined;
  return (
    <div className="last-hit" aria-live="polite">
      <div>
        <span className="label">{t('midi.lastHitLabel')}</span>
        <b>{hit ? t('midi.noteNumber', { note: hit.note }) : '—'}</b>
      </div>
      <div>
        <span className="label">
          {t('midi.velocity')} <span className="last-hit-value">{hit?.velocity ?? ''}</span>
        </span>
        <div
          className="velocity-gauge"
          style={
            {
              '--low': `${low * 100}%`,
              '--high': `${high * 100}%`,
            } as CSSProperties
          }
        >
          <i key={hit?.at} style={{ width: `${((hit?.velocity ?? 0) / 127) * 100}%` }} />
        </div>
        <div className="velocity-zones" aria-hidden="true">
          <span style={{ width: `${low * 100}%` }}>{t('velocity.ghost')}</span>
          <span style={{ width: `${(high - low) * 100}%` }}>{t('velocity.normal')}</span>
          <span>{t('velocity.accent')}</span>
        </div>
      </div>
      <div className="last-hit-element">
        <span className="label">{t('mapping.element')}</span>
        <div className={element ? `f-${elementFamily(element)}` : ''}>
          {hit ? (element ? elementName(element, t) : t('midi.unassigned')) : '—'}
        </div>
      </div>
    </div>
  );
}

/** Pad to ear: the engine, the audio block, the output latency, and their sum. */
function LatencyChain({ engine }: { engine: Engine }) {
  const { t, locale } = useI18n();
  const status = useEngineStatus(engine);
  const ms = (x: number) =>
    t('midi.ms', { value: new Intl.NumberFormat(locale).format(round1(x)) });
  const native = engine instanceof RustEngine;
  const known = native && status && status.blockFrames > 0 ? status : null;
  const block = known ? (known.blockFrames / known.sampleRate) * 1000 : null;
  const output = known ? known.outputLatencyMs : null;
  return (
    <div className="latency-chain" title={t('midi.latencyHint')}>
      <div>
        <small>{t('midi.chainEngine')}</small>
        <b>{native ? t('midi.engineNative') : t('midi.engineWeb')}</b>
        <small>
          {engine instanceof RustEngine && known
            ? `${engine.info.device} · ${new Intl.NumberFormat(locale).format(known.sampleRate)} Hz`
            : t('midi.chainEngineHint')}
        </small>
      </div>
      <div>
        <small>{t('midi.chainBlock')}</small>
        <b>{block === null ? '—' : ms(block)}</b>
        <small>{t('midi.chainBlockHint')}</small>
      </div>
      <div>
        <small>{t('midi.chainOutput')}</small>
        <b>{output === null ? '—' : ms(output)}</b>
        <small>{t('midi.chainOutputHint')}</small>
      </div>
      <div className="total">
        <small>{t('midi.chainTotal')}</small>
        <b>{block === null || output === null ? '—' : `≈ ${ms(block + output)}`}</b>
        <small>{t('midi.chainTotalHint')}</small>
      </div>
    </div>
  );
}

/**
 * Electronic drum kit: choose the MIDI device, see what each pad sends, and teach Tchak the
 * pads it does not know (learn mode: click "Learn", then strike the pad).
 */
export function MidiDialog({ engine, onClose }: { engine: Engine; onClose: () => void }) {
  const { t } = useI18n();
  const kit = useApp((s) => s.history.present.kit);
  const device = useMidi((s) => s.device);
  const devices = useMidi((s) => s.devices);
  const status = useMidi((s) => s.status);
  const error = useMidi((s) => s.error);
  const learning = useMidi((s) => s.learning);
  const overrides = useMidi((s) => s.overrides);
  const midi = midiStore.getState();

  /** Last hits, newest first (kept while the window is open). */
  const [history, setHistory] = useState<Hit[]>([]);
  /** The hit lighting its pad, cleared shortly after (the pad then fades out). */
  const [lit, setLit] = useState<Hit | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    void refreshMidiDevices();
    const unsubscribe = midiStore.subscribe((s, previous) => {
      if (!s.lastHit || s.lastHit === previous.lastHit) return;
      const hit: Hit = { ...s.lastHit, at: performance.now() };
      setHistory((h) => [hit, ...h].slice(0, HISTORY));
      setLit(hit);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setLit(null), PAD_LIT);
    });
    return () => {
      unsubscribe();
      clearTimeout(timer.current);
      // Learning stops with the dialog.
      midiStore.getState().setLearning(null);
    };
  }, []);

  const last = history[0] ?? null;
  // A saved device that is not plugged in stays in the list, so it can be seen and changed.
  const choices = device && !devices.includes(device) ? [device, ...devices] : devices;

  return (
    <Window
      id="midi"
      className="midi-window"
      title={t('midi.title')}
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        if (learning) midi.setLearning(null);
        else onClose();
      }}
      header={
        <div className="midi-device">
          <span className="label">{t('midi.device')}</span>
          <select
            className="pick"
            value={device ?? ''}
            aria-label={t('midi.device')}
            onChange={(e) => void openMidiDevice(e.target.value || null)}
          >
            <option value="">{t('midi.none')}</option>
            {choices.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          <button type="button" className="text-button" onClick={() => void refreshMidiDevices()}>
            <Icon name="retry" />
            {t('midi.refresh')}
          </button>
          <span className={`midi-status ${status}`} role="status">
            <span className={`midi-dot ${status}`} aria-hidden="true" />
            {t(`midi.status.${status}`)}
          </span>
        </div>
      }
      footer={
        <>
          <LatencyChain engine={engine} />
          <button type="button" className="text-button" onClick={midi.resetAll}>
            {t('midi.reset')}
          </button>
          <button type="button" className="primary-button" onClick={onClose} autoFocus>
            {t('mapping.close')}
          </button>
        </>
      }
    >
      <div className="win-columns midi-columns">
        <div className="win-column alt">
          {status === 'error' && error && (
            <p className="warning" role="alert">
              {t('file.systemError', { error })}
            </p>
          )}
          {devices.length === 0 && <p className="hint">{t('midi.noDevice')}</p>}
          <KitView engine={engine} kit={kit} lit={lit} learning={learning} />
          <LastHit hit={last} kit={kit} />
          {history.length > 0 && (
            <ul className="hit-history" aria-label={t('midi.history')}>
              {history.map((hit) => {
                const element = hit.elementId ? kit.find((e) => e.id === hit.elementId) : undefined;
                return (
                  <li
                    key={hit.at}
                    className={element ? `f-${elementFamily(element)}` : ''}
                    style={{ '--v': hit.velocity / 127 } as CSSProperties}
                  >
                    <b>{hit.note}</b>
                    <span>{element ? elementName(element, t) : t('midi.unassigned')}</span>
                    <b>{hit.velocity}</b>
                    <s />
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="win-column">
          <div className="midi-map" role="table" aria-label={t('midi.notes')}>
            <div role="row" className="midi-map-head">
              <span role="columnheader" className="label">
                {t('mapping.element')}
              </span>
              <span role="columnheader" className="label">
                {t('midi.notes')}
              </span>
              <span role="columnheader" />
            </div>
            {kit.map((element) => (
              <div
                key={element.id}
                role="row"
                className={`midi-map-row f-${elementFamily(element)} ${
                  lit?.elementId === element.id ? 'hit' : ''
                }`}
              >
                <span role="cell" className="midi-map-name">
                  {elementName(element, t)}
                </span>
                <span role="cell" className="midi-notes">
                  {notesForElement(element.id, kit, overrides).map((note) => (
                    <button
                      key={note}
                      type="button"
                      className={[
                        'note-chip',
                        note in overrides ? 'learned' : '',
                        lit?.note === note ? 'hit' : '',
                      ].join(' ')}
                      title={t('midi.removeNote', { note })}
                      onClick={() => midi.setNote(note, null)}
                    >
                      {note}
                    </button>
                  ))}
                </span>
                <span role="cell">
                  <button
                    type="button"
                    className={`learn-button ${learning === element.id ? 'on' : ''}`}
                    aria-pressed={learning === element.id}
                    onClick={() => midi.setLearning(learning === element.id ? null : element.id)}
                  >
                    {learning === element.id ? t('midi.strike') : t('midi.learn')}
                  </button>
                </span>
              </div>
            ))}
          </div>
          <p className="hint">{t('midi.hint')}</p>
          <p className="hint">{t('midi.velocityHint')}</p>
        </div>
      </div>
    </Window>
  );
}
