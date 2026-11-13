import { createTheme, type Theme } from '@drawsmith/core/svg';

/*
 * Lineweight's theme for the engine: the sizes, line weights and corners a
 * diagram is laid out and drawn with, and the Galley and Lampblack colours
 * it is scoped with. Pass it to `<Diagram theme={LINEWEIGHT_THEME}>` (or to
 * `Canvas`, `EditorRoot` or `renderDiagram`).
 *
 * The colours repeat the values of `lineweight.css`, because the engine mixes
 * its tints from plain hex values and a page reads CSS variables; the
 * gallery's check reads both in the page and holds them equal.
 */

/** The line-weight series: a line's weight says what it is. */
export const STROKE = { hair: 1, line: 1.4, hand: 2 } as const;

/** The roundness scale shared by nodes and interface. A pill is half the
 *  height of what it rounds, so it has no fixed value here. */
export const RADIUS = { none: 0, soft: 2, round: 10 } as const;

const TEXT = "'Fustat Variable', 'Fustat', system-ui, sans-serif";
const CODE = "'Cascadia Mono', ui-monospace, monospace";

/** Lineweight as a `Theme` for every Drawsmith entry that takes one. */
export const LINEWEIGHT_THEME: Theme = createTheme({
  fonts: { sans: TEXT, serif: TEXT, rounded: TEXT, mono: CODE },
  node: {
    fontSize: 14.5,
    fontWeight: 500,
    strokeWidth: STROKE.line,
    padding: 9,
    color: 'slate',
    radii: { rect: RADIUS.soft, round: RADIUS.round, lifeline: RADIUS.soft },
  },
  edge: {
    fontSize: 12.5,
    fontWeight: 500,
    strokeWidth: STROKE.line,
    cornerRadius: RADIUS.round,
    labelRadius: RADIUS.soft,
    dash: '4 4',
    arrowScale: 0.9,
  },
  frame: {
    fontSize: 12.5,
    fontWeight: 600,
    strokeWidth: STROKE.hair,
    radius: RADIUS.none,
    dash: '',
    titleInset: 10,
    color: 'slate',
  },
  sequence: {
    stemWidth: STROKE.hair,
    stemDash: '2 4',
    actorStrokeWidth: STROKE.line,
    labelRadius: RADIUS.soft,
    barRadius: RADIUS.soft,
  },
  tint: { soft: 0.1, faint: 0.035 },
  canvasPadding: 20,
  light: {
    background: '#fffefe',
    surface: '#fffefe',
    ink: '#191514',
    muted: '#575150',
    edge: '#847f7e',
    selection: '#c8361b',
    guide: '#c8361b',
    palette: {
      slate: '#847f7e',
      rose: '#a03e46',
      amber: '#a37734',
      emerald: '#4c7f5e',
      teal: '#387e7e',
      sky: '#3f6e94',
      indigo: '#3a4763',
      violet: '#7a5283',
    },
  },
  dark: {
    background: '#1d1817',
    surface: '#1d1817',
    ink: '#ece8e8',
    muted: '#b5b0af',
    edge: '#847f7e',
    selection: '#ff6a4d',
    guide: '#ff6a4d',
    palette: {
      slate: '#847f7e',
      rose: '#da8184',
      amber: '#d6ac72',
      emerald: '#88b898',
      teal: '#79b8b7',
      sky: '#86b0d5',
      indigo: '#95a5c5',
      violet: '#bb95c4',
    },
  },
});
