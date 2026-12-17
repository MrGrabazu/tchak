import { useCallback, useEffect, useMemo, useState, type DragEvent, type MouseEvent } from 'react';
import { isAudible } from '../engine/schedule';
import type { Engine } from '../engine/types';
import { useI18n } from '../i18n/context';
import {
  beatTicks,
  gridCells,
  gridStep,
  patternGrouping,
  tickToCell,
  ticksPerBar,
  unitTicks,
  velocityLevel,
  type Hit,
  type Pattern,
} from '../model';
import { keyLabel } from '../input/keys';
import { barSelection, currentPattern, stepCell } from '../store/appStore';
import { useApp } from '../store/context';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { DRAG, elementName } from './labels';
import { onPad } from './padEvents';

interface ColumnInfo {
  /** Beat number shown in the header, if this cell starts a beat. */
  label: string;
  barStart: boolean;
  /** Start of a beat (x/4) or of a group (x/8): shaded. */
  accent: boolean;
  /** Bar the cell is in (0-based). */
  bar: number;
}

function columns(pattern: Pattern): ColumnInfo[] {
  const ts = pattern.timeSignature;
  const step = gridStep(pattern.gridDivision);
  const bar = ticksPerBar(ts);
  const beat = beatTicks(ts);

  const accentInBar = new Set<number>();
  if (ts[1] === 8) {
    let pos = 0;
    for (const g of patternGrouping(pattern)) {
      accentInBar.add(pos * unitTicks(ts));
      pos += g;
    }
  } else {
    for (let tick = 0; tick < bar; tick += beat) accentInBar.add(tick);
  }

  return Array.from({ length: gridCells(pattern) }, (_, cell) => {
    const inBar = (cell * step) % bar;
    return {
      label: inBar % beat === 0 ? String(inBar / beat + 1) : '',
      barStart: inBar === 0 && cell > 0,
      accent: accentInBar.has(inBar),
      bar: Math.floor((cell * step) / bar),
    };
  });
}

/** Hits by "element:cell". A hit exactly on the cell wins over an off-grid one. */
function hitsByCell(pattern: Pattern, cellCount: number): Map<string, Hit> {
  const map = new Map<string, Hit>();
  const step = gridStep(pattern.gridDivision);
  for (const hit of pattern.hits) {
    const cell = tickToCell(hit.tick, pattern.gridDivision);
    if (cell >= cellCount) continue;
    const key = `${hit.element}:${cell}`;
    const existing = map.get(key);
    if (!existing || (existing.tick !== cell * step && hit.tick === cell * step)) {
      map.set(key, hit);
    }
  }
  return map;
}

/** How long a row stays lit after a drum key, in milliseconds. */
const PAD_FLASH = 120;

