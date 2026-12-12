import type {
  EdgeLabelSizes,
  GroupTitleSize,
  NodeSize,
  Size,
  Sizes,
} from '../../geometry/types';
import type { Kind } from '../../kinds/kind';
import type { KindLook } from '../../kinds/look';
import { laidOutAs } from '../../model/layout-of';
import { kindWithin } from '../../model/region-doc';
import { readRows } from '../../model/rows';
import { foldedInto, type MindRole, mindRoles } from '../../model/tree-doc';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  FontKey,
  IconPlace,
  Id,
  NodeStyle,
  TextRun,
} from '../../model/types';
import type { DefaultLayout } from '../../parts/layouts';
import { registryOf } from '../../shapes/given';
import type { ShapeRegistry } from '../../shapes/registry';
import { minSizeOf } from '../../shapes/registry';
import type { ShapeBox, ShapeDefinition } from '../../shapes/types';
import { roundPx } from '../../text/rules';
import type { TextMeasurer } from '../../text/types';
import { breakUnits } from '../../text/wrap';
import { DEFAULT_THEME, type Theme } from '../../theme/theme';
import type { NodeSizer } from '../drawing-options';
import {
  drawsActorMark,
  glyphFor,
  ICON_STAND_IN,
  type IconSet,
  iconsFor,
  type ReadGlyph,
} from '../icons';
import { visibility } from '../visibility';
import { angleNotes, flipNotes } from './angle-notes';
import {
  contentBox,
  fitsOutline,
  growToFit,
  holds,
  type Insets,
  nodePadding,
} from './fit';
import {
  defaultFont,
  type FontMeasurer,
  firstFamily,
  fontMeasurer,
  isFontKey,
} from './fonts';
import { iconNotes } from './icon-notes';
import { kindLooks } from './kind-look';
import type { MeasureNote } from './not-drawn';
import { NOT_DRAWN, notDrawnNotes } from './not-drawn';
import {
  type BlockRun,
  layoutRich,
  type RichSource,
  richCut,
  richWidth,
} from './rich';
import { shadowNotes } from './shadow-notes';
import { shapeNotes } from './shape-notes';
import {
  clampText,
  fontFor,
  layoutText,
  type TextBlock,
  type TextFont,
  textStyle,
} from './text-block';

/** Where a node's label is drawn. */
export type LabelPlacement = 'inside' | 'below';

/** One compartment of a class or entity box, laid out. */
export interface CompartmentText {
  /** Each row's cells: one cell, or one per column when the rows are a
   *  table (see `readRows`). */
  rows: TextBlock[][];
  /** Where each column starts, from the left of the content. */
  columns: number[];
  /** True when the table's first column holds its keys (`PK`, `FK`,
   *  `UK`), which are drawn muted. */
  key?: true;
  /** Top of the compartment, from the top of the box. */
  y: number;
  /** Its height, rule to rule. */
  h: number;
}

/** The icon drawn for a node, placed in its box. */
export interface NodeIcon {
  /** The glyph, read and checked: path commands and numbers only, and
   *  hex colours. */
  glyph: ReadGlyph;
  /** Side of the square the glyph is drawn in, in canvas units. */
  size: number;
  /** For a node whose shape is `icon` and for an actor: the top of that
   *  square, from the top of the box. Any other node's icon is one block
   *  with its words, placed by the node's alignment (`iconBlock`). */
  y: number;
  /** Room between the glyph and the words, 0 when there are none. */
  gap: number;
  /** Where the glyph stands by the words: above them, or before or after
   *  them as they are read. */
  place: IconPlace;
}

/**
 * The size of an icon and a node's words as one block: the glyph above the
 * words, or beside them, with its gap. Sizing fits the block in the node
 * and the scene places it by the node's alignment, so both ask here.
 * Without an icon the block is the words.
 * @internal
 */
export function iconBlock(
  icon: Pick<NodeIcon, 'size' | 'gap' | 'place'> | undefined,
  words: Size
): Size {
  if (!icon) return words;
  return icon.place === 'above'
    ? { w: Math.max(icon.size, words.w), h: icon.size + icon.gap + words.h }
    : { w: icon.size + icon.gap + words.w, h: Math.max(icon.size, words.h) };
}

/** A node's text, ready to draw. */
export interface NodeText {
  id: Id;
  /** The shape the node is drawn as: its own, or `round` for an `icon`
   *  node whose glyph cannot be drawn. */
  shape: string;
  /** Inside the box, or below it for glyph-like shapes with no room. */
  placement: LabelPlacement;
  label: TextBlock;
  /** `«stereotype»`, drawn above the label or the title. */
  stereotype?: TextBlock;
  /** Room kept above the label, from the top of the box, for the glyph of
   *  a node whose shape is `icon` and for an actor's head. 0 for any other
   *  node, whose icon is part of its block of words. */
  iconRoom: number;
  /** The icon to draw, when the icon set gives one for the node's icon. */
  icon?: NodeIcon;
  /** Class and entity boxes: the height of the title block, and the
   *  compartments under it. */
  header?: number;
  compartments?: CompartmentText[];
  /** `actor` for a lifeline whose icon is `user`: no box, and a head above
   *  the name, the set's `user` glyph in `icon` or else a built-in stick
   *  figure. */
  figure?: 'actor';
  /** Fragments: the guard, and each later section's label. */
  guard?: TextBlock;
  branches?: TextBlock[];
  /** A mind map's leaf drawn as its text on a line along the bottom of its
   *  box, with no outline. */
  underline?: boolean;
  /** A folded node: the count of the nodes its branch hides. */
  count?: TextBlock;
  /** A mind map's topic drawn in its branch's look: `root` bolder,
   *  `branch` (first level) as a pill filled with the branch colour. A
   *  node its kind's look fills solid is drawn as `branch` too. */
  look?: 'root' | 'branch';
  /** The style the node is drawn in where its kind's look gave one: the
   *  look's, with the node's own laid over it. Absent: the node's own. */
  styled?: NodeStyle;
}

/** An edge's labels, ready to draw. */
export interface EdgeText {
  id: Id;
  label?: TextBlock;
  fromLabel?: TextBlock;
  toLabel?: TextBlock;
}

/** A shortened form of a title and its measured width.
 *  @internal */
export interface TitleCut {
  text: string;
  w: number;
  /** A title in several looks: the cut's runs, its ellipsis the last. */
  runs?: BlockRun[];
}

/** A group's title, ready to draw. */
export interface GroupText {
  id: Id;
  title?: TextBlock;
  /** For a frame: its title's first line cut short after each grapheme and
   *  ended with an ellipsis, shortest first, so the scene can fit the title
   *  to a frame narrower than it without measuring. */
  cuts?: TitleCut[];
}

/** What sizing produces: the sizes layout needs, and the text the scene
 *  draws, both in document order. Plain JSON. */
