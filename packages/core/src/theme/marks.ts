import { PALETTE_KEYS } from '../model/constants';
import type { Color, DashStyle } from '../model/types';
import { isHexColor } from './color';
import { inkOnFill, type Theme } from './theme';

/*
 * How a mark looks: a host's word on a drawn element (`running`,
 * `flowing`) given a style in the theme, with the names and values the
 * document's own `style` uses. One resolution, `markLooks`, feeds both
 * ways a mark is drawn: the scene pass an export draws through
 * (`markScene`), and the rules a live view's stylesheet carries
 * (`markCss`), keyed on `data-drawsmith-mark` and on the pieces the scene
 * tags with `data-drawsmith-piece`. Both read the table `PIECE_PAINT`, so
 * a picture and the page cannot disagree about what a piece takes.
 */

/**
 * How elements marked with one word look, in the theme's `marks`. Each
 * field means what the field of the same name means in the document's
 * own `style`; a field left out leaves the element as drawn. Colours are
 * palette keys, which follow the theme and the mode, or hex colours.
 */
export interface MarkStyle {
  /** A node's outline, or an edge's line and arrowheads. */
  color?: Color;
  /** A node's fill, used as given (a palette key fills with the colour
   *  itself, not its tint). Without `textColor`, the label inside takes
   *  the ink that reads on it, as it does on a fill the document gives. */
  fill?: Color;
  /** The text of the element's label. */
  textColor?: Color;
  /** The thickness of a node's outline or an edge's line, in canvas
   *  units. Arrowheads keep the size they were drawn at. */
  strokeWidth?: number;
  /** True draws the outline or line dashed, in the theme's `edge.dash`
   *  pattern; false draws it solid. */
  dash?: boolean;
  /** How a dashed outline or line is broken: `dashed` in the theme's
   *  `edge.dash` pattern, `dotted` in its `edge.dot` pattern. It changes
   *  nothing unless `dash` is true. Absent: `dashed`. */
  dashStyle?: DashStyle;
}

/** One kind of drawn piece a mark styles, as the scene tags it with
 *  `data-drawsmith-piece` (an element may carry two, space-separated):
 *  `outline`, a node's outline; `line`, an edge's line or a line of a
 *  node's shape; `solid`, something filled in the line's colour (a filled
 *  arrowhead, a solid part of a shape, a shape's own text); `stroke`,
 *  something outlined in the line's colour at its own weight (an open or
 *  hollow arrowhead, a divider, an actor's figure); `label`, a line of a
 *  node's label inside its outline, on its fill; `caption`, a line of
 *  text on the canvas or a backing (an edge's label, a label drawn under
 *  its node). */
export type MarkPiece =
  | 'outline'
  | 'line'
  | 'solid'
  | 'stroke'
  | 'label'
  | 'caption';

/** Every piece, in the order rules are written. */
export const MARK_PIECES: readonly MarkPiece[] = [
  'outline',
  'line',
  'solid',
  'stroke',
  'label',
  'caption',
];

/** A mark's style resolved to the values drawn: CSS colours
 *  (`var(--drawsmith-<key>)` or hex), a number, a dash pattern or
 *  `none`. */
export interface MarkLook {
  /** The line colour. */
  stroke?: string;
  fill?: string;
  /** The text colour the style names. */
  text?: string;
  /** Text on the fill: the text colour the style names, else the ink
   *  that reads on the style's fill. */
  ink?: string;
  strokeWidth?: number;
  dash?: string;
}

/** An attribute a mark sets, as the scene spells it. */
export type MarkAttribute =
  | 'stroke'
  | 'fill'
  | 'strokeWidth'
  | 'strokeDasharray';

/** For each piece, which attribute takes which value of a look. */
export const PIECE_PAINT: Readonly<
  Record<MarkPiece, readonly (readonly [MarkAttribute, keyof MarkLook])[]>
> = {
  outline: [
    ['stroke', 'stroke'],
    ['fill', 'fill'],
    ['strokeWidth', 'strokeWidth'],
    ['strokeDasharray', 'dash'],
  ],
  line: [
    ['stroke', 'stroke'],
    ['strokeWidth', 'strokeWidth'],
    ['strokeDasharray', 'dash'],
  ],
  solid: [['fill', 'stroke']],
  stroke: [['stroke', 'stroke']],
  label: [['fill', 'ink']],
  caption: [['fill', 'text']],
};

