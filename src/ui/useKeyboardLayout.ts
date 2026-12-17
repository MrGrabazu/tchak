import { useEffect, useState } from 'react';
import { loadKeyboardLayout } from '../input/keys';

/**
 * The user's keyboard layout (key code → printed character), to show "Q" rather than "A" on
 * AZERTY. Reloaded when the window gets the focus back, in case the layout was switched.
 */
export function useKeyboardLayout(): ReadonlyMap<string, string> | null {
  const [layout, setLayout] = useState<ReadonlyMap<string, string> | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      void loadKeyboardLayout().then((map) => {
        if (alive) setLayout(map);
      });
    load();
    window.addEventListener('focus', load);
    return () => {
      alive = false;
      window.removeEventListener('focus', load);
    };
  }, []);
  return layout;
}