export interface Measured {
  sizes: Sizes;
  nodes: NodeText[];
  edges: EdgeText[];
  groups: GroupText[];
  /** One note for each font the document names that the measurer has no
   *  face for, in the order first met, with the first element whose text
   *  names it as `id`, and a sentence naming the font and the elements;
   *  then one `font-face-missing` note for each weight and style of a
   *  family the measurer has no face for (see `TextMeasurer.missingFace`);
   *  then one `icon-not-drawn` note for each icon name a visible node uses
   *  that no icon set given draws; then one `not-drawn` note for each element that sets a field this
   *  release reads but does not draw (see `NOT_DRAWN`). Layout's notes have
   *  the same shape. */
  notes: MeasureNote[];
  /** True when every label was measured from a table, in the face it is
   *  drawn in, with no character estimated: then the text fits its box
   *  wherever it is drawn with the fonts the measurer was made from. */
  deterministic: boolean;
}

/** A font that no face measured; see `fonts.ts` for how its text is
 *  drawn. */
type FontNote = Measured['notes'][number];

/** What sizing reads besides the document. */
export interface MeasureOptions {
  /** The shapes the document is drawn with: a registry from
   *  `shapeRegistry`, or the host's list of definitions, which is made
   *  into one (once per array). A list that cannot be used throws a
   *  `DefinitionsError`. */
  shapes: ShapeRegistry | readonly ShapeDefinition[];
  /** Measures text. Pass the table measurer from `@drawsmith/core/text` for
   *  sizes that are the same in every engine. */
  measurer: TextMeasurer;
  /** Absent: the default theme. */
  theme?: Theme;
  /** The icons that will be drawn, after those the document carries
   *  itself (`DiagramDoc.icons`). Absent: only the document's own, so a
   *  node naming any other icon is sized and drawn as if it had none. */
  icons?: IconSet;
  /** The size of nodes whose drawing is the host's own; see
   *  `NodeSizer`. */
  nodeSize?: NodeSizer | undefined;
  /** The layout of a document that names none; see
   *  `DrawingOptions.defaultLayout`. Give every step the same. */
  defaultLayout?: DefaultLayout | undefined;
  /** The host's own kinds; see `DrawingOptions.kinds`. Give every step
   *  the same. */
  kinds?: readonly Kind[] | undefined;
  /** The look of a node measured away from the document it stands in,
   *  asked in place of the kinds' own `look`: undefined for a node no
   *  kind gives a look.
   *  @internal */
  lookOf?: ((node: DiagramNode) => KindLook | undefined) | undefined;
}

/**
 * Glyph-like shapes whose figure leaves no room for text: their label is drawn
 * below the box, centred, and their box keeps its size.
 * @internal
 */
export const LABEL_BELOW: ReadonlySet<string> = new Set([
  'initial',
  'final',
  'bar',
  'or',
  'summing',
  'lollipop',
  'socket',
  'boundary',
  'control',
  'entityCircle',
  'hourglass',
]);

/** Wider than any label, so a line breaks only where the text says. */
const UNBOUNDED = 100_000;

interface Ctx {
  /** The document, with the layout it is drawn in named. */
  doc: DiagramDoc;
  shapes: ShapeRegistry;
  measurer: FontMeasurer;
  theme: Theme;
  /** The font where an element names none (`defaultFont`). */
  font: FontKey;
  icons: IconSet | undefined;
  blocks: Map<string, TextBlock>;
}

/** A label's words: plain text, or text in several looks. */
type Words = string | RichSource;

/** The plain text of a label's words. */
function plain(words: Words): string {
  return typeof words === 'string' ? words : words.text;
}

/** A label's words as sizing reads them: with its runs when it has any
 *  that spell it. */
function wordsOf(
  label: string | undefined,
  runs: readonly TextRun[] | undefined
): Words {
  const text = label ?? '';
  return runs && runs.length > 0 && text !== '' ? { text, runs } : text;
}

function text(
  ctx: Ctx,
  s: Words,
  maxWidth: number,
  font: TextFont,
  lineHeight: number
): TextBlock {
  /* Line breaks depend only on the text, the font and the width rounded as
     `wrap` rounds it, so a trial wrap is made once per call to `measure`.
     Blocks are never changed after they are made, so sharing one is safe. */
  const rich = typeof s === 'string' ? '' : `|${JSON.stringify(s.runs)}`;
  const key = `${roundPx(Math.max(1, maxWidth))}|${font.size}|${font.weight}|${font.italic ? 1 : 0}|${font.family ?? ''}|${lineHeight}|${plain(s)}${rich}`;
  let block = ctx.blocks.get(key);
  if (!block) {
    block =
      typeof s === 'string'
        ? layoutText(s, maxWidth, font, lineHeight, ctx.measurer)
        : layoutRich(s, maxWidth, font, lineHeight, ctx.measurer);
    ctx.blocks.set(key, block);
  }
  return block;
}

/** The widest unit a label's lines may break between, set alone. */
function widestUnit(ctx: Ctx, words: Words, font: TextFont): number {
  const s = plain(words);
  const style = textStyle(font);
  const breaks = /\r?\n/g;
  let widest = 0;
  let start = 0;
  for (;;) {
    const m = breaks.exec(s);
    const end = m ? m.index : s.length;
    let at = start;
    for (const unit of breakUnits(s.slice(start, end))) {
      const from = at;
      at += unit.length;
      const trimmed = unit.trimEnd();
      widest = Math.max(
        widest,
        typeof words === 'string'
          ? ctx.measurer.measure(trimmed, style)
          : richWidth(words, font, from, from + trimmed.length, ctx.measurer)
      );
    }
    if (!m) break;
    start = end + m[0].length;
  }
  return widest;
}

/** Stacks blocks: the widest, and their heights together. */
function stack(...blocks: (TextBlock | undefined)[]): Size {
  let w = 0;
  let h = 0;
  for (const b of blocks)
    if (b) {
      w = Math.max(w, b.w);
      h += b.h;
    }
  return { w, h };
}

function stereotypeBlock(ctx: Ctx, node: DiagramNode): TextBlock | undefined {
  if (!node.stereotype) return undefined;
  const role = ctx.theme.compartment.stereotype;
  const font = {
    ...fontFor(role, { font: node.style?.font }, ctx.font),
    italic: true,
  };
  return text(ctx, `«${node.stereotype}»`, UNBOUNDED, font, role.lineHeight);
}

/**
 * The line breaks at the narrowest whole width above `lo`, up to `hi`, that
 * breaks `label` into at most `lines` lines.
 *
 * When no word is wider than `lo`, wrapping at any width from the widest
 * line it made up to the width it was made at gives the same lines (every
 * line still fits, and the word after each still does not). So the search
 * jumps straight below the widest line each time, which takes a wrap or two
 * where halving the range takes eight, and lands on the same answer.
 * Otherwise words are split by width and the range is halved.
 */