/** The CSS property of each attribute. */
export const MARK_CSS: Readonly<Record<MarkAttribute, string>> = {
  stroke: 'stroke',
  fill: 'fill',
  strokeWidth: 'stroke-width',
  strokeDasharray: 'stroke-dasharray',
};

/** A word a mark may hold (see `Marks`): what a theme's key must be to
 *  be drawn, since it is written into a selector. */
const WORD = /^[A-Za-z0-9-]{1,32}$/;

const KEYS: ReadonlySet<string> = new Set(PALETTE_KEYS);

function colorOf(c: unknown): string | undefined {
  if (typeof c !== 'string') return undefined;
  if (KEYS.has(c)) return `var(--drawsmith-${c})`;
  return isHexColor(c) ? c : undefined;
}

/** The ink on a fill, as the scene chooses it for a fill the document
 *  gives: a palette key's `-on` form, or for a hex colour the fixed ink
 *  that reads on it; undefined where the theme's own ink is kept. */
function inkOn(theme: Theme, fill: Color): string | undefined {
  if (KEYS.has(fill)) return `var(--drawsmith-${fill}-on)`;
  return inkOnFill(theme, fill)?.ink;
}

function lookOfStyle(theme: Theme, style: MarkStyle): MarkLook {
  const look: MarkLook = {};
  const stroke = colorOf(style.color);
  const fill = colorOf(style.fill);
  const text = colorOf(style.textColor);
  if (stroke) look.stroke = stroke;
  if (fill) look.fill = fill;
  if (text) look.text = text;
  const ink = text ?? (fill ? inkOn(theme, style.fill as Color) : undefined);
  if (ink) look.ink = ink;
  const w = style.strokeWidth;
  if (typeof w === 'number' && Number.isFinite(w) && w >= 0)
    look.strokeWidth = Math.round(w * 100) / 100;
  if (style.dash === true)
    look.dash =
      (style.dashStyle === 'dotted'
        ? theme.edge.dot
        : theme.edge.dash
      ).trim() || 'none';
  else if (style.dash === false) look.dash = 'none';
  return look;
}

const LOOKS = new WeakMap<Theme, readonly (readonly [string, MarkLook])[]>();

/**
 * The theme's marks resolved, in the order the theme lists them, leaving
 * out words that are not words a mark may hold and styles that set
 * nothing that can be drawn. Made once per theme object.
 */
export function markLooks(
  theme: Theme
): readonly (readonly [string, MarkLook])[] {
  let looks = LOOKS.get(theme);
  if (!looks) {
    const out: [string, MarkLook][] = [];
    for (const [word, style] of Object.entries(theme.marks ?? {})) {
      if (!WORD.test(word) || typeof style !== 'object' || style === null)
        continue;
      const look = lookOfStyle(theme, style);
      if (Object.keys(look).length) out.push([word, look]);
    }
    looks = out;
    LOOKS.set(theme, looks);
  }
  return looks;
}

/**
 * How an element marked `mark` (one or more words) looks: the styles of
 * its words that the theme gives, in the order the theme lists them, a
 * later one's fields over an earlier one's. Undefined when the theme
 * styles none of them.
 */
export function markLook(theme: Theme, mark: string): MarkLook | undefined {
  const words = new Set(mark.split(' '));
  let look: MarkLook | undefined;
  for (const [word, own] of markLooks(theme))
    if (words.has(word)) look = { ...look, ...own };
  return look;
}

/**
 * The rules that draw the theme's marks on a live page: for each word and
 * each piece its style reaches, the piece's attributes inside an element
 * whose `data-drawsmith-mark` holds the word, under `scope` (a selector;
 * absent, the whole page). Rules follow the theme's order, so where two
 * words set one property, the later in the theme wins, as in the scene
 * pass. Empty for a theme with no marks.
 */
export function markCss(theme: Theme, scope?: string): string {
  const pre = scope ? `${scope} ` : '';
  let out = '';
  for (const [word, look] of markLooks(theme))
    for (const piece of MARK_PIECES) {
      const decls: string[] = [];
      for (const [attr, from] of PIECE_PAINT[piece]) {
        const v = look[from];
        if (v !== undefined) decls.push(`${MARK_CSS[attr]}:${v}`);
      }
      if (decls.length)
        out += `${pre}[data-drawsmith-mark~="${word}"] [data-drawsmith-piece~="${piece}"]{${decls.join(';')}}\n`;
    }
  return out;
}
