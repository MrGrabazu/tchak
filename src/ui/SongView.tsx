import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Engine } from '../engine/types';
import { useI18n } from '../i18n/context';
import {
  REPEAT_RANGE,
  ticksPerBar,
  type KitElement,
  type Pattern,
  type VelocityMap,
} from '../model';
import { currentPattern, songSequence } from '../store/appStore';
import { useApp, useAppStore } from '../store/context';
import { Stepper } from './controls';
import { Icon } from './Icon';
import {
  SUMMARY_FAMILIES,
  barsBefore,
  barsLabel,
  formatDuration,
  patternColour,
  patternSummary,
} from './labels';
import { placeSections, songTotal, useSongDrop } from './SongTimeline';

/** Most time slots drawn per repeat of a block. */
const MINI_COLUMNS = 64;

/** One repeat of a pattern, drawn small: one lane per colour family. */
const PatternMini = memo(function PatternMini({
  pattern,
  kit,
  velocities,
}: {
  pattern: Pattern;
  kit: readonly KitElement[];
  velocities: VelocityMap;
}) {
  const columns = Math.min(MINI_COLUMNS, pattern.bars * 16);
  const lanes = useMemo(
    () => patternSummary(pattern, kit, velocities, columns),
    [pattern, kit, velocities, columns],
  );
  return (
    <>
      {lanes.flatMap((lane, row) =>
        lane.flatMap((level, column) =>
          level === 0
            ? []
            : [
                <u
                  key={`${row}:${column}`}
                  className={`l${level} f-${SUMMARY_FAMILIES[row]}`}
                  style={
                    {
                      left: `${(column / columns) * 100}%`,
                      top: `${8 + row * 18}%`,
                      width: `max(2px, calc(${100 / columns}% - 1px))`,
                    } as CSSProperties
                  }
                />,
              ],
        ),
      )}
    </>
  );
});

/**
 * The song, large: blocks to scale with a small drawing of each repeat, bar numbers and
 * times, the loop, the block being played, and an inspector for the selected block.
 */
