import type { FormEvent, KeyboardEvent, ReactNode } from 'react';
import { useI18n } from '../i18n/context';
import { Icon } from './Icon';

/**
 * A modal window of the design system: header (title, intro, extra controls, close),
 * content, and a footer bar. Keys stay inside (Space must not start playback behind it);
 * Escape closes unless `onKeyDown` handles keys itself.
 */
export function Window({
  id,
  title,
  intro,
  header,
  footer,
  children,
  className,
  onClose,
  onKeyDown,
  onKeyUp,
  onSubmit,
}: {
  /** Prefix of the title's id (for `aria-labelledby`). */
  id: string;
  title: ReactNode;
  intro?: ReactNode;
  /** Controls placed in the header, after the title. */
  header?: ReactNode;
  footer: ReactNode;
  children: ReactNode;
  className?: string;
  onClose: () => void;
  onKeyDown?: (e: KeyboardEvent) => void;
  onKeyUp?: (e: KeyboardEvent) => void;
  /** Makes the window a form (Enter submits). */
  onSubmit?: () => void;
}) {
  const { t } = useI18n();
  const keyDown = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (onKeyDown) onKeyDown(e);
    else if (e.key === 'Escape') onClose();
  };
  const content = (
    <>
      <header className="win-header">
        <div className="win-title">
          <h2 id={`${id}-title`}>{title}</h2>
          {intro && <p className="win-intro">{intro}</p>}
        </div>
        {header}
        <div className="spacer" />
        <button
          type="button"
          className="icon-button flat"
          onClick={onClose}
          title={t('mapping.close')}
          aria-label={t('mapping.close')}
        >
          <Icon name="close" />
        </button>
      </header>
      <div className="win-body">{children}</div>
      <footer className="win-footer">{footer}</footer>
    </>
  );
  const props = {
    className: `win ${className ?? ''}`,
    role: 'dialog',
    'aria-modal': true,
    'aria-labelledby': `${id}-title`,
    onKeyDown: keyDown,
    onKeyUp,
  } as const;

  return (
    <div
      className="dialog-backdrop"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      {onSubmit ? (
        <form
          {...props}
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          {content}
        </form>
      ) : (
        <section {...props}>{content}</section>
      )}
    </div>
  );
}
