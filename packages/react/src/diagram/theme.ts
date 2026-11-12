import { useSyncExternalStore } from 'react';

/** Which colours a diagram uses: `light` or `dark`, `auto` to follow the
 *  reader's system setting, or absent to inherit the page's. */
export type DiagramTheme = 'light' | 'dark' | 'auto';

const DARK_QUERY = '(prefers-color-scheme: dark)';

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function prefersDark(): boolean | undefined {
  if (typeof window === 'undefined' || !window.matchMedia) return undefined;
  return window.matchMedia(DARK_QUERY).matches;
}

/**
 * The `data-theme` value for a diagram's root. `theme.css` sets the light
 * variables on `[data-theme="light"]` and the dark ones on
 * `[data-theme="dark"]`, so the attribute scopes the diagram's colours
 * whatever the page uses. Absent leaves the attribute off, so the page's
 * own variables apply. `auto` is unknown on the server and during
 * hydration, so it is left off until the page is live, rather than guessed
 * and then corrected with a mismatch.
 */
export function useThemeAttribute(
  theme: DiagramTheme | undefined
): 'light' | 'dark' | undefined {
  const dark = useSyncExternalStore(
    subscribe,
    prefersDark,
    (): boolean | undefined => undefined
  );
  if (theme === 'light' || theme === 'dark') return theme;
  if (theme === 'auto' && dark !== undefined) return dark ? 'dark' : 'light';
  return undefined;
}
