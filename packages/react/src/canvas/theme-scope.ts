import type { FontSet } from '@drawsmith/core/font-set';
import {
  DEFAULT_THEME,
  fontSetTheme,
  scopedThemeCss,
  type Theme,
} from '@drawsmith/core/svg';
import { themeScope, viewerThemeKey } from '@drawsmith/react';
import { useMemo } from 'react';

/** A host's own theme on an element: the value for its
 *  `data-drawsmith-theme`, and the stylesheet that gives the elements
 *  carrying it that theme's variables. */
export interface ThemeScope {
  /** The theme's print, for `data-drawsmith-theme`. */
  readonly key: string;
  /** Its variables in both modes, scoped to `[data-drawsmith-theme]` with
   *  that print; render it in a `<style>` inside the element. */
  readonly css: string;
}

/**
 * The variables of `theme` scoped to one element and what it holds, so
 * the colours the theme gives reach the parts drawn inside it (the canvas,
 * the panels beside it) and nothing else on the page. With a font set that
 * gives theme keys, its families come first in their stacks. Undefined
 * without a theme or such keys. Equal themes give the same scope.
 */
export function useThemeScope(
  theme: Theme | undefined,
  fontSet?: FontSet
): ThemeScope | undefined {
  const keys = fontSet ? JSON.stringify(fontSet.keys) : '';
  // biome-ignore lint/correctness/useExhaustiveDependencies: a set's keys are read by their content
  return useMemo(() => {
    const key = viewerThemeKey(theme, fontSet);
    if (!key) return undefined;
    const base = theme ?? DEFAULT_THEME;
    const own = fontSet ? fontSetTheme(fontSet, base) : base;
    return { key, css: scopedThemeCss(own, themeScope(key)) };
  }, [theme, keys]);
}
