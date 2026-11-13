import type { ColorMode, Colors } from '@drawsmith/core/svg';
import { useSyncExternalStore } from 'react';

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
 * whatever the page uses. `page` (or absent) leaves the attribute off, so
 * the page's own variables apply. `system` is unknown on the server and
 * during hydration, so it is left off until the page is live, rather than
 * guessed and then corrected with a mismatch.
 */
export function useColorModeAttribute(
  colors: Colors | undefined
): ColorMode | undefined {
  const dark = useSyncExternalStore(
    subscribe,
    prefersDark,
    (): boolean | undefined => undefined
  );
  if (colors === 'light' || colors === 'dark') return colors;
  if (colors === 'system' && dark !== undefined) return dark ? 'dark' : 'light';
  return undefined;
}