function narrowest(
  ctx: Ctx,
  label: Words,
  font: TextFont,
  lineHeight: number,
  lines: number,
  lo: number,
  hi: number,
  wholeWords: boolean
): TextBlock {
  if (
    wholeWords &&
    Number.isInteger(lo) &&
    Number.isInteger(hi) &&
    hi - lo < 512
  ) {
    let t = text(ctx, label, hi, font, lineHeight);
    let b = hi;
    for (;;) {
      const next = Math.min(b, Math.ceil(t.w - 1e-9)) - 1;
      if (next <= lo) return t;
      const u = text(ctx, label, next, font, lineHeight);
      if (u.lines.length > lines) return t;
      t = u;
      b = next;
    }
  }
  let best = text(ctx, label, hi, font, lineHeight);
  let a = lo;
  let b = hi;
  for (let i = 0; i < 9 && b - a > 1; i++) {
    const mid = Math.floor((a + b) / 2);
    const t = text(ctx, label, mid, font, lineHeight);
    if (t.lines.length <= lines) {
      best = t;
      b = mid;
    } else a = mid;
  }
  return best;
}

interface Fitted {
  size: Size;
  label: TextBlock;
}

/**
 * The size of an auto-sized node and its label's line breaks. Every way of
 * breaking the label into lines, from the fewest lines (each line up to the
 * theme's widest label) to the most (each line as wide as the shape's
 * default content box), is tried at its narrowest width, and the one whose
 * box is smallest wins, with boxes far from the shape's own proportions
 * counted as larger. Short labels keep the default size; long ones grow
 * towards a balanced box rather than one long line.
 */
function fitLabel(
  ctx: Ctx,
  def: ShapeDefinition,
  node: DiagramNode,
  label: Words,
  font: TextFont,
  lineHeight: number,
  pad: Insets,
  iconRoom: number,
  icon: NodeIcon | undefined,
  stereotype: TextBlock | undefined,
  start: Size,
  free: { w: boolean; h: boolean },
  maxWidth: number,
  fewestLines: boolean
): Fitted {
  /* An icon and the words are one block: the box is fitted to the block,
     and the words wrap in what the glyph leaves them. */
  const beside = icon && icon.place !== 'above' ? icon.size + icon.gap : 0;
  const over = icon && icon.place === 'above' ? icon.size + icon.gap : 0;
  const blockH = (words: number): number =>
    iconBlock(icon, { w: 0, h: words }).h;
  const content = (w: number, h: number, words: number): ShapeBox => {
    const c = contentBox(def, node, w, h, pad, iconRoom, blockH(words));
    return { x: c.x, y: c.y, w: c.w - beside, h: c.h - over };
  };
  const lh = roundPx(font.size * lineHeight);
  const stH = stereotype?.h ?? 0;
  const needOf = (t: TextBlock): Size => {
    const need = stack(stereotype, t);
    if (icon) {
      // The words' room is never narrower or shorter than the glyph needs.
      if (icon.place === 'above') need.w = Math.max(need.w, icon.size);
      else need.h = Math.max(need.h, icon.size);
    }
    return need;
  };
  const grow = (t: TextBlock): Size => {
    const need = needOf(t);
    const fitFrom = (from: Size, sides: { w: boolean; h: boolean }): Size =>
      growToFit((w, h) => content(w, h, need.h), need, from, sides);
    if (!fitsOutline(def) || !free.w || !free.h) return fitFrom(start, free);
    /* A curved or slanted outline holds a block best when it is about
       twice the block's height: shorter and the outline pinches the
       block's top and bottom, taller and the box grows for nothing. Try
       heights from the least the block needs, widening each just enough,
       and keep the smallest box. */
    const least = Math.max(start.h, blockH(need.h) + pad.t + pad.b);
    let best = fitFrom(start, free);
    for (let k = 0; k <= 12; k++) {
      const h = Math.ceil(least * (1 + k * 0.125));
      const size = fitFrom({ w: start.w, h }, { w: true, h: false });
      if (
        holds(content(size.w, size.h, need.h), need) &&
        size.w * size.h < best.w * best.h
      )
        best = size;
    }
    return best;
  };
  const base = content(start.w, start.h, stH + lh);
  /* Never narrower than the widest word, so no candidate breaks a word that
     a wider one would keep whole. */
  const hi0 = Math.max(24, maxWidth);
  const widestWord = widestUnit(ctx, label, font);
  const lo = Math.max(
    24,
    Math.floor(base.w),
    Math.min(hi0, Math.ceil(widestWord))
  );
  if (!free.w) {
    /* The width is fixed. Take the fewest lines that fit across the room a
       block of that many lines has; where the height is fixed too and no
       number of lines fits, the most that fit, cut by the caller. */
    const most = free.h
      ? Number.POSITIVE_INFINITY
      : Math.max(1, Math.floor((base.h - stH + 0.01) / lh));
    /* Inside a curved or slanted outline of fixed width and free height,
       the room a block of n lines has depends on how tall the box grows
       round it, so the room is read at that height and never at the
       starting one, where a block taller than the box has none. For each
       number of lines, heights from the least that holds them are tried
       until the lines fit across, and the shortest box wins. */
    const fixedWidth = (): Fitted | undefined => {
      let best: Fitted | undefined;
      /* Where no wrap fits at any height, the most lines whose widest room
         still holds the widest word, at the least height giving that room:
         the caller cuts the rest. */
      let spare: { n: number; h: number; room: number } | undefined;
      for (let n = 1; n <= 64; n++) {
        const words = stH + n * lh;
        const least = growToFit(
          (w, h) => content(w, h, words),
          { w: 0, h: words },
          start,
          { w: false, h: true }
        ).h;
        if (best && least >= best.size.h) break;
        for (let k = 0; k <= 16; k++) {
          const h = Math.ceil(least * (1 + k * 0.125));
          if (best && h >= best.size.h) break;
          const room = content(start.w, h, words).w;
          if (
            !best &&
            room >= widestWord &&
            (!spare ||
              n > spare.n ||
              (n === spare.n && room > spare.room + 0.5))
          )
            spare = { n, h, room };
          /* A room narrower than a word would break it. */
          if (room < widestWord) continue;
          const t = text(ctx, label, room, font, lineHeight);
          if (t.lines.length > n) continue;
          const need = needOf(t);
          const size = growToFit(
            (w, hh) => content(w, hh, need.h),
            need,
            { w: start.w, h },
            { w: false, h: true }
          );
          if (holds(content(size.w, size.h, need.h), need)) {
            if (!best || size.h < best.size.h) best = { size, label: t };
            break;
          }
        }
      }
      if (best || !spare) return best;
      const cut = text(ctx, label, spare.room, font, lineHeight);
      return { size: { w: start.w, h: spare.h }, label: cut };
    };
    let t = text(ctx, label, Math.max(1, base.w), font, lineHeight);
    if (fitsOutline(def) && free.h) {
      const shaped = fixedWidth();
      if (shaped) return shaped;
    }
    if (fitsOutline(def)) {
      const room = (n: number): number =>
        Math.max(1, content(start.w, start.h, stH + n * lh).w);
      let fitted = false;
      for (let n = 1; n <= Math.min(most, 64) && !fitted; n++) {
        /* A block with no room at all fits nowhere, however many lines
           its words are broken into. */
        if (room(n) <= 1) continue;
        t = text(ctx, label, room(n), font, lineHeight);
        fitted = t.lines.length <= n;
      }
      if (!fitted) {
        /* No wrap fits. Show as much as fits without breaking a word: the
           most lines whose room still holds the widest word, or one line,
           cut by the caller. */
        let n = Math.min(most, 64);
        while (n > 1 && room(n) < widestWord) n--;
        t = text(ctx, label, room(n), font, lineHeight);
      }
    }
    return { size: grow(t), label: t };
  }
  const hi = Math.max(lo, hi0);
  const fewest = text(ctx, label, hi, font, lineHeight);
  if (fewestLines) return { size: grow(fewest), label: fewest };
  const most = text(ctx, label, lo, font, lineHeight).lines.length;
  const aspect = start.w / start.h;
  /* Inside a curved or slanted outline every extra line costs more room,
     so lines count for more there. */
  const skewWeight = 0.5;
  const lineWeight = fitsOutline(def) ? 0.15 : 0.08;
  let best: Fitted | undefined;
  let bestScore = Number.POSITIVE_INFINITY;
  const last = Math.min(most, fewest.lines.length + 4);
  for (let n = fewest.lines.length; n <= last; n++) {
    const t =
      n === fewest.lines.length && lo >= hi
        ? fewest
        : narrowest(ctx, label, font, lineHeight, n, lo, hi, widestWord <= lo);
    const size = grow(t);
    const skew = Math.abs(Math.log(size.w / size.h / aspect));
    /* Each extra line counts a little against a box, so a label that needs
       only slightly more room on one line keeps to one. */
    const score =
      size.w *
      size.h *
      (1 + skewWeight * skew) *
      (1 + lineWeight * (t.lines.length - 1));
    if (score < bestScore - 0.5) {
      best = { size, label: t };
      bestScore = score;
    }
  }
  return best ?? { size: start, label: fewest };
}

