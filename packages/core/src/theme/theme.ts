import { PALETTE_KEYS } from '../model/constants';
import type {
  EdgeJumps,
  FontKey,
  FontWeight,
  Padding,
  PaletteKey,
} from '../model/types';
import { DEFAULT_CORNERS, type ShapeCorners } from '../shapes/corners';
import { alphaOf, contrast, mixOklab, over } from './color';
import type { MarkStyle } from './marks';
import type { Shadow } from './shadows';

/**
 * The theme: every value that sizing and drawing read, in one place. The
 * stylesheet `@drawsmith/core/theme.css` is generated from the default theme
 * at build time, so the two cannot drift.
 *
 * Sizes, weights and paddings change where things are drawn, so they are
 * plain numbers baked into the SVG. Colours are not: the SVG names them as
 * CSS variables (`var(--drawsmith-teal)`), so a host re-themes with plain CSS and
 * light and dark switch without rendering again.
 */

/** One mode's colours. Every value is a hex colour. */
export interface ThemeColors {
  /** The canvas behind everything (`--drawsmith-background`). */
  background: string;
  /** The surface tints are mixed into (`--drawsmith-surface`). */
  surface: string;
  /** Text (`--drawsmith-ink`). */
  ink: string;
  /** Secondary text: stereotypes, key columns (`--drawsmith-muted`). */
  muted: string;
  /** Edges that name no colour (`--drawsmith-edge`). */
  edge: string;
  /** What an editor draws over the diagram: the outline round the
   *  selection and what the pointer is over, and the selection rectangle
   *  (`--drawsmith-selection`). Never part of a drawing, so a standalone SVG does not carry
   *  it. */
  selection: string;
  /** The guides an editor draws while something snaps into line or into
   *  even spacing with its neighbours (`--drawsmith-guide`). Editor only, like
   *  `selection`. */
  guide: string;
  /** The palette (`--drawsmith-<key>`). */
  palette: Record<PaletteKey, string>;
  /** The backing behind an edge's label (`--drawsmith-label-background`). Absent,
   *  as in the default theme, a label's backing is the ground it sits on
   *  (the background, or the fill of the frame it is in), so the line
   *  simply breaks for it. Label text stays in the ink, so a backing given
   *  here must be one the ink reads on. */
  labelBackground?: string;
  /** The colour each of the theme's shadows is cast in, in this mode, by
   *  name, with its strength as the colour's alpha: `#rrggbbaa`
   *  (`--drawsmith-shadow-<name>`). A name this mode leaves out takes the
   *  other mode's colour. */
  shadows?: Readonly<Record<string, string>>;
}

/** How one kind of text is set.
 *  @internal */
export interface TextRole {
  /** In canvas units. */
  fontSize: number;
  fontWeight: FontWeight;
  /** Line height as a multiple of the font size. */
  lineHeight: number;
}

/** Node labels and boxes. */
export interface NodeTheme extends TextRole {
  /** Inset of the label from the label box on every side. */
  padding: number;
  /** Widest a label line may grow before an auto-sized node wraps it. */
  maxLabelWidth: number;
  /** Outline thickness. */
  strokeWidth: number;
  /** The colour of a node that names none. */
  color: PaletteKey;
  /** Side of the icon drawn with a node's label. */
  iconSize: number;
  /** Gap between that icon and the label. */
  iconGap: number;
  /** Side of the glyph of a node whose shape is `icon`, when it is sized
   *  to its label. */
  glyphSize: number;
  /** Widest a line of the label under an `icon` node's glyph may grow
   *  before it wraps. */
  maxGlyphLabelWidth: number;
  /** Gap between a glyph-like shape and the label drawn below it. */
  besideGap: number;
  /** Widest a line of a sequence note that names lifelines may grow. Such a
   *  note is stretched over the lifelines it covers, so it wraps wider than
   *  an ordinary label. */
  maxNoteWidth: number;
  /** The corner scale the built-in shapes draw from (see `ShapeCorners`),
   *  for a node whose style names no radius. It reaches layout, routing
   *  and hit testing as well as the drawing through the registry
   *  `withCorners(shapes, theme.node.radii)` gives, which every renderer
   *  here hands to each step. */
  radii: ShapeCorners;
  /** Size of the text a shape draws as one of its parts, where the shape
   *  gives none. */
  shapeTextSize: number;
}