export function Grid({
  engine,
  layout,
}: {
  engine: Engine;
  layout: ReadonlyMap<string, string> | null;
}) {
  const { t } = useI18n();
  const pattern = useApp(currentPattern);
  const kit = useApp((s) => s.history.present.kit);
  const velocities = useApp((s) => s.history.present.velocities);
  const muted = useApp((s) => s.muted);
  const solo = useApp((s) => s.solo);
  const stepMode = useApp((s) => s.stepMode);
  const cursor = useApp(stepCell);
  const actions = useApp((s) => s);
  const { clickCell } = actions;

  // Rows struck from the keyboard light up briefly.
  const [struck, setStruck] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const unsubscribe = onPad((id) => {
      setStruck((s) => new Set(s).add(id));
      clearTimeout(timers.get(id));
      timers.set(
        id,
        setTimeout(() => {
          setStruck((s) => {
            const next = new Set(s);
            next.delete(id);
            return next;
          });
        }, PAD_FLASH),
      );
    });
    return () => {
      unsubscribe();
      for (const timer of timers.values()) clearTimeout(timer);
    };
  }, []);

  const step = gridStep(pattern.gridDivision);
  const cols = useMemo(() => columns(pattern), [pattern]);
  /** Number of cells in each bar, for the bar ruler. */
  const barSpans = useMemo(() => {
    const spans: number[] = [];
    for (const c of cols) spans[c.bar] = (spans[c.bar] ?? 0) + 1;
    return spans;
  }, [cols]);
  const selectedFrom = useApp((s) => barSelection(s)?.from ?? -1);
  const selectedTo = useApp((s) => barSelection(s)?.to ?? -1);
  const isSelected = (bar: number) => bar >= selectedFrom && bar <= selectedTo;
  const hits = useMemo(() => hitsByCell(pattern, cols.length), [pattern, cols.length]);
  const rows = kit.filter((e) => e.visible);
  const hiddenCount = kit.length - rows.length;

  const [playCell, setPlayCell] = useState<number | null>(null);
  useEffect(
    () =>
      engine.onPosition((pos) =>
        setPlayCell(
          pos && pos.patternId === pattern.id ? Math.floor(pos.patternTick / step) : null,
        ),
      ),
    [engine, step, pattern.id],
  );

  const [menu, setMenu] = useState<{ x: number; y: number; elementId: string } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  /** Kit index of the visible row just above (-1) or below (+1) an element. */
  const neighbourIndex = (elementId: string, direction: -1 | 1): number => {
    const visibleIndex = rows.findIndex((e) => e.id === elementId);
    const neighbour = rows[visibleIndex + direction];
    return neighbour ? kit.indexOf(neighbour) : -1;
  };

  const menuItems = (elementId: string): MenuItem[] => {
    const index = kit.findIndex((e) => e.id === elementId);
    const up = neighbourIndex(elementId, -1);
    const down = neighbourIndex(elementId, 1);
    return [
      {
        label: t('rows.solo'),
        checked: solo.includes(elementId),
        onSelect: () => actions.toggleSolo(elementId),
      },
      {
        label: t('rows.mute'),
        checked: muted.includes(elementId),
        onSelect: () => actions.toggleMute(elementId),
      },
      { label: t('rows.hide'), onSelect: () => actions.hideElement(elementId) },
      {
        label: t('rows.moveUp'),
        disabled: up < 0,
        onSelect: () => actions.moveElement(index, up),
      },
      {
        label: t('rows.moveDown'),
        disabled: down < 0,
        onSelect: () => actions.moveElement(index, down),
      },
    ];
  };

  const onRowDrop = (e: DragEvent, targetId: string) => {
    e.preventDefault();
    setDropTarget(null);
    const from = Number(e.dataTransfer.getData(DRAG.row));
    const to = kit.findIndex((x) => x.id === targetId);
    if (Number.isInteger(from) && to >= 0) actions.moveElement(from, to);
  };

  const onCellDown = (e: MouseEvent, element: string, cell: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    if (stepMode) actions.setStepCursor(cell);
    const level = e.shiftKey ? 'accent' : e.altKey ? 'ghost' : undefined;
    const velocity = clickCell(element, cell, level);
    if (velocity !== null) engine.preview(element, velocity);
  };

  const cellClass = (cell: number) => {
    const c = cols[cell];
    return [
      c?.barStart ? 'bar-start' : '',
      c?.accent ? 'accent-col' : '',
      cell === playCell ? 'playing' : '',
      stepMode && cell === cursor ? 'step-cursor' : '',
      c && isSelected(c.bar) ? 'in-selection' : '',
    ].join(' ');
  };

  const onBarClick = (e: MouseEvent, bar: number) => {
    if (e.shiftKey) actions.extendSelection(bar);
    else if (selectedFrom === bar && selectedTo === bar) actions.clearSelection();
    else actions.selectBars(bar);
  };

  return (
    <>
      <div
        className="grid"
        role="grid"
        style={{
          gridTemplateColumns: `var(--label-width) repeat(${cols.length}, minmax(14px, 1fr))`,
        }}
      >
        <div className="grid-corner" />
        {barSpans.map((span, bar) => (
          <button
            key={bar}
            className={[
              'bar-ruler',
              bar > 0 ? 'bar-start' : '',
              isSelected(bar) ? 'selected' : '',
            ].join(' ')}
            style={{ gridColumn: `span ${span}` }}
            title={t('bars.barTitle', { bar: bar + 1 })}
            aria-pressed={isSelected(bar)}
            onClick={(e) => onBarClick(e, bar)}
          >
            {bar + 1}
          </button>
        ))}

        <div className="grid-corner" />
        {cols.map((c, cell) => (
          <div key={cell} className={`grid-number ${cellClass(cell)}`}>
            {c.label}
          </div>
        ))}

        {rows.map((element) => (
          <div key={element.id} role="row" className="grid-row">
            <div
              className={[
                'row-label',
                isAudible({ muted, solo }, element.id) ? '' : 'silent',
                dropTarget === element.id ? 'drop-target' : '',
                struck.has(element.id) ? 'struck' : '',
              ].join(' ')}
              title={t('rows.menuHint')}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(DRAG.row, String(kit.indexOf(element)));
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes(DRAG.row)) return;
                e.preventDefault();
                setDropTarget(element.id);
              }}
              onDragLeave={() => setDropTarget((d) => (d === element.id ? null : d))}
              onDrop={(e) => onRowDrop(e, element.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                setMenu({ x: e.clientX, y: e.clientY, elementId: element.id });
              }}
            >
              <span className="row-name">{elementName(element, t)}</span>
              {element.key && <kbd className="row-key">{keyLabel(element.key, layout)}</kbd>}
              <button
                className={`row-toggle ${muted.includes(element.id) ? 'on mute' : ''}`}
                title={t('rows.mute')}
                aria-label={t('rows.mute')}
                aria-pressed={muted.includes(element.id)}
                onClick={() => actions.toggleMute(element.id)}
              >
                M
              </button>
              <button
                className={`row-toggle ${solo.includes(element.id) ? 'on solo' : ''}`}
                title={t('rows.solo')}
                aria-label={t('rows.solo')}
                aria-pressed={solo.includes(element.id)}
                onClick={() => actions.toggleSolo(element.id)}
              >
                S
              </button>
            </div>
            {cols.map((_, cell) => {
              const hit = hits.get(`${element.id}:${cell}`);
              const level = hit ? velocityLevel(hit.velocity, velocities) : null;
              const offGrid = hit !== undefined && hit.tick !== cell * step;
              return (
                <div
                  key={cell}
                  role="gridcell"
                  aria-label={level ? t(`velocity.${level}`) : undefined}
                  title={offGrid ? t('editor.offGrid') : undefined}
                  className={`cell ${cellClass(cell)} ${level ?? ''} ${offGrid ? 'off-grid' : ''}`}
                  onMouseDown={(e) => onCellDown(e, element.id, cell)}
                />
              );
            })}
          </div>
        ))}
      </div>
      {hiddenCount > 0 && (
        <button className="text-button show-hidden" onClick={actions.showAllElements}>
          {t('rows.showHidden', { count: hiddenCount })}
        </button>
      )}
      {menu && (
        <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.elementId)} onClose={closeMenu} />
      )}
    </>
  );
}
