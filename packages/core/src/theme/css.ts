import { FONT_KEYS, PALETTE_KEYS } from '../model/constants';
import { markCss } from './marks';
import { shadowVariables } from './shadows';
import {
  type ColorMode,
  DEFAULT_THEME,
  faintTint,
  inkTint,
  onTint,
  softTint,
  type Theme,
} from './theme';

/**
 * The CSS variables of a theme, and the stylesheet built from them. The
 * variable names are the contract between the SVG and the page: the SVG only
 * ever names `var(--drawsmith-...)` for a theme colour.
 */

/** The variables of one mode, as name and value pairs in a fixed order. */
export function themeVariables(
  theme: Theme,
  mode: ColorMode
): [string, string][] {
  const c = theme[mode];
  const out: [string, string][] = [
    ['--drawsmith-background', c.background],
    ['--drawsmith-surface', c.surface],
    ['--drawsmith-ink', c.ink],
    ['--drawsmith-muted', c.muted],
    ['--drawsmith-edge', c.edge],
  ];
  // Only a theme that gives a label backing of its own has the variable;
  // a mode that gives none takes the background.
  if (theme.light.labelBackground || theme.dark.labelBackground)
    out.push([
      '--drawsmith-label-background',
      c.labelBackground ?? c.background,
    ]);
  for (const key of PALETTE_KEYS) {
    out.push([`--drawsmith-${key}`, c.palette[key]]);
    out.push([`--drawsmith-${key}-soft`, softTint(theme, mode, key)]);
    out.push([`--drawsmith-${key}-faint`, faintTint(theme, mode, key)]);
    out.push([`--drawsmith-${key}-ink`, inkTint(theme, mode, key)]);
    out.push([`--drawsmith-${key}-on`, onTint(theme, mode, key)]);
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
    ['--drawsmith-selection', theme[mode].selection],
    ['--drawsmith-guide', theme[mode].guide],
  ];
}

/** The font stacks, which do not change with the mode. */
export function fontVariables(theme: Theme): [string, string][] {
  return FONT_KEYS.map(k => [
    k === 'sans' ? '--drawsmith-font' : `--drawsmith-font-${k}`,
    theme.fonts[k],
  ]);
}

function block(selector: string, vars: [string, string][]): string {
  return `${selector}{${vars.map(([k, v]) => `${k}:${v};`).join('')}}`;
}

/** An element whose colours follow the reader's system setting, as the
 *  engine writes it for `colors="system"` before a script can read that
 *  setting. Weightless, so a host's own rule on the same element and a
 *  theme scoped by `scopedThemeCss` win over it. */
const SYSTEM = ':where([data-drawsmith-mode="system"])';

/**
 * The stylesheet published as `@drawsmith/core/theme.css`: light on `:root`
 * (and on `.light` or `[data-theme="light"]`), dark on `.dark` or
 * `[data-theme="dark"]`, so a page switches mode by setting a class on any
 * ancestor of the diagram; the same on `data-drawsmith-mode`, which the
 * engine writes on its own roots for a mode given as `colors`; light again
 * on `data-drawsmith-mode="system"`, and dark there when the reader's system
 * prefers it, so such a root has the reader's colours from the first paint
 * with no script; followed by the rules that draw the theme's
 * marks, if it has any (see `markCss`). One rule per line, so a diff of
 * the generated file reads well.
 */
export function themeCss(theme: Theme): string {
  const light = [
    ...fontVariables(theme),
    ...themeVariables(theme, 'light'),
    ...shadowVariables(theme, 'light'),
    ...editorVariables(theme, 'light'),
  ];
  const dark = [
    ...themeVariables(theme, 'dark'),
    ...shadowVariables(theme, 'dark'),
    ...editorVariables(theme, 'dark'),
  ];
  const lines = (sel: string, vars: [string, string][]): string =>
    `${sel} {\n${vars.map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}\n`;
  return (
    '/* Drawsmith theme: colours and fonts as CSS variables. Generated from\n' +
    '   the default theme in @drawsmith/core; do not edit by hand. */\n' +
    lines(
      ':root,\n.light,\n[data-theme="light"],\n[data-drawsmith-mode="light"]',
      light
    ) +
    lines('.dark,\n[data-theme="dark"],\n[data-drawsmith-mode="dark"]', dark) +
    lines(SYSTEM, light) +
    `@media (prefers-color-scheme: dark) {\n${lines(SYSTEM, dark)
      .split('\n')
      .map(l => (l ? `  ${l}` : l))
      .join('\n')}}\n` +
    markCss(theme)
  );
}

