import { scopedThemeCss, type Theme } from '@drawsmith/core/svg';
import { useMemo } from 'react';
import { themeKey, themeScope } from '../diagram/input-key';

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
 * the kit's panels) and nothing else on the page. Undefined without a
 * theme. Equal themes give the same scope.
 */
export function useThemeScope(
  theme: Theme | undefined
): ThemeScope | undefined {
  return useMemo(() => {
    if (!theme) return undefined;
    const key = themeKey(theme);
    return { key, css: scopedThemeCss(theme, themeScope(key)) };
  }, [theme]);
}
