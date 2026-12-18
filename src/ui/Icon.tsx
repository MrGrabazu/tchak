import type { ReactNode } from 'react';

/** Line icons on a 24 × 24 grid, drawn with the current text colour. */
const ICONS = {
  play: <path d="M8 5v14l11-7z" fill="currentColor" stroke="none" />,
  stop: <rect x="6.5" y="6.5" width="11" height="11" rx="1.5" fill="currentColor" stroke="none" />,
  record: <circle cx="12" cy="12" r="6" fill="currentColor" stroke="none" />,
  loop: <path d="M17 3l3 3-3 3M20 6H8a4 4 0 0 0-4 4v1M7 21l-3-3 3-3M4 18h12a4 4 0 0 0 4-4v-1" />,
  metronome: <path d="M8.5 3h7L19 21H5zM12 15l5-9M7.5 15h9" />,
  undo: <path d="M8 5L3.5 9.5 8 14M4 9.5h10a5.5 5.5 0 0 1 0 11h-3" />,
  redo: <path d="M16 5l4.5 4.5L16 14M20 9.5H10a5.5 5.5 0 0 0 0 11h3" />,
  step: <path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" />,
  keyboard: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2" />
      <path d="M6.5 10h.01M10.5 10h.01M14.5 10h.01M17.5 10h.01M8 14h8" />
    </>
  ),
  drum: (
    <>
      <ellipse cx="12" cy="9" rx="8" ry="3.5" />
      <path d="M4 9v7c0 1.9 3.6 3.5 8 3.5s8-1.6 8-3.5V9M8 12.2v7M16 12.2v7" />
    </>
  ),
  wave: <path d="M3 11v2M7 8v8M11 4v16M15 7v10M19 10v4" />,
  plus: <path d="M12 5v14M5 12h14" />,
  duplicate: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>
  ),
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />,
  note: (
    <>
      <path d="M9 18V5l11-2v13" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="17.5" cy="16" r="2.5" />
    </>
  ),
  toSong: <path d="M4 19h16M12 4v10M8 10l4 4 4-4" />,
  chevron: <path d="M6 9l6 6 6-6" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  retry: <path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5" />,
  velocity: <path d="M5 20v-4M10 20v-8M15 20v-6M20 20V5M3 20h18" />,
  expand: <path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" />,
  collapse: <path d="M20 4l-6 6M14 5v5h5M4 20l6-6M10 19v-5H5" />,
  print: (
    <path d="M7 8V3h10v5M7 17H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M7 14h10v7H7z" />
  ),
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  download: <path d="M12 3v12M7 10l5 5 5-5M4 20h16" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;

/** Decorative icon: the button around it carries the label (`aria-label` or text). */
export function Icon({ name, size }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      style={size ? { width: size, height: size } : undefined}
    >
      {ICONS[name]}
    </svg>
  );
}

/** The Tchak sign: three rising bars, ghost (hollow), normal (filled), accent (ember, white cap). */
export function Logo() {
  return (
    <svg className="logo-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect
        x="2.75"
        y="14.75"
        width="4.5"
        height="6.5"
        rx="1"
        fill="none"
        stroke="#b9b1a5"
        strokeWidth="1.5"
      />
      <rect x="9.5" y="9" width="5" height="13" rx="1.2" fill="#f3eee5" />
      <rect x="16.5" y="2" width="5" height="20" rx="1.2" fill="#ff5a2b" />
      <rect x="16.5" y="2" width="5" height="2.2" rx="1" fill="#fff" />
    </svg>
  );
}