export function SongView({ engine, onCollapse }: { engine: Engine; onCollapse: () => void }) {
  const { t } = useI18n();
  const store = useAppStore();
  const song = useApp((s) => s.history.present.song);
  const patterns = useApp((s) => s.history.present.patterns);
  const kit = useApp((s) => s.history.present.kit);
  const velocities = useApp((s) => s.history.present.velocities);
  const tempo = useApp((s) => s.history.present.tempo);
  const playMode = useApp((s) => s.playMode);
  const songLoop = useApp((s) => s.songLoop);
  const currentId = useApp((s) => currentPattern(s).id);
  const actions = useApp((s) => s);
  const placed = useMemo(() => placeSections(song, patterns, tempo), [song, patterns, tempo]);
  const totalBars = (placed.at(-1)?.startBar ?? 0) + (placed.at(-1)?.bars ?? 0);
  const { dropIndex, dropHandlers, dragSource, onDragLeave } = useSongDrop(song.length);

  const [selectedChoice, setSelected] = useState(0);
  const selectedIndex = Math.min(selectedChoice, song.length - 1);
  const selected = placed.find((p) => p.index === selectedIndex) ?? null;
  const [follow, setFollow] = useState(true);
  /** Block and repeat being played ("section:repeat"), or null. */
  const [now, setNow] = useState<string | null>(null);

  // Playback: the playhead is moved in the DOM on every frame; React only hears about a new
  // block or repeat.
  const playhead = useRef<HTMLDivElement>(null);
  const followRef = useRef(follow);
  useEffect(() => {
    followRef.current = follow;
  }, [follow]);
  useEffect(() => {
    let songOf = store.getState().history.present;
    let sequence = songSequence(songOf);
    return engine.onPosition((pos) => {
      const s = store.getState();
      const element = playhead.current;
      if (!pos || s.playMode !== 'song' || s.take) {
        element?.classList.remove('visible');
        setNow(null);
        return;
      }
      if (songOf !== s.history.present) {
        songOf = s.history.present;
        sequence = songSequence(songOf);
      }
      const item = sequence[pos.sectionIndex];
      if (!item) return;
      const total = sequence.reduce((sum, x) => sum + x.pattern.bars * x.repeat, 0);
      const bar =
        barsBefore(sequence, pos.sectionIndex, pos.repeatIndex) +
        pos.patternTick / ticksPerBar(item.pattern.timeSignature);
      if (element && total > 0) {
        element.style.left = `${Math.min(100, (bar / total) * 100).toFixed(3)}%`;
        element.classList.add('visible');
      }
      setNow(`${pos.sectionIndex}:${pos.repeatIndex}`);
      if (followRef.current) setSelected(pos.sectionIndex);
    });
  }, [engine, store]);

  const nowSection = now === null ? -1 : Number(now.split(':')[0]);
  const nowRepeat = now === null ? -1 : Number(now.split(':')[1]);

  const edit = (pattern: Pattern) => {
    actions.selectPattern(pattern.id);
    onCollapse();
  };

  return (
    <main className="editor song-view">
      <div className="song-view-header">
        <h1>{t('song.title')}</h1>
        {placed.length > 0 && <span className="song-length">{songTotal(placed, t)}</span>}
        <span className="hint">{t('song.hint')}</span>
        <div className="spacer" />
        <button className="text-button" onClick={onCollapse}>
          <Icon name="collapse" size={14} />
          {t('song.collapse')}
        </button>
      </div>

      <div className="arrangement">
        <div className="arrangement-row">
          <div className="song-track">
            {songLoop && playMode === 'song' && placed.length > 0 && (
              <div className="song-loop" title={t('transport.loop')} />
            )}
            <div className="song-ruler">
              {placed.map((p) => (
                <span
                  key={p.index}
                  style={{ left: `${totalBars ? (p.startBar / totalBars) * 100 : 0}%` }}
                >
                  {p.startBar + 1}
                  <small>{formatDuration(p.startSeconds)}</small>
                </span>
              ))}
            </div>
            <div className="big-blocks" {...dropHandlers(song.length)} onDragLeave={onDragLeave}>
              {song.length === 0 && <p className="song-empty">{t('song.empty')}</p>}
              {placed.map(({ index, section, pattern, patternIndex, bars }) => (
                <div
                  key={`${index}-${section.patternId}`}
                  className={[
                    'big-block',
                    index === selectedIndex ? 'selected' : '',
                    index === nowSection ? 'now' : '',
                    dropIndex === index ? 'drop-before' : '',
                  ].join(' ')}
                  style={{ '--pc': patternColour(patternIndex), flexGrow: bars } as CSSProperties}
                  {...dragSource(index)}
                  {...dropHandlers(index)}
                  onClick={() => {
                    setSelected(index);
                    setFollow(false);
                  }}
                  onDoubleClick={() => edit(pattern)}
                >
                  <header>
                    <span>{pattern.name}</span>
                    {section.repeat > 1 && <em>×{section.repeat}</em>}
                    <button
                      title={t('song.remove')}
                      aria-label={t('song.remove')}
                      onClick={(e) => {
                        e.stopPropagation();
                        actions.removeSection(index);
                      }}
                    >
                      <Icon name="close" size={12} />
                    </button>
                  </header>
                  <div className="repeats">
                    {Array.from({ length: section.repeat }, (_, r) => (
                      <div
                        key={r}
                        className={`repeat-mini ${index === nowSection && r === nowRepeat ? 'now' : ''}`}
                        data-n={section.repeat > 1 ? r + 1 : ''}
                      >
                        <PatternMini pattern={pattern} kit={kit} velocities={velocities} />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div ref={playhead} className="song-playhead" aria-hidden="true" />
          </div>
          <button
            className={`song-add ${dropIndex === song.length ? 'drop-before' : ''}`}
            onClick={() => actions.addSection(currentId)}
            {...dropHandlers(song.length)}
            title={t('patterns.addToSong')}
            aria-label={t('patterns.addToSong')}
          >
            <Icon name="plus" />
          </button>
        </div>
      </div>

      {selected && (
        <div
          className="song-inspector"
          style={{ '--pc': patternColour(selected.patternIndex) } as CSSProperties}
        >
          <h2>{selected.pattern.name}</h2>
          <span className="song-length">
            {barsLabel(selected.pattern.bars, t)} · {formatDuration(selected.seconds)}
          </span>
          <span className="separator" />
          <span className="label">{t('song.repeat')}</span>
          <Stepper
            label={t('song.repeat')}
            value={selected.section.repeat}
            min={REPEAT_RANGE.min}
            max={REPEAT_RANGE.max}
            onChange={(repeat) => actions.setSectionRepeat(selected.index, repeat)}
          />
          <button className="text-button" onClick={() => actions.removeSection(selected.index)}>
            <Icon name="close" />
            {t('song.remove')}
          </button>
          <div className="spacer" />
          <button
            className={`toggle-button ${follow ? 'on' : ''}`}
            aria-pressed={follow}
            title={t('song.followHint')}
            onClick={() => setFollow(!follow)}
          >
            {t('song.follow')}
          </button>
          <button className="toggle-button" onClick={() => edit(selected.pattern)}>
            <Icon name="step" />
            {t('song.edit')}
          </button>
        </div>
      )}
    </main>
  );
}
