import { useState, type KeyboardEvent } from 'react';
import { useI18n } from '../i18n/context';
import { isReservedKey, keyLabel } from '../input/keys';
import { useApp } from '../store/context';
import { elementName } from './labels';

/**
 * Keyboard mapping: which physical key plays which kit element.
 * Changes apply at once and can be undone (they are part of the project).
 */
export function KeyMappingDialog({
  layout,
  onClose,
}: {
  layout: ReadonlyMap<string, string> | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const kit = useApp((s) => s.history.present.kit);
  const setElementKey = useApp((s) => s.setElementKey);
  const resetElementKeys = useApp((s) => s.resetElementKeys);
  /** Element waiting for its new key. */
  const [listening, setListening] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const onKeyDown = (e: KeyboardEvent) => {
    // Keys stay in the dialog: they must not play the kit or start playback behind it.
    e.stopPropagation();
    if (!listening) {
      if (e.key === 'Escape') onClose();
      return;
    }
    e.preventDefault();
    if (e.code === 'Escape') {
      setListening(null);
    } else if (e.code === 'Delete' || e.code === 'Backspace') {
      setElementKey(listening, null);
      setListening(null);
    } else if (e.ctrlKey || e.metaKey || e.altKey || isReservedKey(e.code)) {
      // Modifiers alone are not keys to map: wait for the real key.
      if (!/^(Shift|Control|Alt|Meta)/.test(e.code)) {
        setWarning(t('mapping.reserved', { key: keyLabel(e.code, layout) }));
      }
    } else {
      setElementKey(listening, e.code);
      setListening(null);
      setWarning(null);
    }
  };

  return (
    <div
      className="dialog-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className="dialog mapping-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mapping-title"
        onKeyDown={onKeyDown}
        onKeyUp={(e) => {
          e.stopPropagation();
          // Space would "click" the focused key cap and stop listening.
          if (listening) e.preventDefault();
        }}
      >
        <h2 id="mapping-title">{t('mapping.title')}</h2>
        <p className="hint">{t('mapping.change')}</p>

        <table className="mapping-table">
          <thead>
            <tr>
              <th>{t('mapping.element')}</th>
              <th>{t('mapping.key')}</th>
              <th>{t('mapping.note')}</th>
            </tr>
          </thead>
          <tbody>
            {kit.map((element) => (
              <tr key={element.id}>
                <td>{elementName(element, t)}</td>
                <td>
                  <button
                    className={`keycap ${listening === element.id ? 'listening' : ''}`}
                    autoFocus={element === kit[0]}
                    onClick={() => {
                      setWarning(null);
                      setListening(listening === element.id ? null : element.id);
                    }}
                  >
                    {listening === element.id
                      ? t('mapping.press')
                      : element.key
                        ? keyLabel(element.key, layout)
                        : t('mapping.noKey')}
                  </button>
                </td>
                <td className="midi-note">{element.midiNote}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {warning && (
          <p className="warning" role="alert">
            {warning}
          </p>
        )}
        <p className="hint">{t('mapping.modifiers')}</p>
        <p className="hint">{t('mapping.physical')}</p>

        <div className="dialog-buttons">
          <button type="button" className="text-button" onClick={resetElementKeys}>
            {t('mapping.reset')}
          </button>
          <button type="button" className="primary-button" onClick={onClose}>
            {t('mapping.close')}
          </button>
        </div>
      </div>
    </div>
  );
}
