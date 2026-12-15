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

/** Puts the picked theme on the page; with no pick the stylesheet follows the phone. */
export function applyTheme(picked: Theme | null): void {
  if (picked) document.documentElement.dataset.theme = picked;
  else delete document.documentElement.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOR[picked ?? systemTheme()]);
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
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // storage blocked: the pick lasts until the app is closed
    }
    setPicked(next);
  }, [theme]);
  return { theme, toggle };
}