function measureCompartments(
  ctx: Ctx,
  node: DiagramNode,
  pad: Insets
): { size: Size; text: NodeText } {
  /* A node with compartments is a class or entity box whatever its shape. */
  const def = ctx.shapes.get('rect');
  const th = ctx.theme.compartment;
  const own = node.style ?? {};
  const fixedW = node.w;
  const stereotype = stereotypeBlock(ctx, node);
  const titleFont = fontFor(th.title, own, ctx.font);
  const maxTitle =
    fixedW !== undefined
      ? fixedW - pad.l - pad.r
      : ctx.theme.node.maxLabelWidth;
  const titleWords = wordsOf(node.label, node.labelRuns);
  let title = text(ctx, titleWords, maxTitle, titleFont, th.title.lineHeight);
  const rowFont = fontFor(th.row, { font: own.font }, ctx.font);
  const maxRow = fixedW !== undefined ? fixedW - pad.l - pad.r : th.maxRowWidth;
  const header = th.padY * 2 + stack(stereotype, title).h;
  let y = header;
  let contentW = stack(stereotype, title).w;
  const compartments: CompartmentText[] = [];
  const kind = kindWithin(ctx.doc, node.group);
  for (const rows of node.compartments ?? []) {
    const laid: TextBlock[][] = [];
    let columns: number[] = [0];
    const read = readRows(rows, kind);
    if (read.form === 'table') {
      const widths: number[] = [];
      for (const r of read.cells) {
        const row = r.map(c =>
          text(ctx, c, UNBOUNDED, rowFont, th.row.lineHeight)
        );
        row.forEach((b, i) => {
          widths[i] = Math.max(widths[i] ?? 0, b.w);
        });
        laid.push(row);
      }
      columns = [];
      let x = 0;
      for (const w of widths) {
        columns.push(x);
        x += w + (w > 0 ? th.columnGap : 0);
      }
      contentW = Math.max(contentW, x - th.columnGap);
      /* An empty cell takes no room, so a column no row fills, such as an
         entity table's comments, leaves the box as narrow as before. */
      for (const row of laid)
        row.forEach((b, i) => {
          if (b.w > 0) contentW = Math.max(contentW, (columns[i] ?? 0) + b.w);
        });
    } else
      for (const r of rows) {
        const b = text(ctx, r, maxRow, rowFont, th.row.lineHeight);
        contentW = Math.max(contentW, b.w);
        laid.push([b]);
      }
    const rowsH = laid.reduce(
      (a, r) => a + r.reduce((m, c) => Math.max(m, c.h), 0),
      0
    );
    const h = th.padY * 2 + Math.max(rowsH, laid.length ? 0 : 4);
    const comp: CompartmentText = { rows: laid, columns, y, h };
    if (read.form === 'table' && read.columns[0] === 'key') comp.key = true;
    compartments.push(comp);
    y += h;
  }
  const min = def.size;
  const w = fixedW ?? Math.max(min.w, Math.ceil(contentW + pad.l + pad.r));
  const h = node.h ?? Math.max(Math.min(min.h, y), Math.ceil(y));
  if (fixedW !== undefined)
    title = clampText(
      title,
      w - pad.l - pad.r,
      UNBOUNDED,
      ctx.measurer,
      titleWords
    );
  const out: NodeText = {
    id: node.id,
    shape: def.name,
    placement: 'inside',
    label: title,
    iconRoom: 0,
    header,
    compartments,
  };
  if (stereotype) out.stereotype = stereotype;
  return { size: { w, h }, text: out };
}

