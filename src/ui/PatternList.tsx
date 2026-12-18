import { memo, useCallback, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useI18n } from '../i18n/context';
import {
  GROOVES,
  uniquePatternName,
  type KitElement,
  type Pattern,
  type VelocityMap,
} from '../model';
import { currentPattern } from '../store/appStore';
import { useApp } from '../store/context';
import { ContextMenu } from './ContextMenu';
import { Icon } from './Icon';
import { DRAG, patternColour, patternInfo, patternSummary } from './labels';

export function RenameInput({
  initial,
  onDone,
}: {
  initial: string;
  onDone: (name: string | null) => void;
}) {
  const [value, setValue] = useState(initial);
  const done = useRef(false);
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(name);
  };
  return (
    <input
      className="rename-input"
      autoFocus
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={() => finish(value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(value);
        if (e.key === 'Escape') finish(null);
      }}
      onClick={(e) => e.stopPropagation()}
    />
  );
}

/** Columns of a pattern thumbnail (one per sixteenth of a 4/4 bar). */
const THUMB_COLUMNS = 16;

/** Dot-matrix summary of a pattern: one lane per colour family, strongest hit per slot. */
export const PatternThumb = memo(function PatternThumb({
  pattern,
  kit,
  velocities,
  columns = THUMB_COLUMNS,
}: {
  pattern: Pattern;
  kit: readonly KitElement[];
  velocities: VelocityMap;
  columns?: number;
}) {
  const lanes = useMemo(
    () => patternSummary(pattern, kit, velocities, columns),
    [pattern, kit, velocities, columns],
  );
  return (
    <span
      className="pattern-thumb"
      aria-hidden="true"
      style={{ gridTemplateColumns: `repeat(${columns}, 3px)` }}
    >
      {lanes.flatMap((lane, row) =>
        lane.map((level, column) => (
          <s key={`${row}:${column}`} className={level ? `l${level}` : undefined} />
        )),
      )}
    </span>
  );
});

export function PatternList() {
  const { t } = useI18n();
  const project = useApp((s) => s.history.present);
  const currentId = useApp((s) => currentPattern(s).id);
  const actions = useApp((s) => s);
  const [editing, setEditing] = useState<string | null>(null);
  const [grooveMenu, setGrooveMenu] = useState<{ x: number; y: number } | null>(null);
  const grooveButton = useRef<HTMLButtonElement>(null);
  const closeGrooveMenu = useCallback(() => setGrooveMenu(null), []);
  const canDelete = project.patterns.length > 1;

  const addPattern = () =>
    actions.addPattern(uniquePatternName(project, (n) => t('defaults.newPattern', { n })));

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <h2>{t('patterns.title')}</h2>
        <div className="sidebar-buttons">
          <button
            ref={grooveButton}
            className="icon-button flat"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              setGrooveMenu(grooveMenu ? null : { x: rect.left, y: rect.bottom + 4 });
            }}
            title={t('grooves.menu')}
            aria-label={t('grooves.menu')}
            aria-haspopup="menu"
          >
            <Icon name="note" />
          </button>
          <button
            className="icon-button flat"
            onClick={addPattern}
            title={t('patterns.add')}
            aria-label={t('patterns.add')}
          >
            <Icon name="plus" />
          </button>
        </div>
      </div>
      {grooveMenu && (
        <ContextMenu
          x={grooveMenu.x}
          y={grooveMenu.y}
          opener={grooveButton}
          onClose={closeGrooveMenu}
          items={GROOVES.map((g) => ({
            label: `${t(`grooves.${g.id}`)} · ${g.timeSignature[0]}/${g.timeSignature[1]}`,
            onSelect: () => actions.addGroovePattern(g.id, t(`grooves.${g.id}`)),
          }))}
        />
      )}

      <ul className="pattern-list">
        {project.patterns.map((p, index) => (
          <li
            key={p.id}
            className={p.id === currentId ? 'on' : ''}
            style={{ '--pc': patternColour(index) } as CSSProperties}
            draggable={editing !== p.id}
            onDragStart={(e) => {
              e.dataTransfer.setData(DRAG.pattern, p.id);
              e.dataTransfer.effectAllowed = 'copy';
            }}
            onClick={() => actions.selectPattern(p.id)}
            onDoubleClick={() => setEditing(p.id)}
            title={t('patterns.rename')}
          >
            <div className="pattern-text">
              {editing === p.id ? (
                <RenameInput
                  initial={p.name}
                  onDone={(name) => {
                    if (name !== null) actions.renamePattern(p.id, name);
                    setEditing(null);
                  }}
                />
              ) : (
                <span className="pattern-name">{p.name}</span>
              )}
              <span className="pattern-info">{patternInfo(p, t)}</span>
            </div>
            <PatternThumb pattern={p} kit={project.kit} velocities={project.velocities} />
            <div className="pattern-actions" onDoubleClick={(e) => e.stopPropagation()}>
              <button
                title={t('patterns.addToSong')}
                aria-label={t('patterns.addToSong')}
                onClick={(e) => {
                  e.stopPropagation();
                  actions.addSection(p.id);
                }}
              >
                <Icon name="toSong" />
              </button>
              <button
                title={t('patterns.duplicate')}
                aria-label={t('patterns.duplicate')}
                onClick={(e) => {
                  e.stopPropagation();
                  actions.duplicatePattern(p.id, t('defaults.copyName', { name: p.name }));
                }}
              >
                <Icon name="duplicate" />
              </button>
              <button
                title={canDelete ? t('patterns.delete') : t('patterns.lastOne')}
                aria-label={t('patterns.delete')}
                disabled={!canDelete}
                onClick={(e) => {
                  e.stopPropagation();
                  actions.deletePattern(p.id);
                }}
              >
                <Icon name="trash" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </aside>
  );
}
