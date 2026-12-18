import { useEffect, useState, type CSSProperties, type DragEvent } from 'react';
import type { Engine } from '../engine/types';
import { useI18n } from '../i18n/context';
import { REPEAT_RANGE } from '../model';
import { currentPattern } from '../store/appStore';
import { useApp } from '../store/context';
import { Icon } from './Icon';
import { DRAG, barsLabel, patternColour } from './labels';

export function SongTimeline({ engine }: { engine: Engine }) {
  const { t } = useI18n();
  const song = useApp((s) => s.history.present.song);
  const patterns = useApp((s) => s.history.present.patterns);
  const currentId = useApp((s) => currentPattern(s).id);
  const playMode = useApp((s) => s.playMode);
  const actions = useApp((s) => s);

  const [playingSection, setPlayingSection] = useState<number | null>(null);
  useEffect(
    () => engine.onPosition((pos) => setPlayingSection(pos ? pos.sectionIndex : null)),
    [engine],
  );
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
      actions.addSection(patternId, index);
      return;
    }
    const from = Number(e.dataTransfer.getData(DRAG.section));
    if (!Number.isInteger(from)) return;
    // Removing the block first shifts the blocks after it one place to the left.
    const to = Math.min(from < index ? index - 1 : index, song.length - 1);
    actions.moveSection(from, to);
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

  return (
    <section className="song">
      <div className="song-header">
        <h2>{t('song.title')}</h2>
        {song.length > 0 && (
          <span className="song-length">
            {barsLabel(
              song.reduce(
                (sum, s) =>
                  sum + (patterns.find((p) => p.id === s.patternId)?.bars ?? 0) * s.repeat,
                0,
              ),
              t,
            )}
          </span>
        )}
        <span className="hint">{t('song.hint')}</span>
      </div>
      <div
        className="song-blocks"
        {...dropHandlers(song.length)}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropIndex(null);
        }}
      >
        {song.length === 0 && <p className="song-empty">{t('song.empty')}</p>}
        {song.map((section, index) => {
          const patternIndex = patterns.findIndex((p) => p.id === section.patternId);
          const pattern = patterns[patternIndex];
          if (!pattern) return null;
          const bars = pattern.bars * section.repeat;
          return (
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
                  flexBasis: `${Math.min(320, 70 + bars * 12)}px`,
                } as CSSProperties
              }
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(DRAG.section, String(index));
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragEnd={() => setDropIndex(null)}
              onDoubleClick={() => actions.selectPattern(pattern.id)}
              {...dropHandlers(index)}
            >
              <div className="block-top">
                <b>{pattern.name}</b>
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
                <span className="block-info">{barsLabel(bars, t)}</span>
              </div>
            </div>
          );
        })}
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
