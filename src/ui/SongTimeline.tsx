import { useEffect, useState, type CSSProperties, type DragEvent } from 'react';
import type { Engine } from '../engine/types';
import { useI18n } from '../i18n/context';
import { REPEAT_RANGE, type Pattern, type SongSection } from '../model';
import { currentPattern } from '../store/appStore';
import { useApp } from '../store/context';
import { Icon } from './Icon';
import { DRAG, barsLabel, formatDuration, patternColour, patternSeconds } from './labels';

/** A song block with where it starts (bars and seconds from the start of the song). */
export interface PlacedSection {
  index: number;
  section: SongSection;
  pattern: Pattern;
  patternIndex: number;
  startBar: number;
  startSeconds: number;
  /** Bars of the block, repeats included. */
  bars: number;
  seconds: number;
}

/** The song's blocks laid end to end (sections whose pattern is gone are skipped). */
export function placeSections(
  song: readonly SongSection[],
  patterns: readonly Pattern[],
  tempo: number,
): PlacedSection[] {
  const placed: PlacedSection[] = [];
  let startBar = 0;
  let startSeconds = 0;
  song.forEach((section, index) => {
    const patternIndex = patterns.findIndex((p) => p.id === section.patternId);
    const pattern = patterns[patternIndex];
    if (!pattern) return;
    const bars = pattern.bars * section.repeat;
    const seconds = patternSeconds(pattern, tempo) * section.repeat;
    placed.push({ index, section, pattern, patternIndex, startBar, startSeconds, bars, seconds });
    startBar += bars;
    startSeconds += seconds;
  });
  return placed;
}

/** Drag and drop of song blocks (move) and of patterns from the list (insert). */
export function useSongDrop(songLength: number) {
  const moveSection = useApp((s) => s.moveSection);
  const addSection = useApp((s) => s.addSection);
  const [dropIndex, setDropIndex] = useState<number | null>(null);

  const accepts = (e: DragEvent) =>
    e.dataTransfer.types.includes(DRAG.section) || e.dataTransfer.types.includes(DRAG.pattern);

  /** Drops a dragged block (move) or a pattern from the list (insert) before `index`. */
  const onDrop = (e: DragEvent, index: number) => {
    e.preventDefault();
    e.stopPropagation();
    setDropIndex(null);
    const patternId = e.dataTransfer.getData(DRAG.pattern);
    if (patternId) {
      addSection(patternId, index);
      return;
    }
    const from = Number(e.dataTransfer.getData(DRAG.section));
    if (!Number.isInteger(from)) return;
    // Removing the block first shifts the blocks after it one place to the left.
    const to = Math.min(from < index ? index - 1 : index, songLength - 1);
    moveSection(from, to);
  };

  const dropHandlers = (index: number) => ({
    onDragOver: (e: DragEvent) => {
      if (!accepts(e)) return;
      e.preventDefault();
      e.stopPropagation();
      setDropIndex(index);
    },
    onDrop: (e: DragEvent) => onDrop(e, index),
  });

  const dragSource = (index: number) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.setData(DRAG.section, String(index));
      e.dataTransfer.effectAllowed = 'move';
    },
    onDragEnd: () => setDropIndex(null),
  });

  const onDragLeave = (e: DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropIndex(null);
  };

  return { dropIndex, dropHandlers, dragSource, onDragLeave };
}

/** "12 bars · 0:30" for the whole song. */
export function songTotal(placed: readonly PlacedSection[], t: ReturnType<typeof useI18n>['t']) {
  const last = placed.at(-1);
  const bars = last ? last.startBar + last.bars : 0;
  const seconds = last ? last.startSeconds + last.seconds : 0;
  return `${barsLabel(bars, t)} · ${formatDuration(seconds)}`;
}

/** The song strip under the editor: blocks as wide as they last. */
export function SongTimeline({ engine, onExpand }: { engine: Engine; onExpand: () => void }) {
  const { t } = useI18n();
  const song = useApp((s) => s.history.present.song);
  const patterns = useApp((s) => s.history.present.patterns);
  const tempo = useApp((s) => s.history.present.tempo);
  const currentId = useApp((s) => currentPattern(s).id);
  const playMode = useApp((s) => s.playMode);
  const actions = useApp((s) => s);
  const placed = placeSections(song, patterns, tempo);
  const { dropIndex, dropHandlers, dragSource, onDragLeave } = useSongDrop(song.length);

  const [playingSection, setPlayingSection] = useState<number | null>(null);
  useEffect(
    () => engine.onPosition((pos) => setPlayingSection(pos ? pos.sectionIndex : null)),
    [engine],
  );

  return (
    <section className="song">
      <div className="song-header">
        <h2>{t('song.title')}</h2>
        {placed.length > 0 && <span className="song-length">{songTotal(placed, t)}</span>}
        <span className="hint">{t('song.hint')}</span>
        <div className="spacer" />
        <button className="text-button" onClick={onExpand} title={t('song.expandHint')}>
          <Icon name="expand" size={14} />
          {t('song.expand')}
        </button>
      </div>
      <div className="song-blocks" {...dropHandlers(song.length)} onDragLeave={onDragLeave}>
        {song.length === 0 && <p className="song-empty">{t('song.empty')}</p>}
        {placed.map(({ index, section, pattern, patternIndex, startBar, startSeconds, bars }) => (
          <div
            key={`${index}-${section.patternId}`}
            className={[
              'song-block',
              pattern.id === currentId ? 'current' : '',
              playMode === 'song' && playingSection === index ? 'playing' : '',
              dropIndex === index ? 'drop-before' : '',
            ].join(' ')}
            style={
              {
                '--pc': patternColour(patternIndex),
                '--n': section.repeat,
                flexGrow: bars,
              } as CSSProperties
            }
            title={t('song.blockStart', { bar: startBar + 1, time: formatDuration(startSeconds) })}
            {...dragSource(index)}
            onDoubleClick={() => actions.selectPattern(pattern.id)}
            {...dropHandlers(index)}
          >
            <div className="block-top">
              <b>{pattern.name}</b>
              {section.repeat > 1 && <em className="block-times">×{section.repeat}</em>}
              <button
                className="block-remove"
                title={t('song.remove')}
                aria-label={t('song.remove')}
                onClick={() => actions.removeSection(index)}
              >
                <Icon name="close" size={12} />
              </button>
            </div>
            <div className="block-bottom" onDoubleClick={(e) => e.stopPropagation()}>
              <span className="repeat" title={t('song.repeat')}>
                <button
                  disabled={section.repeat <= REPEAT_RANGE.min}
                  onClick={() => actions.setSectionRepeat(index, section.repeat - 1)}
                  aria-label="−"
                >
                  −
                </button>
                ×{section.repeat}
                <button
                  disabled={section.repeat >= REPEAT_RANGE.max}
                  onClick={() => actions.setSectionRepeat(index, section.repeat + 1)}
                  aria-label="+"
                >
                  +
                </button>
              </span>
              <span className="block-info">
                {t('song.barShort', { bar: startBar + 1 })} · {formatDuration(startSeconds)}
              </span>
            </div>
          </div>
        ))}
        <button
          className={`song-add ${dropIndex === song.length ? 'drop-before' : ''}`}
          onClick={() => actions.addSection(currentId)}
          title={t('patterns.addToSong')}
          aria-label={t('patterns.addToSong')}
        >
          <Icon name="plus" />
        </button>
      </div>
    </section>
  );
}
