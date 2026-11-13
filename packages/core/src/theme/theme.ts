import type { FontKey, FontWeight, PaletteKey } from '../model/types';
import { DEFAULT_CORNERS, type ShapeCorners } from '../shapes/corners';
import { alphaOf, contrast, mixOklab, over } from './color';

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
  /** The canvas behind everything (`--drawsmith-bg`). */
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
  /** Room kept for an icon glyph above the label. */
  iconSize: number;
  /** Gap between the icon and the top of the box. */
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
  /** Inset of a label from its backing, across and down. */
  labelPadX: number;
  labelPadY: number;
  /** Corner radius of a label's backing. */
  labelRadius: number;
  /** Widest a label line may grow before it wraps. */
  maxLabelWidth: number;
  /** Widest a sequence message's label may grow before it wraps. Layout
   *  spaces lifelines to fit it, so it can be wider than a flow label. */
  maxMessageWidth: number;
  /** Arrowhead size, as a multiple of the built-in size. */
  arrowScale: number;
}

/** Group frames and collapsed groups. */
export interface FrameTheme extends TextRole {
  strokeWidth: number;
  radius: number;
  /** Dash pattern of the frame outline; empty for a solid outline. */
  dash: string;
  /** Inset of the title from the frame's top-left corner. */
  titleInset: number;
  /** The colour of a group that names none. */
  color: PaletteKey;
  /** Room either side of a title on its backing. */
  titlePad: number;
  /** How far the second card behind a collapsed group stands out. */
  stackOffset: number;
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
  /** Height of the person mark drawn for an actor, and the gap under it. */
  actorHeight: number;
  actorGap: number;
  /** Line thickness of the person mark. */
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

/** Everything sizing and drawing need. */
export interface Theme {
  /** CSS font stacks for the font keys (`--drawsmith-font`, `--drawsmith-font-<key>`).
   *  Text in `serif`, `mono` or `rounded` is measured with a face for the
   *  first family its stack names and drawn with the stack; when the
   *  measurer has no such face it is measured and drawn in `sans`. */
  fonts: Record<FontKey, string>;
  node: NodeTheme;
  edge: EdgeTheme;
  frame: FrameTheme;
  compartment: CompartmentTheme;
  sequence: SequenceTheme;
  /** How much of a colour goes into its soft tint (node fills, mixed into
   *  the surface) and its faint tint (frame fills, mixed into the
   *  background), from 0 to 1. */
  tint: { soft: number; faint: number };
  /** Space around the drawing, inside the SVG. */
  canvasPadding: number;
  light: ThemeColors;
  dark: ThemeColors;
}

/** The colour mode a theme is drawn in. */
export type ColorMode = 'light' | 'dark';

const STACK =
  "'Inter Arabic', Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

/** The default theme. */
export const DEFAULT_THEME: Theme = {
  fonts: {
    sans: STACK,
    serif: "Georgia, 'Times New Roman', serif",
    mono: "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace",
    rounded: `ui-rounded, ${STACK}`,
  },
  node: {
    fontSize: 15,
    fontWeight: 500,
    lineHeight: 1.3,
    padding: 8,
    maxLabelWidth: 200,
    strokeWidth: 1.6,
    color: 'teal',
    iconSize: 28,
    iconGap: 9,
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
    strokeWidth: 1.6,
    cornerRadius: 8,
    dash: '6 5',
    labelPadX: 6,
    labelPadY: 3,
    labelRadius: 5,
    maxLabelWidth: 160,
    maxMessageWidth: 260,
    arrowScale: 1,
  },
  frame: {
    fontSize: 13,
    fontWeight: 600,
    lineHeight: 1.3,
    strokeWidth: 1.6,
    radius: 12,
    dash: '7 6',
    titleInset: 12,
    color: 'slate',
    titlePad: 3,
    stackOffset: 5,
  },
  sequence: {
    tab: { fontSize: 13, fontWeight: 600, lineHeight: 1.3 },
    tabHeight: 22,
    tabPadX: 9,
    tabCut: 7,
    guard: { fontSize: 12.5, fontWeight: 400, lineHeight: 1.3 },
    stemWidth: 1.4,
    stemDash: '4 5',
    destroySize: 8,
    actorHeight: 30,
    actorGap: 4,
    actorStrokeWidth: 1.6,
    sectionDash: '6 4',
    labelPad: 3,
    labelRadius: 3,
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
  tint: { soft: 0.2, faint: 0.07 },
  canvasPadding: 24,
  light: {
    background: '#f4f6f6',
    surface: '#ffffff',
    ink: '#14201f',
    muted: '#5c6b6a',
    edge: '#5d6c6a',
    selection: '#2563eb',
    guide: '#d6336c',
    palette: {
      teal: '#0d9488',
      indigo: '#4f5bd5',
      amber: '#bd7710',
      rose: '#c2456a',
      emerald: '#2f9e63',
      slate: '#556170',
      violet: '#7c53c9',
      sky: '#2b7fb8',
    },
  },
  dark: {
    background: '#0e1514',
    surface: '#16201f',
    ink: '#e7edec',
    muted: '#93a1a0',
    edge: '#8f9e9c',
    selection: '#7aa7ff',
    guide: '#f472a6',
    palette: {
      teal: '#2dd4bf',
      indigo: '#8b93f0',
      amber: '#e0a94a',
      rose: '#e07394',
      emerald: '#5bc98a',
      slate: '#93a1b0',
      violet: '#b79cf0',
      sky: '#6cb6e0',
    },
  },
};

/** Any part of a theme, at any depth. */
export type ThemeOverrides = {
  [K in keyof Theme]?: Theme[K] extends string | number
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
 * ink mixed a quarter of the way into the fill.
 *
 * A fill that is mostly transparent (alpha under one half) lets the canvas
 * show through, and the canvas follows the theme, so it gives `undefined`:
 * keep the theme's ink. Otherwise the fill is laid over both modes'
 * backgrounds and the ink whose worse contrast of the two is higher wins,
 * so a half-transparent fill reads in either mode.
 */
export function inkOnFill(theme: Theme, fill: string): FixedInk | undefined {
  if (alphaOf(fill) < 0.5) return undefined;
  const grounds = [
    over(fill, theme.light.background),
    over(fill, theme.dark.background),
  ];
  const worst = (ink: string): number =>
    Math.min(...grounds.map(g => contrast(ink, g)));
  const dark = theme.light.ink;
  const light = theme.dark.ink;
  const ink = worst(light) > worst(dark) ? light : dark;
  return { ink, muted: mixOklab(ink, grounds[0] as string, 0.75) };
}
