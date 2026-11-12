import { FONT_KEYS, PALETTE_KEYS } from '../model/constants';
import { type ColorMode, faintTint, softTint, type Theme } from './theme';

/**
 * The CSS variables of a theme, and the stylesheet built from them. The
 * variable names are the contract between the SVG and the page: the SVG only
 * ever names `var(--ds-...)` for a theme colour.
 */

/** The variables of one mode, as name and value pairs in a fixed order. */
export function themeVariables(
  theme: Theme,
  mode: ColorMode
): [string, string][] {
  const c = theme[mode];
  const out: [string, string][] = [
    ['--ds-bg', c.background],
    ['--ds-surface', c.surface],
    ['--ds-ink', c.ink],
    ['--ds-muted', c.muted],
    ['--ds-edge', c.edge],
  ];
  for (const key of PALETTE_KEYS) {
    out.push([`--ds-${key}`, c.palette[key]]);
    out.push([`--ds-${key}-soft`, softTint(theme, mode, key)]);
    out.push([`--ds-${key}-faint`, faintTint(theme, mode, key)]);
  }
  return out;
}

/** The variables an editor draws its overlay with, in one mode. They are
 *  in `theme.css` but never in a standalone SVG, which has no editor. */
export function editorVariables(
  theme: Theme,
  mode: ColorMode
): [string, string][] {
  return [
    ['--ds-selection', theme[mode].selection],
    ['--ds-guide', theme[mode].guide],
  ];
}

/** The font stacks, which do not change with the mode. */
export function fontVariables(theme: Theme): [string, string][] {
  return FONT_KEYS.map(k => [
    k === 'sans' ? '--ds-font' : `--ds-font-${k}`,
    theme.fonts[k],
  ]);
}

function block(selector: string, vars: [string, string][]): string {
  return `${selector}{${vars.map(([k, v]) => `${k}:${v};`).join('')}}`;
}

/**
 * The stylesheet published as `@drawsmith/core/theme.css`: light on `:root`
 * (and on `.light` or `[data-theme="light"]`), dark on `.dark` or
 * `[data-theme="dark"]`, so a page switches mode by setting a class on any
 * ancestor of the diagram. One rule per line, so a diff of the generated
 * file reads well.
 */
export function themeCss(theme: Theme): string {
  const light = [
    ...fontVariables(theme),
    ...themeVariables(theme, 'light'),
    ...editorVariables(theme, 'light'),
  ];
  const dark = [
    ...themeVariables(theme, 'dark'),
    ...editorVariables(theme, 'dark'),
  ];
  const lines = (sel: string, vars: [string, string][]): string =>
    `${sel} {\n${vars.map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}\n`;
  return (
    '/* Drawsmith theme: colours and fonts as CSS variables. Generated from\n' +
    '   the default theme in @drawsmith/core; do not edit by hand. */\n' +
    lines(':root,\n.light,\n[data-theme="light"]', light) +
    lines('.dark,\n[data-theme="dark"]', dark)
  );
}

/** Which colours a standalone SVG carries in its own `<style>`. */
export type EmbeddedMode = 'light' | 'dark' | 'auto' | 'none';

/**
 * The CSS a standalone SVG embeds, scoped to its root element's id so two
 * diagrams on one page never style each other. `auto` follows the reader's
 * `prefers-color-scheme`; `none` embeds nothing and leaves the colours to
 * the page's `theme.css`.
 */
export function embeddedCss(
  theme: Theme,
  mode: EmbeddedMode,
  rootId: string
): string {
  if (mode === 'none') return '';
  const sel = `#${rootId}`;
  const fonts = fontVariables(theme);
  if (mode !== 'auto')
    return block(sel, [...fonts, ...themeVariables(theme, mode)]);
  return (
    block(sel, [...fonts, ...themeVariables(theme, 'light')]) +
    `@media (prefers-color-scheme:dark){${block(sel, themeVariables(theme, 'dark'))}}`
  );
}