/** Edges, their labels and arrowheads. */
export interface EdgeTheme extends TextRole {
  /** Line thickness. */
  strokeWidth: number;
  /** Radius of the rounded corners of orthogonal edges. */
  cornerRadius: number;
  /** Dash pattern of dashed edges, as `stroke-dasharray`. */
  dash: string;
  /** Dot pattern of dotted edges (`dashStyle: 'dotted'`), as
   *  `stroke-dasharray`; also of dotted outlines. */
  dot: string;
  /** Inset of a label from its backing, across and down. */
  labelPadX: number;
  labelPadY: number;
  /** Corner radius of a label's backing. */
  labelRadius: number;
  /** Whether an edge's labels are drawn on a backing that hides the line
   *  behind them; false draws the text over the line. */
  labelBacking: boolean;
  /** Widest a label line may grow before it wraps. */
  maxLabelWidth: number;
  /** Widest a sequence message's label may grow before it wraps. Layout
   *  spaces lifelines to fit it, so it can be wider than a flow label. */
  maxMessageWidth: number;
  /** Arrowhead size, as a multiple of the built-in size. */
  arrowScale: number;
  /** How every line is drawn where it crosses a line painted before it,
   *  where the line says nothing itself (`style.jumps`): `arc`, `gap` or
   *  `none`. */
  jumps: EdgeJumps;
  /** How wide a line jump is along the line, in canvas units; an arc
   *  rises half as far. */
  jumpSize: number;
}

/** Group frames and collapsed groups. */
export interface FrameTheme extends TextRole {
  strokeWidth: number;
  radius: number;
  /** Dash pattern of the frame outline; empty for a solid outline. */
  dash: string;
  /** Dot pattern of a dotted frame outline; empty takes the edges'
   *  `dot`. */
  dot: string;
  /** Inset of the title from the frame's top-left corner. */
  titleInset: number;
  /** The colour of a group that names none. */
  color: PaletteKey;
  /** Room either side of a title on its backing. */
  titlePad: number;
  /** How far the second card behind a collapsed group stands out. */
  stackOffset: number;
  /** The room inside a frame round its members, as a group's own
   *  `style.padding` gives it: one number for every side, or the sides
   *  named. A group's own padding wins. Absent: the default room, with the
   *  space above and below a title. */
  padding?: number | Padding;
}

/** Class and entity boxes. */
export interface CompartmentTheme {
  title: TextRole;
  row: TextRole;
  stereotype: TextRole;
  /** Space above and below the title block and each compartment's rows. */
  padY: number;
  /** Widest a row may grow before it wraps. */
  maxRowWidth: number;
  /** Gap between the columns of a tabulated compartment. */
  columnGap: number;
  /** Weight of a key column (`PK`, `FK`). */
  keyWeight: FontWeight;
}

/** The parts of sequence diagrams that are not nodes or edges. */
export interface SequenceTheme {
  /** A fragment's operator tab: the operator's text, its height (the room
   *  layout keeps at the fragment's top), the space either side of the
   *  text and the depth of the cut corner. */
  tab: TextRole;
  tabHeight: number;
  tabPadX: number;
  tabCut: number;
  /** Guards and section labels. */
  guard: TextRole;
  /** The dashed stem under a lifeline. */
  stemWidth: number;
  stemDash: string;
  /** Half the width of the cross that ends a destroyed lifeline. */
  destroySize: number;
  /** Height of the person figure drawn for an actor, and the gap under it. */
  actorHeight: number;
  actorGap: number;
  /** Line thickness of the person figure. */
  actorStrokeWidth: number;
  /** Dash pattern of the rule between a fragment's sections. */
  sectionDash: string;
  /** Room either side of a guard or section label on its backing, and the
   *  backing's corner radius. */
  labelPad: number;
  labelRadius: number;
  /** Corner radius of an activation bar whose style names none. */
  barRadius: number;
}

/**
 * How a mind map is drawn: a document laid out round its root. Each part
 * of the look can be turned off on its own.
 */
