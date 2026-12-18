import { useCallback, useRef, useState } from 'react';
import { useI18n } from '../i18n/context';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { Icon } from './Icon';

export interface FileActions {
  newProject: () => void;
  openProject: () => void;
  saveProject: () => void;
  saveProjectAs: () => void;
  exportMidi: () => void;
  importMidi: () => void;
}

/** "File" button: opens the file menu, and shows the project name (• = unsaved changes). */
export function FileMenu({
  actions,
  name,
  dirty,
}: {
  actions: FileActions;
  name: string;
  dirty: boolean;
}) {
  const { t } = useI18n();
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setAnchor(null), []);
  const ctrl = t('keys.ctrl');
  const shift = t('keys.shift');

  const items: MenuItem[] = [
    { label: t('file.new'), shortcut: `${ctrl}+N`, onSelect: actions.newProject },
    { label: t('file.open'), shortcut: `${ctrl}+O`, onSelect: actions.openProject },
    { label: t('file.save'), shortcut: `${ctrl}+S`, onSelect: actions.saveProject },
    { label: t('file.saveAs'), shortcut: `${ctrl}+${shift}+S`, onSelect: actions.saveProjectAs },
    { label: t('file.exportMidi'), shortcut: `${ctrl}+E`, onSelect: actions.exportMidi },
    { label: t('file.importMidi'), onSelect: actions.importMidi },
  ];

  return (
    <>
      <button
        ref={button}
        className="text-button file-button"
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setAnchor(anchor ? null : { x: rect.left, y: rect.bottom + 4 });
        }}
      >
        {t('file.menu')}
        <Icon name="chevron" size={12} />
      </button>
      <span className="document">
        <span className="label">{t('file.project')}</span>
        <span className="document-name" title={dirty ? t('file.unsavedMark') : name}>
          {name}
          {dirty && <span className="dirty-mark"> •</span>}
        </span>
      </span>
      {anchor && (
        <ContextMenu x={anchor.x} y={anchor.y} items={items} onClose={close} opener={button} />
      )}
    </>
  );
}
