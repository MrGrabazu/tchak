import { useEffect, useRef, type RefObject } from 'react';

export interface MenuItem {
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  checked?: boolean;
  /** Keyboard shortcut shown on the right, e.g. "Ctrl+S". */
  shortcut?: string;
}

/** Small right-click menu. Closes on selection, outside click, Escape, scroll or resize. */
export function ContextMenu({
  x,
  y,
  items,
  onClose,
  opener,
}: {
  x: number;
  y: number;
  items: MenuItem[];
  onClose: () => void;
  /** Button that opened the menu: clicks on it are left to it (it toggles the menu). */
  opener?: RefObject<HTMLElement | null>;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!ref.current?.contains(target) && !opener?.current?.contains(target)) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('pointerdown', onPointer, true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onClose);
    window.addEventListener('scroll', onClose, true);
    return () => {
      window.removeEventListener('pointerdown', onPointer, true);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [onClose, opener]);

  return (
    <div ref={ref} className="context-menu" role="menu" style={{ left: x, top: y }}>
      {items.map((item) => (
        <button
          key={item.label}
          role="menuitem"
          disabled={item.disabled}
          onClick={() => {
            item.onSelect();
            onClose();
          }}
        >
          <span className="check">{item.checked ? '✓' : ''}</span>
          {item.label}
          {item.shortcut && <kbd className="shortcut">{item.shortcut}</kbd>}
        </button>
      ))}
    </div>
  );
}