export interface MindmapTheme {
  /** Branches drawn as filled shapes that thin from the root outwards, in
   *  the branch's colour. False: plain lines, as in other diagrams. */
  taper: boolean;
  /** How wide a branch is where it leaves the root. */
  branchWidth: number;
  /** How much of the width before it each level out keeps, from 0 to 1. */
  branchStep: number;
  /** The least width a branch thins to. */
  branchLeast: number;
  /** A leaf with no shape of its own (a topic with no children) is its
   *  text on a line, with no box; the branch arrives at the line's near
   *  end. False: a box like the other topics. */
  underline: boolean;
  /** How thick that line is. */
  underlineWidth: number;
  /** Room between a leaf's text and the line it is drawn on. */
  underlinePadY: number;
  /** A first-level branch with no shape of its own is a pill filled with
   *  its branch's colour, its text in the colour's on-form. False: a
   *  rounded box like the other topics. */
  pills: boolean;
  /** Room either side of a pill's text, beyond the node's padding, so
   *  the text clears the rounded ends. */
  pillPadX: number;
  /** The root's text and outline, when its style names none. */
  rootFontSize: number;
  rootFontWeight: FontWeight;
  rootStrokeWidth: number;
  /** The count a folded node shows of what it hides. */
  count: TextRole;
  /** Room either side of the count, and between it and its node. */
  countPad: number;
}

/** Everything sizing and drawing need. */
export interface Theme {
  /** CSS font stacks for the font keys (`--drawsmith-font`, `--drawsmith-font-<key>`).
   *  Text in `serif`, `mono` or `rounded` is measured with a face for the
   *  first family its stack names and drawn with the stack; when the
   *  measurer has no such face it is measured and drawn in `sans`. */
  fonts: Record<FontKey, string>;
  /** The font key node labels, edge labels and frame titles are set in
   *  where the document names no font, so a theme can be all `mono`
   *  without a word in the document. A font the document names, on the
   *  element or on a run, wins. Absent: `sans`. */
  font?: FontKey;
  node: NodeTheme;
  edge: EdgeTheme;
  frame: FrameTheme;
  compartment: CompartmentTheme;
  sequence: SequenceTheme;
  mindmap: MindmapTheme;
  /** How much of a colour goes into its soft tint (node fills, mixed into
   *  the surface) and its faint tint (frame fills, mixed into the
   *  background), from 0 to 1. */
  tint: { soft: number; faint: number };
  /** Space around the drawing, inside the SVG. */
  canvasPadding: number;
  light: ThemeColors;
  dark: ThemeColors;
  /** A name a person reads for each palette key, for an editor's colour
   *  picker, such as a design system's pigment names (`rose: 'Madder'`).
   *  Nothing drawn reads it. Absent, or for a key it leaves out: the key
   *  itself. */
  paletteNames?: Partial<Record<PaletteKey, string>>;
  /**
   * How a host's marks look (see `Marks`), by word: a node or an edge
   * marked `running` is drawn with the style given for `running`. An
   * element with several words takes the styles of each, in the order
   * listed here, a later one's fields over an earlier one's. The same
   * values reach a live view, through the theme's stylesheet, and every
   * picture made with marks, through the scene; a word with no style here
   * is drawn as if unmarked, and is never in an export. Motion is not a
   * style: a page animates a mark with CSS of its own. Absent: none.
   *
   * ```ts
   * createTheme({ marks: { running: { color: 'indigo', strokeWidth: 2.5 } } });
   * ```
   */
  marks?: Readonly<Record<string, MarkStyle>>;
  /**
   * The shadows a document may name in `style.shadow`, by name: where
   * each falls and how blurred it is, the same in both modes. Its colour
   * and strength are the mode's (`light.shadows`, `dark.shadows`), and a
   * name is drawn when it has an entry here and a colour in at least one
   * mode. The default theme has `low` and `high`. Offsets reach 64 units
   * either way and a blur 64.
   *
   * ```ts
   * createTheme({
   *   shadows: { glow: { x: 0, y: 0, blur: 12 } },
   *   light: { shadows: { glow: '#3f6e9455' } },
   *   dark: { shadows: { glow: '#86b0d588' } },
   * });
   * ```
   */
  shadows?: Readonly<Record<string, Shadow>>;
}

/** The colour mode a theme is drawn in. */
export type ColorMode = 'light' | 'dark';

/** The bundled faces: Fustat, then Inter Arabic for Greek, Cyrillic and
 *  the symbols Fustat lacks (see `fonts.css`). */
const STACK =
  "Fustat, 'Inter Arabic', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

/**
 * The default theme: Lineweight's, the design system of the interface
 * round the diagram. Ink on a near-white ground (Galley) or a near-black
 * one (Lampblack), hairline frames, one line weight for what is drawn,
 * nearly square corners, quiet pigments and no second accent; the editor's
 * selection is the hand colour, the one colour kept for what a person
 * does.
 */
