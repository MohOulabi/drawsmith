import type { FontSet } from '@drawsmith/core/font-set';
import type { ColorMode, Colors, Theme } from '@drawsmith/core/theme';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { themeScope, viewerThemeKey } from './input-key';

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
 * The `data-drawsmith-mode` value for a diagram's root. `theme.css` sets
 * the light variables on `[data-drawsmith-mode="light"]` and the dark ones
 * on `[data-drawsmith-mode="dark"]`, so the attribute scopes the diagram's colours
 * whatever the page uses. `page` (or absent) leaves the attribute off, so
 * the page's own variables apply. `system` is unknown on the server and
 * during hydration, so the attribute says `system` until the page is live:
 * `theme.css` answers that with the reader's setting through
 * `prefers-color-scheme`, in the same colours the named mode then gives,
 * so the first paint is right with no script and nothing changes when the
 * page goes live. @internal
 */
export function useColorModeAttribute(
  colors: Colors | undefined
): ColorMode | 'system' | undefined {
  const dark = useSyncExternalStore(
    subscribe,
    prefersDark,
    (): boolean | undefined => undefined
  );
  if (colors === 'light' || colors === 'dark') return colors;
  if (colors === 'system')
    return dark === undefined ? 'system' : dark ? 'dark' : 'light';
  return undefined;
}

/**
 * A host's own theme for a viewer, with the keys of its font set: its
 * print, for `data-drawsmith-theme` on the root, and its variables scoped
 * to that attribute, once the drawing code is loaded (the main entry loads
 * none until it draws). `given` is the stylesheet a server made for the
 * same theme, shown from the first render.
 */
export function useViewerTheme(
  theme: Theme | undefined,
  given: { scope: string; css: string } | undefined,
  fontSet?: FontSet
): { key: string; css: string | undefined } | undefined {
  const key = viewerThemeKey(theme, fontSet);
  const [made, setMade] = useState<{ key: string; css: string } | null>(() =>
    key && given?.scope === key ? { key, css: given.css } : null
  );
  const ready = made !== null && made.key === key;
  const latest = useRef({ theme, fontSet });
  latest.current = { theme, fontSet };
  useEffect(() => {
    if (!key || ready) return;
    let live = true;
    import('@drawsmith/core/theme').then(
      made => {
        const now = latest.current;
        const base = now.theme ?? made.DEFAULT_THEME;
        // through the entry loaded here, so the viewer never loads it up front
        const own = now.fontSet ? made.fontSetTheme(now.fontSet, base) : base;
        if (live)
          setMade({ key, css: made.scopedThemeCss(own, themeScope(key)) });
      },
      () => {}
    );
    return () => {
      live = false;
    };
  }, [key, ready]);
  if (!key) return undefined;
  return { key, css: made !== null && made.key === key ? made.css : undefined };
}