/**
 * A theme's variables for the elements `scope` selects (a selector such as
 * `[data-drawsmith-theme="x"]`), so a page can show diagrams in several
 * themes at once. Light is set on the scope itself; dark when the scope or
 * an ancestor has the `dark` class, `data-theme="dark"` or
 * `data-drawsmith-mode="dark"`, as `theme.css` reads them; light again when the scope itself says so. Each rule outranks
 * the one of `theme.css` on the same element, whatever the order of the two
 * stylesheets. An ancestor saying light inside one saying dark is read as
 * dark. The rules that draw the theme's marks follow, under the same
 * scope (see `markCss`). The selection and guide colours are written only
 * in a mode where the theme gives other ones than the default theme, so
 * otherwise the page's own (`theme.css`, or a design system's variables)
 * reach the editor. With `colors` set to `system`, the scope saying
 * `data-drawsmith-mode="system"` takes the mode of the reader's system
 * setting, as `theme.css` gives it; any other value adds nothing.
 */
export function scopedThemeCss(
  theme: Theme,
  scope: string,
  colors?: Colors
): string {
  // The editor's own colours are left to the page where the theme keeps
  // the default ones, so a design system's token for them (Lineweight's
  // `--lw-hand`) reaches an editor drawn in any theme that chooses none.
  const mode = (m: ColorMode): [string, string][] => {
    const base = new Map(editorVariables(DEFAULT_THEME, m));
    return [
      ...themeVariables(theme, m),
      ...shadowVariables(theme, m),
      ...editorVariables(theme, m).filter(([k, v]) => base.get(k) !== v),
    ];
  };
  const dark = ':is(.dark,[data-theme="dark"],[data-drawsmith-mode="dark"])';
  return (
    block(scope, [...fontVariables(theme), ...mode('light')]) +
    block(`${dark} ${scope}`, mode('dark')) +
    block(
      `${scope}:is(.light,[data-theme="light"],[data-drawsmith-mode="light"])`,
      mode('light')
    ) +
    block(`${scope}${dark}`, mode('dark')) +
    (colors === 'system'
      ? block(`${scope}[data-drawsmith-mode="system"]`, mode('light')) +
        `@media (prefers-color-scheme:dark){${block(
          `${scope}[data-drawsmith-mode="system"]`,
          mode('dark')
        )}}`
      : '') +
    markCss(theme, scope)
  );
}

/**
 * Which colours a diagram is drawn in: `light` or `dark`; `system`, which
 * follows the reader's system setting (`prefers-color-scheme`); or `page`,
 * which takes them from the page, through `@drawsmith/core/theme.css` or
 * the host's own variables.
 */
export type Colors = 'light' | 'dark' | 'system' | 'page';

/**
 * The CSS a standalone SVG embeds, scoped to its root element's id so two
 * diagrams on one page never style each other. `system` follows the
 * reader's `prefers-color-scheme`; `page` embeds nothing and leaves the
 * colours to the page's `theme.css`. `shadows` names the theme's shadows
 * the drawing uses, whose colours are embedded with the rest; a drawing
 * that uses none carries none.
 */
export function embeddedCss(
  theme: Theme,
  colors: Colors,
  rootId: string,
  shadows: readonly string[] = []
): string {
  if (colors === 'page') return '';
  const sel = `#${rootId}`;
  const fonts = fontVariables(theme);
  const mode = (m: ColorMode): [string, string][] => [
    ...themeVariables(theme, m),
    ...(shadows.length ? shadowVariables(theme, m, shadows) : []),
  ];
  if (colors !== 'system') return block(sel, [...fonts, ...mode(colors)]);
  return (
    block(sel, [...fonts, ...mode('light')]) +
    `@media (prefers-color-scheme:dark){${block(sel, mode('dark'))}}`
  );
}