export const DEFAULT_THEME: Theme = {
  fonts: {
    sans: STACK,
    serif: STACK,
    mono: "'Cascadia Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    rounded: STACK,
  },
  node: {
    fontSize: 14.5,
    fontWeight: 500,
    lineHeight: 1.3,
    padding: 9,
    maxLabelWidth: 200,
    strokeWidth: 1.4,
    color: 'slate',
    iconSize: 28,
    iconGap: 6,
    glyphSize: 40,
    maxGlyphLabelWidth: 150,
    besideGap: 6,
    maxNoteWidth: 360,
    radii: DEFAULT_CORNERS,
    shapeTextSize: 12,
  },
  edge: {
    fontSize: 12.5,
    fontWeight: 500,
    lineHeight: 1.3,
    strokeWidth: 1.4,
    cornerRadius: 10,
    dash: '4 4',
    dot: '1.5 3',
    labelPadX: 6,
    labelPadY: 3,
    labelRadius: 2,
    labelBacking: true,
    maxLabelWidth: 160,
    maxMessageWidth: 260,
    arrowScale: 0.9,
    jumps: 'none',
    jumpSize: 10,
  },
  frame: {
    fontSize: 12.5,
    fontWeight: 600,
    lineHeight: 1.3,
    strokeWidth: 1,
    radius: 0,
    dash: '',
    dot: '',
    titleInset: 10,
    color: 'slate',
    titlePad: 3,
    stackOffset: 5,
  },
  sequence: {
    tab: { fontSize: 12.5, fontWeight: 600, lineHeight: 1.3 },
    tabHeight: 22,
    tabPadX: 9,
    tabCut: 7,
    guard: { fontSize: 12.5, fontWeight: 400, lineHeight: 1.3 },
    stemWidth: 1,
    stemDash: '2 4',
    destroySize: 8,
    actorHeight: 30,
    actorGap: 4,
    actorStrokeWidth: 1.4,
    sectionDash: '4 4',
    labelPad: 3,
    labelRadius: 2,
    barRadius: 2,
  },
  compartment: {
    title: { fontSize: 14, fontWeight: 700, lineHeight: 1.3 },
    row: { fontSize: 12.5, fontWeight: 400, lineHeight: 1.45 },
    stereotype: { fontSize: 11, fontWeight: 400, lineHeight: 1.3 },
    padY: 6,
    maxRowWidth: 320,
    columnGap: 14,
    keyWeight: 600,
  },
  mindmap: {
    taper: true,
    branchWidth: 6,
    branchStep: 0.6,
    branchLeast: 1.4,
    underline: true,
    underlineWidth: 1.6,
    underlinePadY: 4,
    pills: true,
    pillPadX: 7,
    rootFontSize: 17,
    rootFontWeight: 700,
    rootStrokeWidth: 2.2,
    count: { fontSize: 11, fontWeight: 600, lineHeight: 1.3 },
    countPad: 5,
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
    shadows: { low: '#19151438', high: '#1915142e' },
  },
  /* Lampblack lifts every pigment to read on its dark ground. Graphite is
     lifted with them, to the lightness of the quietest (madder), as in
     Galley it is level with the quietest there (ochre): left as it was in
     Galley, the lines drawn in it read faint on the dark ground. */
  dark: {
    background: '#1d1817',
    surface: '#1d1817',
    ink: '#ece8e8',
    muted: '#b5b0af',
    edge: '#a29d9c',
    selection: '#ff6a4d',
    guide: '#ff6a4d',
    palette: {
      slate: '#a29d9c',
      rose: '#da8184',
      amber: '#d6ac72',
      emerald: '#88b898',
      teal: '#79b8b7',
      sky: '#86b0d5',
      indigo: '#95a5c5',
      violet: '#bb95c4',
    },
    /* A shadow can only darken, and this ground is nearly black already:
       full black is what still shows on it. */
    shadows: { low: '#000000', high: '#000000' },
  },
  shadows: {
    low: { x: 0, y: 1, blur: 4 },
    high: { x: 0, y: 6, blur: 16 },
  },
};

/** Any part of a theme, at any depth. */
export type ThemeOverrides = {
  [K in keyof Theme]?: NonNullable<Theme[K]> extends string | number
    ? Theme[K]
    : DeepPartial<Theme[K]>;
};

/** An object with every field optional, at any depth. */
export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K];
};

