import { createTheme, DEFAULT_THEME, type Theme } from '@drawsmith/core/theme';

/*
 * Lineweight's theme for the engine. The engine's default theme is
 * Lineweight's own (its sizes, line weights, corners and the Galley and
 * Lampblack colours), so this holds only what a Lineweight page does
 * differently: it loads Fustat from `@fontsource-variable/fustat`, as
 * "Fustat Variable", and Cascadia Mono for code. Pass it to
 * `<Diagram theme={LINEWEIGHT_THEME}>` (or to `Canvas`, `EditorRoot` or
 * `renderDiagram`).
 *
 * Labels are measured with the bundled Fustat tables, which the variable
 * file draws at the same widths; what Fustat lacks falls back to the
 * bundled stack after it. The colours are the default theme's, and the
 * gallery's check holds them equal to `lineweight.css`.
 */

/** The line-weight series: a line's weight says what it is. */
export const STROKE = { hair: 1, line: 1.4, hand: 2 } as const;

/** The roundness scale shared by nodes and interface. A pill is half the
 *  height of what it rounds, so it has no fixed value here. */
export const RADIUS = { none: 0, soft: 2, round: 10 } as const;

const TEXT = `'Fustat Variable', ${DEFAULT_THEME.fonts.sans}`;
const CODE = "'Cascadia Mono', ui-monospace, monospace";

/** Lineweight as a `Theme` for every Drawsmith entry that takes one. */
export const LINEWEIGHT_THEME: Theme = createTheme({
  fonts: { sans: TEXT, serif: TEXT, rounded: TEXT, mono: CODE },
  // The pigments' names, which an editor's colour picker says.
  paletteNames: {
    slate: 'Graphite',
    rose: 'Madder',
    amber: 'Ochre',
    emerald: 'Terre verte',
    teal: 'Verdigris',
    sky: 'Woad',
    indigo: 'Iron gall',
    violet: 'Folium',
  },
});