function measureNode(
  ctx: Ctx,
  node: DiagramNode
): { size: Size; text: NodeText } {
  const named = glyphFor(ctx.icons, node.icon);
  const def = ctx.shapes.get(
    node.shape === 'icon' && !named ? ICON_STAND_IN : node.shape
  );
  /* A shape that draws no icon leaves the node's unread; an actor's head
     is the lifeline's own figure. */
  const glyph =
    def.icon === false && !drawsActorMark(node, def.name) ? undefined : named;
  const theme = ctx.theme.node;
  const own = node.style ?? {};
  const pad = nodePadding(def, own.padding, theme.padding);
  if (node.compartments) return measureCompartments(ctx, node, pad);
  const font = fontFor(theme, own, ctx.font);
  if (def.name === 'text') return measureTextNode(ctx, node, def, font, pad);
  const label = wordsOf(node.label, node.labelRuns);
  const start: Size = {
    w: node.w ?? def.size.w,
    h: node.h ?? def.size.h,
  };
  if (LABEL_BELOW.has(def.name)) {
    const t = text(ctx, label, theme.maxLabelWidth, font, theme.lineHeight);
    return {
      size: start,
      text: {
        id: node.id,
        shape: def.name,
        placement: 'below',
        label: t,
        iconRoom: 0,
      },
    };
  }
  if (def.name === 'fragment') return measureFragment(ctx, node, def, start);
  if (def.name === 'icon' && glyph)
    return measureGlyphNode(ctx, node, glyph, font);
  const seq = ctx.theme.sequence;
  const actor = drawsActorMark(node, def.name);
  let icon: NodeIcon | undefined;
  let iconRoom = 0;
  if (actor) {
    iconRoom = seq.actorGap + seq.actorHeight + seq.actorGap;
    if (glyph)
      icon = {
        glyph,
        size: seq.actorHeight,
        y: seq.actorGap,
        gap: 0,
        place: 'above',
      };
  } else if (glyph) {
    const place = own.iconPlace ?? 'above';
    const worded = plain(label) !== '' || node.stereotype !== undefined;
    const gap = worded ? (own.iconGap ?? theme.iconGap) : 0;
    let size = own.iconSize ?? theme.iconSize;
    if (own.iconSize === undefined && node.h !== undefined) {
      /* A height the author fixed holds the glyph and, under it, one line
         of label: the glyph shrinks to fit, down to a size that still
         reads. */
      const line =
        worded && place === 'above'
          ? gap + roundPx(font.size * theme.lineHeight)
          : 0;
      size = Math.max(12, Math.min(size, node.h - pad.t - pad.b - line));
    }
    icon = { glyph, size, y: 0, gap, place };
  }
  /* A note that names lifelines is stretched over them by layout, so it
     takes its fewest lines at a wider measure rather than a balanced box. */
  const spread = def.name === 'note' && node.lifeline !== undefined;
  const stereotype = stereotypeBlock(ctx, node);
  const free = {
    w: node.w === undefined && def.fitLabel !== false,
    h: node.h === undefined && def.fitLabel !== false,
  };
  let size = start;
  let block: TextBlock;
  const empty = plain(label) === '' && !stereotype;
  if (empty) {
    block = text(ctx, '', 1, font, theme.lineHeight);
    // An icon alone is the block: the box grows to hold it.
    if (icon && !actor) {
      const need = { w: icon.size, h: icon.size };
      size = growToFit(
        (w, h) => contentBox(def, node, w, h, pad, 0, need.h),
        need,
        start,
        free
      );
    }
  } else {
    const fitted = fitLabel(
      ctx,
      def,
      node,
      label,
      font,
      theme.lineHeight,
      pad,
      iconRoom,
      actor ? undefined : icon,
      stereotype,
      start,
      free,
      spread ? theme.maxNoteWidth : theme.maxLabelWidth,
      spread
    );
    size = fitted.size;
    block = fitted.label;
  }
  if (free.w || free.h) {
    const min = minSizeOf(def);
    size = {
      w: Math.max(size.w, min.w, free.w ? def.size.w : 0),
      h: Math.max(size.h, min.h, free.h ? def.size.h : 0),
    };
  }
  /* The words' room: the content box, less what the glyph takes beside or
     above them. */
  const part = actor ? undefined : icon;
  const beside = part && part.place !== 'above' ? part.size + part.gap : 0;
  const over = part && part.place === 'above' ? part.size + part.gap : 0;
  const wordsRoom = (words: number): ShapeBox => {
    const b = contentBox(
      def,
      node,
      size.w,
      size.h,
      pad,
      iconRoom,
      iconBlock(part, { w: 0, h: words }).h
    );
    return { x: b.x, y: b.y, w: b.w - beside, h: b.h - over };
  };
  const need = empty ? { w: 0, h: 0 } : stack(stereotype, block);
  const c = wordsRoom(need.h);
  if (!empty && !holds(c, need)) {
    /* Nothing fits the size the author fixed: keep the most lines that
       fit, each as wide as a block of that many lines may be, and cut the
       last one with an ellipsis. */
    const stH = stereotype?.h ?? 0;
    const room = (k: number): number => wordsRoom(stH + k * block.lineHeight).w;
    let k = Math.min(
      block.lines.length,
      Math.max(1, Math.floor((c.h - stH + 0.01) / block.lineHeight))
    );
    while (k > 1 && block.widths.slice(0, k).some(w => w > room(k) + 0.01)) k--;
    block = clampText(
      block,
      Math.max(1, room(k)),
      Math.max(block.lineHeight, k * block.lineHeight),
      ctx.measurer,
      label
    );
  }
  const out: NodeText = {
    id: node.id,
    shape: def.name,
    placement: 'inside',
    label: block,
    iconRoom,
  };
  if (icon) out.icon = icon;
  if (stereotype) out.stereotype = stereotype;
  if (actor) out.figure = 'actor';
  return { size, text: out };
}

/**
 * A text element: words on the canvas with no box, sized by them. With no
 * width of its own it is as wide as its words, wrapping at
 * `maxLabelWidth`; a width the author set is where its words wrap, never
 * narrower than its longest word. It is as tall as its lines, or as tall as
 * the height the author set when that is more, and its words are placed in
 * that room by the node's alignment. With no words it keeps the shape's
 * size, so it can still be found and pressed.
 */
function measureTextNode(
  ctx: Ctx,
  node: DiagramNode,
  def: ShapeDefinition,
  font: TextFont,
  pad: Insets
): { size: Size; text: NodeText } {
  const theme = ctx.theme.node;
  const label = wordsOf(node.label, node.labelRuns);
  const across = pad.l + pad.r;
  const widestWord = node.w !== undefined ? widestUnit(ctx, label, font) : 0;
  const wrapAt =
    node.w === undefined
      ? theme.maxLabelWidth
      : Math.max(1, Math.ceil(widestWord), node.w - across);
  const block = text(ctx, label, wrapAt, font, theme.lineHeight);
  const stereotype = stereotypeBlock(ctx, node);
  const words = stack(stereotype, block);
  const min = minSizeOf(def);
  const empty = plain(label) === '' && !stereotype;
  const w =
    node.w !== undefined
      ? Math.max(node.w, Math.ceil(widestWord + across - 0.001), min.w)
      : empty
        ? def.size.w
        : Math.max(min.w, Math.ceil(words.w + across - 0.001));
  const h = Math.max(
    min.h,
    node.h ?? 0,
    Math.ceil(Math.max(words.h, block.lineHeight) + pad.t + pad.b - 0.001)
  );
  const out: NodeText = {
    id: node.id,
    shape: def.name,
    placement: 'inside',
    label: block,
    iconRoom: 0,
  };
  if (stereotype) out.stereotype = stereotype;
  return { size: { w, h }, text: out };
}

/**
 * A node whose shape is `icon`, with a glyph to draw: the glyph, with its
 * label centred under it and no box. The node's box holds both, so layout
 * keeps room for the label like for any other node, and an edge ends where
 * the box does: on the glyph's top, under the label, or beside the pair.
 *
 * Sized to its content, the glyph is the theme's `glyphSize` and the label
 * wraps at `maxGlyphLabelWidth`; the box is as wide as the wider of the two
 * and as tall as both with the gap between. A width the author fixed is
 * where the label wraps (a word longer than that stands out on both sides,
 * as text under a glyph may); a size the author fixed sets the glyph's size
 * unless `iconSize` does, and the pair sits in the box as `valign` says,
 * in the middle by default.
 */