function merge<T>(base: T, over: unknown): T {
  if (over === undefined || over === null) return base;
  if (typeof base !== 'object' || base === null || typeof over !== 'object')
    return over as T;
  const out: Record<string, unknown> = { ...(base as object) };
  for (const [k, v] of Object.entries(over as object)) {
    if (k === '__proto__' || v === undefined) continue;
    out[k] = merge((base as Record<string, unknown>)[k], v);
  }
  return out as T;
}

/**
 * A theme derived from `base` (the default theme unless given): every field
 * of `overrides` replaces the same field of `base`, at any depth.
 *
 * ```ts
 * const brand = createTheme({ light: { palette: { teal: '#0f766e' } } });
 * ```
 */
export function createTheme(
  overrides: ThemeOverrides = {},
  base: Theme = DEFAULT_THEME
): Theme {
  return merge(base, overrides);
}

/** The soft tint of a palette colour in one mode: what a node is filled
 *  with when it names a colour and no fill. */
export function softTint(
  theme: Theme,
  mode: ColorMode,
  key: PaletteKey
): string {
  const c = theme[mode];
  return mixOklab(c.palette[key], c.surface, theme.tint.soft);
}

/** The faint tint of a palette colour in one mode: what a group frame is
 *  filled with. */
export function faintTint(
  theme: Theme,
  mode: ColorMode,
  key: PaletteKey
): string {
  const c = theme[mode];
  return mixOklab(c.palette[key], c.background, theme.tint.faint);
}

/** The contrast ratio text is held to against what is behind it (WCAG 2,
 *  text under 18.66 px bold or 24 px). */
export const TEXT_CONTRAST = 4.5;

/** The most ink a text form may hold before it no longer reads as its
 *  pigment; past it, the text is muted ink instead. */
const MOST_INK = 0.5;

/** The lowest contrast of `color` against any of `grounds`. */
function worstContrast(color: string, grounds: readonly string[]): number {
  return Math.min(...grounds.map(g => contrast(color, g)));
}

/**
 * The least share of `ink` (in hundredths, from 0 to 1) that, mixed into
 * `color` in Oklab, reads at `TEXT_CONTRAST` against every ground the text
 * may sit on, one list per colour mode with that mode's ink; undefined when
 * not even the ink itself does. This is how a pigment gets its text form:
 * the pigment, darkened (or lightened, in a dark mode) towards the ink just
 * as far as it must.
 */
export function inkShare(
  color: string,
  modes: readonly { ink: string; grounds: readonly string[] }[]
): number | undefined {
  for (let n = 0; n <= 100; n++)
    if (
      modes.every(
        m =>
          worstContrast(mixOklab(m.ink, color, n / 100), m.grounds) >=
          TEXT_CONTRAST
      )
    )
      return n / 100;
  return undefined;
}

/**
 * The text form of a palette colour in one mode (`--drawsmith-<key>-ink`):
 * what text that names a coloured thing (a frame's title) is drawn in, so
 * it stays tied to its colour and still reads. It is the colour mixed
 * towards the mode's ink by the least share that reaches `TEXT_CONTRAST`
 * on the background and on the colour's own soft and faint tints; when
 * that would take more than half ink, it is the muted ink, or the ink
 * where even muted text would not read.
 */
export function inkTint(
  theme: Theme,
  mode: ColorMode,
  key: PaletteKey
): string {
  const c = theme[mode];
  const grounds = [
    c.background,
    softTint(theme, mode, key),
    faintTint(theme, mode, key),
  ];
  const share = inkShare(c.palette[key], [{ ink: c.ink, grounds }]);
  if (share !== undefined && share <= MOST_INK)
    return mixOklab(c.ink, c.palette[key], share);
  return worstContrast(c.muted, grounds) >= TEXT_CONTRAST ? c.muted : c.ink;
}

/**
 * The share of ink in the text form of an author's hex colour, which has no
 * variable: the colour is written as `color-mix(in oklab, <hex> <100 -
 * share>%, var(--drawsmith-ink))`, which follows the mode through the ink,
 * so one share must serve both modes, against the background and the
 * colour's soft and faint tints in each. Undefined when no share up to
 * half ink does: the text is then the muted ink.
 */
export function hexInkShare(theme: Theme, hex: string): number | undefined {
  const modes = (['light', 'dark'] as const).map(mode => {
    const c = theme[mode];
    return {
      ink: c.ink,
      grounds: [
        c.background,
        mixOklab(hex, c.surface, theme.tint.soft),
        mixOklab(hex, c.background, theme.tint.faint),
      ],
    };
  });
  const share = inkShare(hex, modes);
  return share !== undefined && share <= MOST_INK ? share : undefined;
}

