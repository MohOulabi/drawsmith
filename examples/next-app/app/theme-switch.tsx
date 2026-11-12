'use client';

import { useEffect, useState } from 'react';

type Mode = 'light' | 'dark';

/** Puts the page's theme on <html>, where theme.css looks for it. The
 *  server does not know the reader's choice, so <html> is exempt from the
 *  hydration check (see the layout). */
export function ThemeSwitch() {
  const [mode, setMode] = useState<Mode | null>(null);
  useEffect(() => {
    const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    setMode(dark ? 'dark' : 'light');
  }, []);
  useEffect(() => {
    if (!mode) return;
    document.documentElement.classList.toggle('dark', mode === 'dark');
    document.documentElement.classList.toggle('light', mode === 'light');
  }, [mode]);
  return (
    <button
      type='button'
      className='switch'
      aria-pressed={mode === 'dark'}
      onClick={() => setMode(m => (m === 'dark' ? 'light' : 'dark'))}
    >
      Dark mode
    </button>
  );
}
