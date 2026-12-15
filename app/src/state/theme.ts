import { useCallback, useEffect, useState } from 'react';

export type Theme = 'dark' | 'light';
export const THEME_KEY = 'gnvf.theme';
const BAR_COLOR: Record<Theme, string> = { dark: '#0b0f14', light: '#f3f5f8' };

const systemTheme = (): Theme =>
  typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';

/** The theme the user picked; null while the app follows the phone's own setting. */
export function savedTheme(): Theme | null {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'dark' || v === 'light' ? v : null;
  } catch {
    return null;
  }
}

/** Puts the theme on the page: the pick, else the phone's own setting. */
export function applyTheme(picked: Theme | null): void {
  const theme = picked ?? systemTheme();
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOR[theme]);
}

/** The theme on screen and a switch to the other one. The pick is remembered on this device. */
export function useTheme(): { theme: Theme; toggle(): void } {
  const [picked, setPicked] = useState<Theme | null>(savedTheme);
  const [system, setSystem] = useState<Theme>(systemTheme);

  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia('(prefers-color-scheme: light)');
    const onChange = () => setSystem(mq.matches ? 'light' : 'dark');
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => applyTheme(picked), [picked, system]);

  const theme = picked ?? system;
  const toggle = useCallback(() => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    // On the page at once, in the tap itself and before React redraws: the phone colours its own
    // top bar from the page, and a page that changes a moment after the tap makes that bar lag behind.
    applyTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // storage blocked: the pick lasts until the app is closed
    }
    setPicked(next);
  }, [theme]);
  return { theme, toggle };
}