/**
 * The ink on a palette colour used as a solid fill, in one mode
 * (`--drawsmith-<key>-on`): of the theme's two inks, the one that reads
 * better on the colour, as `inkOnFill` chooses for an author's hex fill.
 */
export function onTint(theme: Theme, mode: ColorMode, key: PaletteKey): string {
  const fill = theme[mode].palette[key];
  const dark = theme.light.ink;
  const light = theme.dark.ink;
  return contrast(light, fill) > contrast(dark, fill) ? light : dark;
}

/** One palette colour as a mode draws it, in plain hex values. */
export interface SwatchColors {
  /** The colour itself (`--drawsmith-<key>`). */
  color: string;
  /** Its text form, for words in the colour (`--drawsmith-<key>-ink`). */
  ink: string;
  /** The ink that reads on the colour used as a solid fill
   *  (`--drawsmith-<key>-on`). */
  on: string;
}

/** One palette colour of a theme, for a page that draws its swatches. */
export interface Swatch {
  /** The palette key a document names. */
  key: PaletteKey;
  /** The name a person reads for it: the theme's `paletteNames`, else
   *  the key. */
  name: string;
  /** The colour in the light mode. */
  light: SwatchColors;
  /** The colour in the dark mode. */
  dark: SwatchColors;
}

/**
 * The theme's palette as data, in `PALETTE_KEYS` order: each key with its
 * name and the values its variables take in both modes, worked out as the
 * stylesheet works them out, so a swatch drawn from it matches the
 * diagram.
 *
 * ```ts
 * for (const s of themeSwatches(theme)) drawSwatch(s.name, s.light.color, s.light.on);
 * ```
 */
export function themeSwatches(theme: Theme): Swatch[] {
  const colors = (mode: ColorMode, key: PaletteKey): SwatchColors => ({
    color: theme[mode].palette[key],
    ink: inkTint(theme, mode, key),
    on: onTint(theme, mode, key),
  });
  return PALETTE_KEYS.map(key => ({
    key,
    name: theme.paletteNames?.[key] ?? key,
    light: colors('light', key),
    dark: colors('dark', key),
  }));
}

/** Text colours for a fill that does not follow the theme. */
export interface FixedInk {
  /** Labels and titles. */
  ink: string;
  /** Secondary text: stereotypes and key columns. */
  muted: string;
}

/**
 * The text colours for an author's hex fill, which does not follow the
 * theme, so its text must not either: of the theme's two inks (the light
 * mode's dark one and the dark mode's light one, as plain values), the one
 * with the higher WCAG contrast ratio against the fill. Muted text is that
 * ink mixed towards the fill, a quarter of the way at most and only as far
 * as it still reads at `TEXT_CONTRAST`; on a fill that leaves no room it is
 * the ink itself.
 *
 * A fill that is mostly transparent (alpha under one half) lets the canvas
 * show through, and the canvas follows the theme, so it gives `undefined`:
 * keep the theme's ink. Otherwise the fill is laid over both modes'
 * backgrounds and the ink whose worse contrast of the two is higher wins,
 * so a half-transparent fill reads in either mode; when the theme's own
 * ink, which changes with the mode, reads better than either, it gives
 * `undefined` too.
 */
export function inkOnFill(theme: Theme, fill: string): FixedInk | undefined {
  if (alphaOf(fill) < 0.5) return undefined;
  const grounds = [
    over(fill, theme.light.background),
    over(fill, theme.dark.background),
  ];
  const dark = theme.light.ink;
  const light = theme.dark.ink;
  const ink =
    worstContrast(light, grounds) > worstContrast(dark, grounds) ? light : dark;
  if (alphaOf(fill) < 1) {
    const following = Math.min(
      contrast(dark, grounds[0] as string),
      contrast(light, grounds[1] as string)
    );
    if (following > worstContrast(ink, grounds)) return undefined;
  }
  let share = 0.25;
  while (
    share > 0 &&
    worstContrast(mixOklab(ink, grounds[0] as string, 1 - share), grounds) <
      TEXT_CONTRAST
  )
    share = Math.round((share - 0.01) * 100) / 100;
  return {
    ink,
    muted: share > 0 ? mixOklab(ink, grounds[0] as string, 1 - share) : ink,
  };
}