function measureGlyphNode(
  ctx: Ctx,
  node: DiagramNode,
  glyph: ReadGlyph,
  font: TextFont
): { size: Size; text: NodeText } {
  const theme = ctx.theme.node;
  const own = node.style ?? {};
  const label = wordsOf(node.label, node.labelRuns);
  const gap = theme.besideGap;
  const stereotype = stereotypeBlock(ctx, node);
  /* Words are never broken: a fixed width narrower than the longest word
     wraps at that word's width instead. */
  const widestWord = node.w !== undefined ? widestUnit(ctx, label, font) : 0;
  const block = text(
    ctx,
    label,
    Math.max(1, Math.ceil(widestWord), node.w ?? theme.maxGlyphLabelWidth),
    font,
    theme.lineHeight
  );
  const words = stack(stereotype, plain(label) === '' ? undefined : block);
  const under = words.h > 0 ? gap + words.h : 0;
  let size = own.iconSize ?? theme.glyphSize;
  if (
    own.iconSize === undefined &&
    (node.w !== undefined || node.h !== undefined)
  )
    size = Math.max(
      16,
      Math.min(
        node.w !== undefined ? node.w - 14 : Number.POSITIVE_INFINITY,
        node.h !== undefined ? node.h - under - 10 : Number.POSITIVE_INFINITY
      )
    );
  const stackH = size + under;
  const w = node.w ?? Math.ceil(Math.max(size, words.w) - 0.001);
  const h = node.h ?? Math.ceil(stackH - 0.001);
  const valign = own.valign ?? 'middle';
  const y = Math.max(
    0,
    valign === 'top' ? 0 : valign === 'bottom' ? h - stackH : (h - stackH) / 2
  );
  const out: NodeText = {
    id: node.id,
    shape: 'icon',
    placement: 'inside',
    label: block,
    iconRoom: y + size + (under > 0 ? gap : 0),
    icon: { glyph, size, y, gap: under > 0 ? gap : 0, place: 'above' },
  };
  if (stereotype) out.stereotype = stereotype;
  return { size: { w, h }, text: out };
}

/**
 * A sequence fragment keeps the size it was given (layout sizes it from the
 * messages it spans). Its operator is set on one line in the tab's font,
 * and the tab is sized from it; the guard and each later section's label
 * are measured for layout to keep room for.
 */
function measureFragment(
  ctx: Ctx,
  node: DiagramNode,
  def: ShapeDefinition,
  size: Size
): { size: Size; text: NodeText } {
  const seq = ctx.theme.sequence;
  const own = node.style ?? {};
  const tab = fontFor(seq.tab, { font: own.font }, ctx.font);
  const out: NodeText = {
    id: node.id,
    shape: def.name,
    placement: 'inside',
    label: text(
      ctx,
      wordsOf(node.label, node.labelRuns),
      UNBOUNDED,
      tab,
      seq.tab.lineHeight
    ),
    iconRoom: 0,
  };
  const italic = {
    ...fontFor(seq.guard, { font: own.font }, ctx.font),
    italic: true,
  };
  const lh = seq.guard.lineHeight;
  if (node.guard)
    out.guard = text(ctx, `[${node.guard}]`, UNBOUNDED, italic, lh);
  if (node.branches?.length)
    out.branches = node.branches.map(b =>
      text(ctx, b.label ? `[${b.label}]` : '', UNBOUNDED, italic, lh)
    );
  return { size, text: out };
}

function edgeFont(ctx: Ctx, edge: DiagramEdge): TextFont {
  return fontFor(ctx.theme.edge, edge.style ?? {}, ctx.font);
}

function measureEdge(ctx: Ctx, edge: DiagramEdge): EdgeText {
  const role = ctx.theme.edge;
  const font = edgeFont(ctx, edge);
  const out: EdgeText = { id: edge.id };
  for (const [key, runs] of [
    ['label', edge.labelRuns],
    ['fromLabel', edge.fromLabelRuns],
    ['toLabel', edge.toLabelRuns],
  ] as const) {
    const s = edge[key];
    if (s)
      out[key] = text(
        ctx,
        wordsOf(s, runs),
        edge.variant === 'message' ? role.maxMessageWidth : role.maxLabelWidth,
        font,
        role.lineHeight
      );
  }
  return out;
}

/**
 * The measurer, remembering every width it gave during one `measure` call.
 * Fitting a label wraps it at many trial widths, and every wrap measures the
 * same leading runs of text again; a measurer gives the same width for the
 * same text and style, so remembering changes no result.
 */
function remember(m: FontMeasurer): FontMeasurer {
  const widths = new Map<string, number>();
  return {
    id: m.id,
    deterministic: m.deterministic,
    hasFamily: name => m.hasFamily(name),
    measure(text, style) {
      const key = `${style.size}|${style.weight ?? ''}|${style.italic ? 1 : 0}|${style.family ?? ''}|${text}`;
      let w = widths.get(key);
      if (w === undefined) {
        w = m.measure(text, style);
        widths.set(key, w);
      }
      return w;
    },
    metrics: style => m.metrics(style),
    ...(m.covers && {
      covers: (text, style) => m.covers?.(text, style) ?? true,
    }),
    ...(m.missingFace && { missingFace: style => m.missingFace?.(style) }),
  };
}

/** The size of an edge label's backing. */
export function edgeLabelSize(theme: Theme, block: TextBlock): Size {
  return {
    w: Math.ceil(block.w + 2 * theme.edge.labelPadX),
    h: Math.ceil(block.h + 2 * theme.edge.labelPadY),
  };
}

/** The room a frame's title takes at the top of the frame. */
export function frameTitleSize(theme: Theme, block: TextBlock): Size {
  const inset = theme.frame.titleInset;
  return { w: Math.ceil(block.w + 2 * inset), h: Math.ceil(block.h + inset) };
}

/** The size of a collapsed group's box. */
export function collapsedSize(
  theme: Theme,
  block: TextBlock | undefined
): Size {
  const pad = 2 * theme.frame.titleInset;
  return {
    w: Math.max(138, Math.ceil((block?.w ?? 0) + 2 * pad)),
    h: Math.max(56, Math.ceil((block?.h ?? 0) + pad)),
  };
}

function measureGroup(
  ctx: Ctx,
  group: DiagramGroup,
  collapsed: boolean
): GroupText {
  const out: GroupText = { id: group.id };
  if (group.label) {
    const role = ctx.theme.frame;
    const font = fontFor(role, group.style ?? {}, ctx.font);
    const words = wordsOf(group.label, group.labelRuns);
    out.title = text(
      ctx,
      words,
      collapsed ? ctx.theme.node.maxLabelWidth : UNBOUNDED,
      font,
      role.lineHeight
    );
    if (!collapsed) {
      const style = textStyle(font);
      const first = out.title.lines[0] ?? '';
      const graphemes = Array.from(
        new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(
          first
        ),
        g => g.segment
      );
      const cuts: TitleCut[] = [];
      for (let n = 0; n < graphemes.length; n++) {
        const kept = graphemes.slice(0, n).join('').trimEnd();
        const t = `${kept}\u2026`;
        if (cuts.at(-1)?.text === t) continue;
        if (typeof words === 'string')
          cuts.push({ text: t, w: roundPx(ctx.measurer.measure(t, style)) });
        else {
          const cut = richCut(words, font, kept.length, ctx.measurer);
          cuts.push({ text: t, w: cut.w, runs: cut.runs });
        }
      }
      out.cuts = cuts;
    }
  }
  return out;
}

