import type { ColorMode, Colors, Theme } from '@drawsmith/core/svg';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { themeKey, themeScope } from './input-key';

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

/**
 * A host's own theme for a viewer: its print, for `data-drawsmith-theme`
 * on the root, and its variables scoped to that attribute, once the
 * drawing code is loaded (the main entry loads none until it draws).
 * `given` is the stylesheet a server made for the same theme, shown from
 * the first render.
 */
export function useViewerTheme(
  theme: Theme | undefined,
  given: { scope: string; css: string } | undefined
): { key: string; css: string | undefined } | undefined {
  const key = theme ? themeKey(theme) : undefined;
  const [made, setMade] = useState<{ key: string; css: string } | null>(() =>
    key && given?.scope === key ? { key, css: given.css } : null
  );
  const ready = made !== null && made.key === key;
  useEffect(() => {
    if (!theme || !key || ready) return;
    let live = true;
    import('@drawsmith/core/svg').then(
      svg => {
        if (live)
          setMade({ key, css: svg.scopedThemeCss(theme, themeScope(key)) });
      },
      () => {}
    );
    return () => {
      live = false;
    };
  }, [theme, key, ready]);
  if (!key) return undefined;
  return { key, css: made !== null && made.key === key ? made.css : undefined };
}
