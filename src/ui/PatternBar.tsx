import { useState, type CSSProperties } from 'react';
import { useI18n } from '../i18n/context';
import { BARS_RANGE, currentPattern } from '../store/appStore';
import { useApp } from '../store/context';
import { Stepper } from './controls';
import { Icon } from './Icon';
import { GRID_DIVISIONS, gridDivisionLabel, gridDivisionShortLabel, patternColour } from './labels';
import { RenameInput } from './PatternList';
import { SelectionBar } from './SelectionBar';

export type EditorView = 'grid' | 'score';

/** Bar above the grid: the pattern's name, length, grid resolution, selection and view. */
export function PatternBar({
  view,
  onViewChange,
  velocityLane,
  onVelocityLaneChange,
}: {
  view: EditorView;
  onViewChange: (view: EditorView) => void;
  velocityLane: boolean;
  onVelocityLaneChange: (on: boolean) => void;
}) {
  const { t } = useI18n();
  const pattern = useApp(currentPattern);
  const index = useApp((s) => s.history.present.patterns.indexOf(currentPattern(s)));
  const setBars = useApp((s) => s.setBars);
  const setGridDivision = useApp((s) => s.setGridDivision);
  const renamePattern = useApp((s) => s.renamePattern);
  const clearPattern = useApp((s) => s.clearPattern);
  const [renaming, setRenaming] = useState(false);
  const divisions: readonly number[] = GRID_DIVISIONS.includes(
    pattern.gridDivision as (typeof GRID_DIVISIONS)[number],
  )
    ? GRID_DIVISIONS
    : [...GRID_DIVISIONS, pattern.gridDivision];

  return (
    <div className="editor-header">
      <h1
        style={{ '--pc': patternColour(index) } as CSSProperties}
        title={t('patterns.rename')}
        onDoubleClick={() => setRenaming(true)}
      >
        {renaming ? (
          <RenameInput
            key={pattern.id}
            initial={pattern.name}
            onDone={(name) => {
              if (name !== null) renamePattern(pattern.id, name);
              setRenaming(false);
            }}
          />
        ) : (
          pattern.name
        )}
      </h1>

      <div className="field">
        <span className="label">{t('transport.bars')}</span>
        <Stepper
          label={t('transport.bars')}
          value={pattern.bars}
          min={BARS_RANGE.min}
          max={BARS_RANGE.max}
          onChange={setBars}
        />
      </div>

      <div className="field">
        <span className="label">{t('transport.grid')}</span>
        <div className="segmented" role="radiogroup" aria-label={t('transport.grid')}>
          {divisions.map((d) => (
            <button
              key={d}
              role="radio"
              aria-checked={pattern.gridDivision === d}
              className={pattern.gridDivision === d ? 'on' : ''}
              title={gridDivisionLabel(d, t)}
              onClick={() => setGridDivision(d)}
            >
              {gridDivisionShortLabel(d, t)}
            </button>
          ))}
        </div>
      </div>

      <SelectionBar />

      <div className="spacer" />

      {view === 'grid' && (
        <button
          className={`icon-button ${velocityLane ? 'on' : 'flat'}`}
          aria-pressed={velocityLane}
          onClick={() => onVelocityLaneChange(!velocityLane)}
          title={t('lane.toggle')}
          aria-label={t('lane.toggle')}
        >
          <Icon name="velocity" />
        </button>
      )}

      <button
        className="icon-button flat"
        onClick={clearPattern}
        title={t('transport.clear')}
        aria-label={t('transport.clear')}
      >
        <Icon name="trash" />
      </button>

      <div className="segmented" role="radiogroup" aria-label={t('score.view')}>
        {(['grid', 'score'] as const).map((v) => (
          <button
            key={v}
            role="radio"
            aria-checked={view === v}
            className={view === v ? 'on' : ''}
            onClick={() => onViewChange(v)}
          >
            {v === 'grid' ? t('score.grid') : t('score.score')}
          </button>
        ))}
      </div>
    </div>
  );
}
