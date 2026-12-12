/*
 * `@drawsmith/core/theme`: the theme every drawing is measured and drawn
 * with, and what a host makes of it.
 *
 *   const theme = createTheme({ light: { palette: { teal: '#0f766e' } } });
 *   const css = scopedThemeCss(theme, '#my-diagram');
 *
 * `createTheme` makes one from overrides of `DEFAULT_THEME`; `themeCss`,
 * `scopedThemeCss` and `themeVariables` write it as the CSS variables a
 * page draws with, `themeSwatches` gives its palette as data, and
 * `fontSetTheme` names a font set's families first in the stacks of the
 * keys it gives. `@drawsmith/core/theme.css` is the default theme written
 * out once, at build time.
 */

export {
  type Colors,
  embeddedCss,
  scopedThemeCss,
  themeCss,
  themeVariables,
} from './css';
export { fontSetTheme } from './font-keys';
export { type MarkPiece, type MarkStyle, markCss } from './marks';
export { type Shadow, shadowLooks, shadowVariables } from './shadows';
export {
  type ColorMode,
  type CompartmentTheme,
  createTheme,
  DEFAULT_THEME,
  type DeepPartial,
  type EdgeTheme,
  type FrameTheme,
  type NodeTheme,
  type SequenceTheme,
  type Swatch,
  type SwatchColors,
  type TextRole,
  type Theme,
  type ThemeColors,
  type ThemeOverrides,
  themeSwatches,
} from './theme';
