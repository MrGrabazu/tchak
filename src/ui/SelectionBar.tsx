import { useI18n } from '../i18n/context';
import { barSelection } from '../store/appStore';
import { useApp } from '../store/context';
import { Icon } from './Icon';

/** Actions on the selected bars. Without a selection, says how to make one. */
export function SelectionBar() {
  const { t } = useI18n();
  const from = useApp((s) => barSelection(s)?.from ?? -1);
  const to = useApp((s) => barSelection(s)?.to ?? -1);
  const hasClip = useApp((s) => s.clipboard !== null);
  const loopSelection = useApp((s) => s.loopSelection);
  const actions = useApp((s) => s);
  const ctrl = t('keys.ctrl');

  if (from < 0) {
    return (
      <div className="selection-bar">
        <span className="hint">{t('bars.hint')}</span>
        {hasClip && (
          <button className="text-button" onClick={actions.pasteBars} title={`${ctrl}+V`}>
            {t('bars.paste')}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="selection-bar active">
      <strong>
        {from === to
          ? t('bars.selectedOne', { bar: from + 1 })
          : t('bars.selectedMany', { from: from + 1, to: to + 1 })}
      </strong>
      <button className="text-button" onClick={actions.copyBars} title={`${ctrl}+C`}>
        {t('bars.copy')}
      </button>
      <button className="text-button" onClick={actions.cutBars} title={`${ctrl}+X`}>
        {t('bars.cut')}
      </button>
      <button
        className="text-button"
        onClick={actions.pasteBars}
        disabled={!hasClip}
        title={`${ctrl}+V`}
      >
        {t('bars.paste')}
      </button>
      <button className="text-button" onClick={actions.clearBars}>
        {t('bars.clear')}
      </button>
      <button
        className={`text-button ${loopSelection ? 'on' : ''}`}
        aria-pressed={loopSelection}
        onClick={() => actions.setLoopSelection(!loopSelection)}
      >
        <Icon name="loop" />
        {t('bars.loop')}
      </button>
      <button
        className="icon-button flat"
        onClick={actions.clearSelection}
        title={t('bars.deselect')}
        aria-label={t('bars.deselect')}
      >
        <Icon name="close" />
      </button>
    </div>
  );
}