/**
 * Sizes every visible part of a document and breaks its labels into lines.
 *
 * A node keeps the width and height its author gave it; a size it does not
 * give is fitted to the label (in the shape's label box, less padding), the
 * stereotype, the room for an icon and any compartments, and is never below
 * the shape's default size. A label that does not fit a size the author
 * fixed is cut, ending in an ellipsis. Glyph-like shapes keep their size
 * and have their label drawn below them.
 *
 * Group titles: `Sizes.groupTitles` holds the room a frame's title takes at
 * its top; for a collapsed group it holds the size of the whole box.
 */
export function measure(given: DiagramDoc, options: MeasureOptions): Measured {
  const doc = laidOutAs(given, options);
  const theme = options.theme ?? DEFAULT_THEME;
  const ctx: Ctx = {
    doc,
    shapes: registryOf(options.shapes),
    measurer: remember(fontMeasurer(options.measurer, theme)),
    theme,
    font: defaultFont(theme),
    icons: iconsFor(doc, options.icons),
    blocks: blocksFor(options.measurer, theme),
  };
  const vis = visibility(doc);
  const roles = mindRoles(doc);
  const looks = kindLooks(doc, options.kinds, theme);
  const hidden = hiddenCounts(doc);
  const nodeSizes: NodeSize[] = [];
  const nodes: NodeText[] = [];
  const seen = new Set<Id>();
  for (const node of doc.nodes) {
    if (!vis.nodes.has(node.id) || seen.has(node.id)) continue;
    seen.add(node.id);
    // A size the host gives is taken as if the document fixed it, so the
    // label kept for exports is fitted and cut to that box.
    const given = options.nodeSize?.(node);
    const sized = given
      ? { ...node, w: node.w ?? given.w, h: node.h ?? given.h }
      : node;
    const role = roles.get(node.id);
    // A kind that says how its nodes look says all of it: the mind map's
    // own look is for units no kind's look is given for.
    const own = options.lookOf ? options.lookOf(node) : looks.get(node.id);
    const look = own
      ? kindLooked(sized, own)
      : role
        ? mindLook(sized, role, theme)
        : undefined;
    const m = measureNode(ctx, look?.node ?? sized);
    if (look?.underline) m.text.underline = true;
    if (look?.look) m.text.look = look.look;
    if (own?.style && look?.node.style) m.text.styled = look.node.style;
    const count =
      typeof own?.count === 'number' ? own.count : hidden.get(node.id);
    if (count !== undefined) {
      const role = theme.mindmap.count;
      m.text.count = text(
        ctx,
        String(count),
        UNBOUNDED,
        fontFor(role, {}, ctx.font),
        role.lineHeight
      );
    }
    const ns: NodeSize = { id: node.id, w: m.size.w, h: m.size.h };
    if (look?.underline) ns.underline = true;
    const room = (b: TextBlock): Size => ({
      w: Math.ceil(b.w),
      h: Math.ceil(b.h),
    });
    if (m.text.shape === 'fragment' && m.text.label.lines.some(l => l !== ''))
      ns.tab = {
        w: Math.ceil(
          m.text.label.w + 2 * theme.sequence.tabPadX + theme.sequence.tabCut
        ),
        h: theme.sequence.tabHeight,
      };
    if (m.text.guard) ns.guard = room(m.text.guard);
    if (m.text.branches) ns.sections = m.text.branches.map(room);
    nodeSizes.push(ns);
    nodes.push(m.text);
  }
  const groupTitles: GroupTitleSize[] = [];
  const groups: GroupText[] = [];
  for (const g of doc.groups ?? []) {
    const collapsed = vis.collapsed.has(g.id);
    if ((!collapsed && !vis.frames.has(g.id)) || seen.has(g.id)) continue;
    seen.add(g.id);
    const t = measureGroup(ctx, g, collapsed);
    groups.push(t);
    if (collapsed) {
      const s = collapsedSize(ctx.theme, t.title);
      groupTitles.push({ id: g.id, w: s.w, h: s.h });
    } else if (t.title) {
      const s = frameTitleSize(ctx.theme, t.title);
      groupTitles.push({ id: g.id, w: s.w, h: s.h });
    }
  }
  const edgeLabels: EdgeLabelSizes[] = [];
  const edges: EdgeText[] = [];
  for (const e of doc.edges) {
    if (!vis.edges.has(e.id) || seen.has(e.id)) continue;
    seen.add(e.id);
    const t = measureEdge(ctx, e);
    edges.push(t);
    const sizes: EdgeLabelSizes = { id: e.id };
    let any = false;
    for (const key of ['label', 'fromLabel', 'toLabel'] as const) {
      const b = t[key];
      if (b) {
        sizes[key] = edgeLabelSize(ctx.theme, b);
        any = true;
      }
    }
    if (any) edgeLabels.push(sizes);
  }
  const report = fontReport(ctx.measurer, nodes, groups, edges);
  const shown = doc.nodes.filter(n => vis.nodes.has(n.id));
  report.notes.push(
    ...iconNotes(shown, ctx.icons),
    ...shapeNotes(shown, ctx.shapes),
    ...shadowNotes(
      [
        ...shown,
        ...(doc.groups ?? []).filter(
          g => vis.frames.has(g.id) || vis.collapsed.has(g.id)
        ),
      ],
      ctx.theme
    ),
    ...angleNotes(doc, shown),
    ...flipNotes(doc, shown, ctx.shapes),
    ...notDrawnNotes(doc, NOT_DRAWN)
  );
  return {
    sizes: {
      nodes: nodeSizes,
      groupTitles,
      edgeLabels,
      ...(theme.frame.padding === undefined
        ? {}
        : { framePadding: theme.frame.padding }),
    },
    nodes,
    edges,
    groups,
    ...report,
  };
}

/** How many nodes each folded node's branch hides. */
function hiddenCounts(doc: DiagramDoc): Map<Id, number> {
  const out = new Map<Id, number>();
  for (const into of foldedInto(doc).values())
    out.set(into, (out.get(into) ?? 0) + 1);
  return out;
}

/** The node as its kind's look draws it: the look's shape, and the
 *  look's style under the node's own. */
function kindLooked(
  node: DiagramNode,
  look: KindLook
): { node: DiagramNode; underline?: true; look?: 'branch' } {
  const out: DiagramNode = { ...node };
  if (look.shape !== undefined) out.shape = look.shape;
  if (look.style) out.style = { ...look.style, ...node.style };
  return {
    node: out,
    ...(look.underline === true ? { underline: true as const } : {}),
    ...(look.fill === 'solid' ? { look: 'branch' as const } : {}),
  };
}

