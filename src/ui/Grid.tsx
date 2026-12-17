import { useEffect, useMemo, useState, type MouseEvent } from 'react';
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
import { currentPattern } from '../store/appStore';
import { useApp } from '../store/context';
import { elementName } from './labels';

interface ColumnInfo {
  /** Beat number shown in the header, if this cell starts a beat. */
  label: string;
  barStart: boolean;
  /** Start of a beat (x/4) or of a group (x/8): shaded. */
  accent: boolean;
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

export function Grid({ engine }: { engine: Engine }) {
  const { t } = useI18n();
  const pattern = useApp(currentPattern);
  const kit = useApp((s) => s.history.present.kit);
  const velocities = useApp((s) => s.history.present.velocities);
  const clickCell = useApp((s) => s.clickCell);

  const step = gridStep(pattern.gridDivision);
  const cols = useMemo(() => columns(pattern), [pattern]);
  const hits = useMemo(() => hitsByCell(pattern, cols.length), [pattern, cols.length]);
  const rows = kit.filter((e) => e.visible);

  const [playCell, setPlayCell] = useState<number | null>(null);
  useEffect(
    () => engine.onPosition((tick) => setPlayCell(tick === null ? null : Math.floor(tick / step))),
    [engine, step],
  );

  const onCellDown = (e: MouseEvent, element: string, cell: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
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
    ].join(' ');
  };

  return (
    <div
      className="grid"
      role="grid"
      style={{
        gridTemplateColumns: `var(--label-width) repeat(${cols.length}, minmax(14px, 1fr))`,
      }}
    >
      <div className="grid-corner" />
      {cols.map((c, cell) => (
        <div key={cell} className={`grid-number ${cellClass(cell)}`}>
          {c.label}
        </div>
      ))}

      {rows.map((element) => (
        <div key={element.id} role="row" className="grid-row">
          <div className="row-label">
            <span>{elementName(element, t)}</span>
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
  );
}