/**
 * The node as a mind map draws it, when it names no shape: the root a
 * rounded box with bolder, larger text; a first-level branch a pill, with
 * room for its rounded ends; a leaf its text on a line along the bottom of
 * a box the size of any other topic's; any other topic a rounded box. A node that names a
 * shape, or has compartments, is drawn as it says.
 */
function mindLook(
  node: DiagramNode,
  role: MindRole,
  theme: Theme
):
  | { node: DiagramNode; underline?: true; look?: 'root' | 'branch' }
  | undefined {
  if (node.compartments !== undefined) return;
  const t = theme.mindmap;
  const style = node.style ?? {};
  const pad = theme.node.padding;
  // The root is bolder whatever its shape; the rest of the look is for
  // topics that name none.
  if (role === 'root')
    return {
      node: {
        ...node,
        shape: node.shape ?? 'round',
        style: {
          ...style,
          fontSize: style.fontSize ?? t.rootFontSize,
          fontWeight: style.fontWeight ?? t.rootFontWeight,
        },
      },
      look: 'root',
    };
  if (node.shape !== undefined) return;
  if (role === 'branch' && t.pills)
    return {
      node: {
        ...node,
        shape: 'stadium',
        style: {
          ...style,
          padding: style.padding ?? {
            t: pad,
            b: pad,
            l: pad + t.pillPadX,
            r: pad + t.pillPadX,
          },
        },
      },
      look: 'branch',
    };
  // A leaf is sized as any other topic, so it keeps its place and size
  // when it takes its first child and becomes one; only how it is drawn
  // changes.
  if (role === 'leaf' && t.underline)
    return { node: { ...node, shape: 'round' }, underline: true };
  return { node: { ...node, shape: 'round' } };
}

/** Every block of text an element draws, with the element's id. */
function* blocksOf(
  nodes: readonly NodeText[],
  groups: readonly GroupText[],
  edges: readonly EdgeText[]
): Generator<[Id, TextBlock]> {
  for (const n of nodes) {
    if (n.stereotype) yield [n.id, n.stereotype];
    yield [n.id, n.label];
    for (const c of n.compartments ?? [])
      for (const row of c.rows) for (const cell of row) yield [n.id, cell];
    if (n.guard) yield [n.id, n.guard];
    for (const b of n.branches ?? []) yield [n.id, b];
  }
  for (const g of groups) if (g.title) yield [g.id, g.title];
  for (const e of edges)
    for (const b of [e.label, e.fromLabel, e.toLabel]) if (b) yield [e.id, b];
}

/**
 * The text blocks laid out with one measurer and one theme, kept from one
 * call to the next: a block depends only on its text, its font, the width
 * it wraps at and those two, and is never changed once made, so an editor
 * that measures its whole document again after each change lays out only
 * the labels that changed. Held by the measurer and the theme, so it goes
 * with them, and emptied when it grows past `KEPT_BLOCKS`. Only for a
 * measurer that says it measures the same text the same way every time
 * (`deterministic`, as the font tables do): one that measures with a page's
 * fonts may answer differently once they load.
 */
const BLOCKS = new WeakMap<
  TextMeasurer,
  WeakMap<Theme, Map<string, TextBlock>>
>();
const KEPT_BLOCKS = 20_000;

function blocksFor(
  measurer: TextMeasurer,
  theme: Theme
): Map<string, TextBlock> {
  if (measurer.deterministic !== true) return new Map();
  let byTheme = BLOCKS.get(measurer);
  if (!byTheme) {
    byTheme = new WeakMap();
    BLOCKS.set(measurer, byTheme);
  }
  let blocks = byTheme.get(theme);
  if (!blocks || blocks.size > KEPT_BLOCKS) {
    blocks = new Map();
    byTheme.set(theme, blocks);
  }
  return blocks;
}

/** How many ids a note names before it counts the rest. */
const NAMED_IDS = 3;

function idList(ids: readonly Id[]): string {
  const shown = ids.slice(0, NAMED_IDS).join(', ');
  const more = ids.length - NAMED_IDS;
  return more > 0 ? `${shown} and ${more} more` : shown;
}

/** Each font a label is set in, with the words set in it: a block's own
 *  font over its lines, or each run's over its text. */
function* fontsOf(
  nodes: readonly NodeText[],
  groups: readonly GroupText[],
  edges: readonly EdgeText[]
): Generator<[Id, TextFont, string]> {
  for (const [id, block] of blocksOf(nodes, groups, edges))
    if (!block.runs) yield [id, block.font, block.lines.join(' ')];
    else
      for (const line of block.runs)
        for (const run of line) yield [id, run.font, run.text];
}

/** The notes for fonts no face measured, and whether every label was
 *  measured from a table in the face it is drawn in. */
function fontReport(
  measurer: FontMeasurer,
  nodes: readonly NodeText[],
  groups: readonly GroupText[],
  edges: readonly EdgeText[]
): Pick<Measured, 'notes' | 'deterministic'> {
  const missing = new Map<string, { key: boolean; ids: Id[] }>();
  const faceless = new Map<string, Id[]>();
  let deterministic = measurer.deterministic;
  for (const [id, font, words] of fontsOf(nodes, groups, edges)) {
    const face = measurer.missingFace?.(textStyle(font));
    if (face) {
      const ids = faceless.get(face) ?? [];
      if (ids[ids.length - 1] !== id) ids.push(id);
      faceless.set(face, ids);
    }
    if (font.unmeasured && font.family !== undefined) {
      const key = isFontKey(font.family);
      const name = key ? font.family : firstFamily(font.family);
      let seen = missing.get(name);
      if (!seen) {
        seen = { key, ids: [] };
        missing.set(name, seen);
      }
      if (seen.ids[seen.ids.length - 1] !== id) seen.ids.push(id);
      // drawn first where the reader has it, in a face nothing measured
      if (!key) deterministic = false;
    }
    if (deterministic && measurer.covers?.(words, textStyle(font)) === false)
      deterministic = false;
  }
  const notes: FontNote[] = [];
  for (const [name, { key, ids }] of missing)
    notes.push({
      code: 'font-not-measured',
      severity: 'warning',
      message: key
        ? `No face was given to measure the ${name} font (${idList(ids)}), so its text is drawn in the default font, as it was measured.`
        : `No face was given to measure "${name}" (${idList(ids)}), so its text was measured with the default font: it is drawn in "${name}" where the reader has that font, and may not fit its box there, and in the default font where not.`,
      ...(ids[0] !== undefined ? { id: ids[0] } : {}),
    });
  for (const [face, ids] of faceless)
    notes.push({
      code: 'font-face-missing',
      severity: 'warning',
      message: `${face} (${idList(ids)}).`,
      id: ids[0] as Id,
    });
  return { notes, deterministic };
}
