// Drawing less of a diagram seen from far away. Text a reader could not
// read, and detail smaller than a pixel or two, costs a browser as much to
// draw as it does at full size, so a large diagram zoomed out to fit pays for
// thousands of shapes and lines of text nobody can see. The live view draws
// it at one of three levels, chosen by how large things are on screen:
//
//   0  everything, as at any ordinary zoom;
//   1  everything but text and icons, once the labels would be too small to
//      read (hidden by the stylesheet in FAR_STYLE, so nothing is rebuilt);
//   2  once nodes are only a few pixels across: every node, edge line and
//      label backing merged into a few paths, one per look (fill, stroke,
//      width, dashes), so the page holds hundreds of elements instead of
//      tens of thousands. Edges lose their heads; frames and the like stay
//      single elements, without their text, and so do backdrops, which are
//      drawn with the frames, beneath the merged lines.
//
// The merged drawing is built here from the scene's own records, so it is
// the same picture as the scene's with the text and heads left out. Items
// are grouped by where they sit into chunks, each chunk built again only
// when one of its items changes, so an editor dragging a node rebuilds a
// chunk or two and not the whole drawing.

import type { Geometry, Id } from '@drawsmith/core';
import {
  rotatedPath,
  type Scene,
  type SceneElement,
  type SceneItem,
  type SceneRotation,
} from '@drawsmith/core/svg';

/** How much is drawn: 0 everything, 1 no text, 2 merged blocks and lines.
 *  @internal */
export type FarLevel = 0 | 1 | 2;

/** Labels are hidden below this size on screen, in CSS pixels: the
 *  diagram's usual label font (14.5 units) at a zoom of about 0.17. Text this
 *  small is a grey smudge no one reads, and the smudge is faint enough that
 *  its going is hard to see. */
export const FAR_TEXT_PX = 2.5;
/** Nodes are drawn merged below this size on screen, in CSS pixels: the
 *  usual node's smaller side (56 units for a flowchart's) at a zoom of
 *  about 0.09. */
export const FAR_BLOCK_PX = 5;
/** How far past a threshold the view must go before the level changes:
 *  a level is taken on below the threshold less this share of it and given
 *  up above the threshold plus this share, so zooming about a threshold
 *  does not switch back and forth. */
export const FAR_SLACK = 0.08;

/** A diagram's usual sizes, in canvas units, from which its level is read
 *  at each zoom.
 *  @internal */
export interface FarSizes {
  /** The usual font size of its node labels; 0 when it has none. */
  text: number;
  /** The usual smaller side of its nodes; 0 when it has none. */
  node: number;
}

/** The median of some numbers, 0 for none. */
function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = xs.slice().sort((a, b) => a - b);
  return s[s.length >> 1] as number;
}

/** At most this many items or nodes are looked at for the usual sizes. */
const SAMPLE = 400;

function sampled<T>(xs: readonly T[], keep: (x: T) => boolean): T[] {
  const out: T[] = [];
  const step = Math.max(1, Math.floor(xs.length / SAMPLE));
  for (let i = 0; i < xs.length && out.length < SAMPLE; i += step) {
    const x = xs[i] as T;
    if (keep(x)) out.push(x);
  }
  return out;
}

function fontSizes(elements: readonly SceneElement[], out: number[]): void {
  for (const el of elements) {
    if (el.type === 'text') out.push(el.fontSize);
    else if (el.type === 'g') fontSizes(el.children, out);
  }
}

/** The usual sizes of a scene's labels and nodes, from a sample of them.
 *  @internal */
export function farSizes(scene: Scene, geometry: Geometry): FarSizes {
  const fonts: number[] = [];
  for (const item of sampled(scene.items, i => i.part === 'node'))
    fontSizes(item.elements, fonts);
  const sides = sampled(geometry.nodes, n => n.w > 0 && n.h > 0).map(n =>
    Math.min(n.w, n.h)
  );
  return { text: median(fonts), node: median(sides) };
}

/** Where a threshold lies for a view at level `was` moving to or from the
 *  level it starts: below it when not there yet, above it when there. */
function edge(px: number, there: boolean, was: FarLevel | null): number {
  if (was === null) return px;
  return there ? px * (1 + FAR_SLACK) : px * (1 - FAR_SLACK);
}

/**
 * The level to draw at for `zoom`, given the level drawn now (null for a
 * first view, which takes the thresholds as they are).
 * @internal
 */
export function farLevel(
  sizes: FarSizes,
  zoom: number,
  was: FarLevel | null
): FarLevel {
  if (!(zoom > 0)) return was ?? 0;
  const at = was ?? 0;
  if (sizes.node > 0 && sizes.node * zoom < edge(FAR_BLOCK_PX, at === 2, was))
    return 2;
  if (sizes.text > 0 && sizes.text * zoom < edge(FAR_TEXT_PX, at >= 1, was))
    return 1;
  return 0;
}

/** Whether a view at `zoom` is near enough to level 2 (within twice its
 *  threshold) that its drawing should be made and kept ready.
 *  @internal */
export function farNear(sizes: FarSizes, zoom: number): boolean {
  return sizes.node > 0 && sizes.node * zoom < 2 * FAR_BLOCK_PX;
}

/**
 * The stylesheet a live view carries for the levels, keyed on `data-drawsmith-far` on
 * its `<svg>`. Level 1 hides the text and icons of every item and the
 * copies that draw every shadow, which from that far is a smudge; level 2
 * hides every item but the one in the tab order, the one with focus
 * (which stay real, focusable elements over the merged drawing) and those
 * a host has marked (see `Marks`), which are drawn alone over it with
 * their mark, as long as culling drew them when the level was taken; it shows
 * the merged drawing, which is hidden at every other level.
 * @internal
 */
export const FAR_STYLE: string = [
  '.drawsmith-diagram[data-drawsmith-far] [data-drawsmith-kind] text,.drawsmith-diagram[data-drawsmith-far] [data-drawsmith-kind] .drawsmith-icon{display:none}',
  '.drawsmith-diagram[data-drawsmith-far="2"] [data-drawsmith-kind]:not([tabindex="0"]):not([data-drawsmith-mark]):not(:focus-within):not(:has(>a[tabindex="0"])){display:none}',
  '.drawsmith-diagram[data-drawsmith-far] .drawsmith-shadow-copies{display:none}',
  '.drawsmith-diagram:not([data-drawsmith-far="2"]) .drawsmith-far{display:none}',
].join('');

/** The look of one merged path: the attributes its pieces share. */
export interface FarLook {
  fill: string;
  fillRule?: 'evenodd';
  stroke: string;
  strokeWidth?: number;
  strokeDasharray?: string;
  strokeLinecap?: 'round' | 'butt';
  strokeLinejoin?: 'round';
  /** Below 1 only: pieces of one opacity are one path, so each fades as
   *  its item does. */
  opacity?: number;
}

/** One merged path: every piece of one look in one chunk. */
export interface FarPath extends FarLook {
  d: string;
}

/** The merged paths of the items in one area of one part. */
export interface FarChunk {
  key: string;
  /** The part its items are: `node`, `edge` or `edge-label`. */
  part: string;
  paths: FarPath[];
}

/** What the merged drawing holds, in paint order: chunks of merged nodes,
 *  edge lines and label backings, and the few other items (frames, their
 *  titles, sequence bands) drawn one by one without their text. */
export type FarEntry =
  | { type: 'chunk'; chunk: FarChunk }
  | { type: 'item'; key: string; item: SceneItem }
  | { type: 'moved'; key: string; transform: string; items: FarMoved[] };

/** An item drawn alone that is moved by a transform, as an editor moves
 *  what it drags: the elements it moves, which stay the same objects from
 *  one frame to the next while only the transform changes. Such items with
 *  the same transform are drawn in one group carrying it. */
export interface FarMoved {
  key: string;
  kind: SceneItem['kind'];
  part: SceneItem['part'];
  /** The item's own opacity, when it has one. */
  opacity?: number | undefined;
  /** The turn of the item before it was moved, when it is turned: its
   *  elements are turned by it inside the move. */
  rotation?: SceneRotation | undefined;
  elements: SceneElement[];
}

/** The merged drawing of a scene. */
export interface FarDrawing {
  entries: FarEntry[];
}

/** One look's piece of an item: its path data in canvas units. */
interface Piece {
  look: string;
  style: FarLook;
  d: string;
}

/** An item's pieces, and where it sits (the first point it draws). */
interface Pieces {
  list: Piece[];
  x: number;
  y: number;
}

/** Whether `el` is the group of copies that draws its item's shadow
 *  (`isShadowCopies` in `@drawsmith/core/svg`, asked the same way here so
 *  the viewer loads nothing of that entry up front). Shadows are off from
 *  the first far level, so the merged drawing leaves them out. */
function isShadowCopies(el: SceneElement): boolean {
  return (
    el.type === 'g' && typeof el['data-drawsmith-shadow-copies'] === 'string'
  );
}

/** Parts merged into chunks; every other part is drawn item by item. */
const MERGED = new Set(['edge', 'edge-label', 'node']);

/** The order parts are painted in; a part not listed goes last. */
const PAINT = [
  'background',
  'frame',
  'rail',
  'collapsed',
  'band',
  'stem',
  'edge',
  'frame-title',
  'edge-label',
  'node',
];

function rank(part: string): number {
  const i = PAINT.indexOf(part);
  return i < 0 ? PAINT.length : i;
}

/** A number written as the scene writes numbers: to 0.01, without trailing
 *  zeros. */
function num(n: number): string {
  const r = Math.round(n * 100) / 100;
  return r === 0 ? '0' : String(r);
}

/** How many numbers each path command takes per repeat. */
const ARITY: Record<string, number> = {
  m: 2,
  l: 2,
  h: 1,
  v: 1,
  c: 6,
  s: 4,
  q: 4,
  t: 2,
  a: 7,
  z: 0,
};

const TOKEN =
  /[MLHVCSQTAZmlhvcsqtaz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

/**
 * Path data moved by (dx, dy), and written so it can follow other path data
 * in one `d`: absolute commands have their points moved, relative ones are
 * kept, and a relative move at the start, which is taken from the origin,
 * becomes absolute. Returns the first point too.
 */
export function shiftPath(
  d: string,
  dx: number,
  dy: number
): { d: string; x: number; y: number } {
  const out: string[] = [];
  let command = '';
  let at = 0;
  let first = true;
  let x0 = Number.NaN;
  let y0 = Number.NaN;
  let pending: number[] = [];
  const flush = (): void => {
    const lower = command.toLowerCase();
    const absolute = command !== lower;
    const n = ARITY[lower] ?? 0;
    if (n === 0 || pending.length < n) return;
    const args = pending;
    pending = [];
    // A relative move as the very first command is taken from the origin.
    if (first && command === 'm') {
      const x = (args[0] as number) + dx;
      const y = (args[1] as number) + dy;
      out.push(`M${num(x)},${num(y)}`);
      x0 = x;
      y0 = y;
      command = 'l';
      first = false;
      return;
    }
    const moved = args.map((v, i) => {
      if (!absolute) return v;
      if (lower === 'h') return v + dx;
      if (lower === 'v') return v + dy;
      if (lower === 'a') return i === 5 ? v + dx : i === 6 ? v + dy : v;
      return i % 2 === 0 ? v + dx : v + dy;
    });
    if (first) {
      x0 = moved[0] as number;
      y0 = moved[1] as number;
    }
    first = false;
    out.push(`${at === 0 ? command : ''}${moved.map(num).join(' ')} `);
    at++;
    // After a move, further pairs are lines.
    if (lower === 'm') {
      command = absolute ? 'L' : 'l';
      at = 0;
    }
  };
  for (const token of d.match(TOKEN) ?? []) {
    const c = token.charCodeAt(0);
    const letter = (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
    if (letter && token !== 'e' && token !== 'E') {
      command = token;
      at = 0;
      pending = [];
      if (token === 'z' || token === 'Z') {
        out.push('Z');
        first = false;
      }
      continue;
    }
    pending.push(Number(token));
    flush();
  }
  return { d: out.join(''), x: x0, y: y0 };
}

/** The point a path starts at, without rewriting it. */
function startOf(d: string): { x: number; y: number } {
  const m = /^\s*M\s*([-+]?[\d.eE+-]+)[\s,]+([-+]?[\d.eE+-]+)/.exec(d);
  return m ? { x: Number(m[1]), y: Number(m[2]) } : { x: 0, y: 0 };
}

/** The offset a `translate(x y)` transform gives; (0, 0) for any other. */
function translation(transform: string | undefined): [number, number] {
  if (!transform) return [0, 0];
  const m = /^\s*translate\(\s*([-+\d.eE]+)[\s,]*([-+\d.eE]+)?\s*\)\s*$/.exec(
    transform
  );
  return m ? [Number(m[1]), Number(m[2] ?? 0)] : [0, 0];
}

/** The key pieces of one look share. */
function lookKey(style: FarLook): string {
  return [
    style.fill,
    style.fillRule ?? '',
    style.stroke,
    style.strokeWidth ?? '',
    style.strokeDasharray ?? '',
    style.strokeLinecap ?? '',
    style.strokeLinejoin ?? '',
    style.opacity ?? '',
  ].join('|');
}

function lookOf(el: {
  fill?: string;
  fillRule?: 'evenodd';
  stroke: string;
  strokeWidth?: number;
  strokeDasharray?: string;
  strokeLinecap?: 'round' | 'butt';
  strokeLinejoin?: 'round';
  opacity?: number;
}): { look: string; style: FarLook } {
  const style: FarLook = {
    // A gradient is merged as its first stop, the colour after the
    // reference: the merged path has no gradient of its own.
    fill: (el.fill ?? 'none').replace(/^url\([^)]*\)\s*/, '') || 'none',
    stroke: el.stroke,
    ...(el.fillRule && { fillRule: el.fillRule }),
    ...(el.strokeWidth !== undefined && { strokeWidth: el.strokeWidth }),
    ...(el.strokeDasharray && { strokeDasharray: el.strokeDasharray }),
    ...(el.strokeLinecap && { strokeLinecap: el.strokeLinecap }),
    ...(el.strokeLinejoin && { strokeLinejoin: el.strokeLinejoin }),
    ...(el.opacity !== undefined && el.opacity < 1 && { opacity: el.opacity }),
  };
  return { look: lookKey(style), style };
}

/** `piece` as it is drawn inside something at `opacity`: the two
 *  multiply, as nested groups' do. */
function faded(piece: Piece, opacity: number | undefined): Piece {
  if (opacity === undefined || !(opacity < 1)) return piece;
  const style = {
    ...piece.style,
    opacity: Math.round((piece.style.opacity ?? 1) * opacity * 1000) / 1000,
  };
  return { look: lookKey(style), style, d: piece.d };
}

/** Pieces of elements drawn at (0, 0), cached by the element list, so an
 *  item moved by a transform reuses the pieces of what it moves. */
const AT_ORIGIN = new WeakMap<readonly SceneElement[], Pieces>();

function piecesOf(elements: readonly SceneElement[]): Pieces {
  const known = AT_ORIGIN.get(elements);
  if (known) return known;
  const list: Piece[] = [];
  let x = Number.NaN;
  let y = Number.NaN;
  const add = (piece: Piece, px: number, py: number): void => {
    list.push(piece);
    if (Number.isNaN(x)) {
      x = px;
      y = py;
    }
  };
  for (const el of elements) {
    if (el.type === 'text' || isShadowCopies(el)) continue;
    if (el.type === 'path') {
      const { look, style } = lookOf(el);
      if (/^\s*M/.test(el.d)) {
        const p = startOf(el.d);
        add({ look, style, d: el.d }, p.x, p.y);
      } else {
        const s = shiftPath(el.d, 0, 0);
        add({ look, style, d: s.d }, s.x, s.y);
      }
    } else if (el.type === 'line') {
      const { look, style } = lookOf({ ...el, fill: 'none' });
      add(
        {
          look,
          style,
          d: `M${num(el.x1)},${num(el.y1)}L${num(el.x2)},${num(el.y2)}`,
        },
        el.x1,
        el.y1
      );
    } else if (el.type === 'g' && el.className !== 'drawsmith-icon') {
      const inner = piecesOf(el.children);
      const [dx, dy] = translation(el.transform);
      for (const given of inner.list) {
        const p = faded(given, el.opacity);
        list.push(
          dx === 0 && dy === 0 ? p : { ...p, d: shiftPath(p.d, dx, dy).d }
        );
      }
      if (Number.isNaN(x) && !Number.isNaN(inner.x)) {
        x = inner.x + dx;
        y = inner.y + dy;
      }
    }
  }
  const out = { list, x, y };
  AT_ORIGIN.set(elements, out);
  return out;
}

/** What an item contributes to the merged drawing: everything it draws but
 *  text and icons, and for an edge's line only the line, not its heads. */
const ITEM_PIECES = new WeakMap<SceneItem, Pieces>();

function itemPieces(item: SceneItem): Pieces {
  const known = ITEM_PIECES.get(item);
  if (known) return known;
  const elements =
    item.part === 'edge' ? edgeLine(item.elements) : item.elements;
  // The item's own opacity joins here and not in `piecesOf`, whose pieces
  // are kept by the element list: two items may share one list.
  const at = turnedPieces(piecesOf(elements), item.rotation);
  const out =
    item.opacity !== undefined && item.opacity < 1
      ? { ...at, list: at.list.map(p => faded(p, item.opacity)) }
      : at;
  ITEM_PIECES.set(item, out);
  return out;
}

/** `at`, the pieces of an item's elements, as drawn under the item's
 *  turn: each path flattened and turned (`rotatedPath`), since a merged
 *  path has no group of its own to turn it. As they are when not turned. */
function turnedPieces(at: Pieces, rotation: SceneRotation | undefined): Pieces {
  if (!rotation) return at;
  const list = at.list.map(p => {
    const d = rotatedPath(p.d, rotation);
    return d === p.d ? p : { ...p, d };
  });
  if (list.every((p, i) => p === at.list[i])) return at;
  const first = list[0];
  const start = first ? startOf(first.d) : { x: at.x, y: at.y };
  return { list, x: start.x, y: start.y };
}

/** Edge lines by the element list they were taken from. */
const LINES = new WeakMap<readonly SceneElement[], SceneElement[]>();

/** An edge item's line without its heads: the first path, inside any
 *  transform groups round it. */
function edgeLine(elements: readonly SceneElement[]): SceneElement[] {
  const known = LINES.get(elements);
  if (known) return known;
  const first = elements[0];
  const out: SceneElement[] = !first
    ? []
    : first.type === 'g' && elements.length === 1
      ? [{ ...first, children: edgeLine(first.children) }]
      : [first];
  LINES.set(elements, out);
  return out;
}

/** An item without its text, its icons and its shadow, for the items
 *  drawn one by one. */
const PLAIN = new WeakMap<SceneItem, SceneItem>();

/** Element lists without their text and icons, by the list they were made
 *  from, so an item moved by a transform keeps the same list inside. */
const STRIPPED = new WeakMap<readonly SceneElement[], SceneElement[]>();

function strip(elements: readonly SceneElement[]): SceneElement[] {
  const known = STRIPPED.get(elements);
  if (known) return known;
  const out: SceneElement[] = [];
  for (const el of elements) {
    if (el.type === 'text') continue;
    if (el.type === 'g') {
      if (el.className === 'drawsmith-icon' || isShadowCopies(el)) continue;
      out.push({ ...el, children: strip(el.children) });
    } else out.push(el);
  }
  STRIPPED.set(elements, out);
  return out;
}

/** `item` without its text and icons. */
export function plainItem(item: SceneItem): SceneItem {
  const known = PLAIN.get(item);
  if (known) return known;
  const out = { ...item, elements: strip(item.elements) };
  PLAIN.set(item, out);
  return out;
}

/** An item as the merged drawing draws one alone: `plainItem`, and for an
 *  edge's line only the line, without its heads. */
const ALONE = new WeakMap<SceneItem, SceneItem>();

function aloneItem(item: SceneItem): SceneItem {
  if (item.part !== 'edge') return plainItem(item);
  const known = ALONE.get(item);
  if (known) return known;
  // A line is a path, perhaps in a group moving it: nothing to strip.
  const out = { ...item, elements: edgeLine(item.elements) };
  ALONE.set(item, out);
  return out;
}

/** Makes merged drawings of the scenes of one diagram, one after another,
 *  keeping what has not changed. */
export interface FarBuilder {
  /**
   * The merged drawing of `scene`. An item that changed since it was
   * merged (one an editor is dragging, say) is taken out of its chunk once
   * and drawn alone from then on, so a drag rebuilds no chunk at each
   * frame; `settle` puts such items back. The node items of the ids in
   * `backdrops` (the document's, from `backdropIds`) are drawn one by one
   * with the frames, beneath the lines, whatever their place in the
   * scene.
   */
  build(scene: Scene, backdrops?: ReadonlySet<Id>): FarDrawing;
  /** Puts the items drawn alone back into their chunks at the next
   *  build; true when there are any. */
  settle(): boolean;
  /** Works out the pieces of up to `count` items of `scene` not yet worked
   *  out, so a later `build` has less to do; true once none are left. */
  prepare(scene: Scene, count: number): boolean;
}

/** How many cells across the scene's longer side the chunks divide it
 *  into. Smaller chunks mean less to draw again where something changes (a
 *  browser draws a whole path again wherever any of it is touched), more
 *  mean more elements: at sixteen a 2,000-node diagram is about 800. */
const CELLS = 16;

/** At most this many changed items are drawn alone; a change to more (a
 *  new diagram, say) rebuilds the chunks instead. */
const ALONE_MOST = 1500;

/** Where one item's pieces sit: by chunk, the pieces in it. */
interface Member {
  item: SceneItem;
  parts: Map<string, Piece[]>;
}

interface Chunked {
  /** By item key, that item's pieces in this chunk. */
  members: Map<string, Piece[]>;
  chunk: FarChunk | null;
}

const KEYS = new WeakMap<SceneItem, string>();

function keyOf(item: SceneItem, index: number): string {
  const known = KEYS.get(item);
  if (known !== undefined) return known;
  const key = `${item.part}\u0000${item.id ?? `#${index}`}`;
  KEYS.set(item, key);
  return key;
}

function rankOfChunk(key: string): number {
  return Number(key.slice(0, key.indexOf(':')));
}

function chunkOf(key: string, members: Map<string, Piece[]>): FarChunk {
  const looks = new Map<string, { style: FarLook; d: string[] }>();
  for (const list of members.values())
    for (const p of list) {
      const at = looks.get(p.look);
      if (at) at.d.push(p.d);
      else looks.set(p.look, { style: p.style, d: [p.d] });
    }
  const paths: FarPath[] = [];
  for (const { style, d } of looks.values())
    paths.push({ ...style, d: d.join('') });
  return { key, part: key.split(':')[1] ?? '', paths };
}

/**
 * An edge's line cut into runs, one for each cell of size `cell` its
 * stretches start in, each run starting with a move to where the last one
 * stopped: the same line, drawn in pieces that each lie near one place, so
 * a long line does not make every chunk it passes reach across the
 * diagram. Path data with relative commands or a closed outline is kept
 * whole.
 */
export function cutLine(
  d: string,
  cell: number
): { d: string; x: number; y: number }[] {
  const tokens = d.match(TOKEN) ?? [];
  if (tokens.some(t => /^[a-zZ]$/.test(t)) || !(cell > 0))
    return [{ d, ...startOf(d) }];
  const runs: { d: string; x: number; y: number }[] = [];
  let parts: string[] = [];
  let cx = Number.NaN;
  let cy = Number.NaN;
  let x = 0;
  let y = 0;
  let run = '';
  let i = 0;
  while (i < tokens.length) {
    let command = tokens[i] as string;
    const n = ARITY[command.toLowerCase()] ?? 0;
    if (!/^[A-Z]$/.test(command) || n === 0) return [{ d, ...startOf(d) }];
    i++;
    while (i < tokens.length && !/^[A-Z]$/.test(tokens[i] as string)) {
      const args = tokens.slice(i, i + n);
      if (args.length < n) return [{ d, ...startOf(d) }];
      i += n;
      const here = `${Math.floor(x / cell)}:${Math.floor(y / cell)}`;
      if (command === 'M' || here !== run || parts.length === 0) {
        const mx = command === 'M' ? Number(args[0]) : x;
        const my = command === 'M' ? Number(args[1]) : y;
        if (parts.length > 0) runs.push({ d: parts.join(''), x: cx, y: cy });
        parts = [`M${num(mx)},${num(my)}`];
        cx = mx;
        cy = my;
        run = `${Math.floor(mx / cell)}:${Math.floor(my / cell)}`;
        if (command === 'M') {
          x = mx;
          y = my;
          // Further pairs after a move are lines.
          command = 'L';
          continue;
        }
      }
      parts.push(`${command}${args.join(' ')}`);
      const v = args.map(Number);
      if (command === 'H') x = v[0] as number;
      else if (command === 'V') y = v[0] as number;
      else {
        x = v[n - 2] as number;
        y = v[n - 1] as number;
      }
    }
  }
  if (parts.length > 0) runs.push({ d: parts.join(''), x: cx, y: cy });
  // In one cell: as it was written.
  return runs.length === 1 ? [{ d, x: cx, y: cy }] : runs;
}

/** An item's pieces by the chunk they go in, for cells of one size: an
 *  edge's line cut into runs by place, any other item whole, by where it
 *  starts. Kept for each item while the size stays. */
const PLACED = new WeakMap<
  SceneItem,
  { cell: number; parts: Map<string, Piece[]> }
>();

function placed(item: SceneItem, cell: number): Map<string, Piece[]> {
  const known = PLACED.get(item);
  if (known && known.cell === cell) return known.parts;
  const pieces = itemPieces(item);
  const r = rank(item.part);
  const at = (x: number, y: number): string =>
    `${r}:${item.part}:${Number.isNaN(x) ? 0 : Math.floor(x / cell)}:${Number.isNaN(y) ? 0 : Math.floor(y / cell)}`;
  const parts = new Map<string, Piece[]>();
  const add = (key: string, piece: Piece): void => {
    const list = parts.get(key);
    if (list) list.push(piece);
    else parts.set(key, [piece]);
  };
  if (item.part === 'edge')
    for (const p of pieces.list)
      for (const run of cutLine(p.d, cell))
        add(at(run.x, run.y), { look: p.look, style: p.style, d: run.d });
  else {
    const key = at(pieces.x, pieces.y);
    for (const p of pieces.list) add(key, p);
  }
  PLACED.set(item, { cell, parts });
  return parts;
}

const NO_BACKDROPS: ReadonlySet<Id> = new Set();

/** Starts a builder for the scenes of one diagram. */
export function createFarBuilder(): FarBuilder {
  /** What each chunk holds. */
  const chunks = new Map<string, Chunked>();
  /** Where each merged item is. */
  const merged = new Map<string, Member>();
  /** The items merged, as objects: an item seen again is known at once. */
  let mergedItems = new WeakSet<SceneItem>();
  /** The chunks in paint order, while no chunk comes or goes. */
  let order: Chunked[] | null = null;
  let cell = 0;
  let folding = true;
  let alone = 0;
  /** How far `prepare` has looked through the scene it was last given. */
  let next = 0;
  let preparing: Scene | null = null;

  /** The cell size for a scene: kept while the diagram is within half or
   *  twice the size it was made for. */
  const cellFor = (scene: Scene): number => {
    const vb = scene.viewBox;
    const size = Math.max(vb.w, vb.h, 1) / CELLS;
    return cell === 0 || size > cell * 2 || size < cell / 2 ? size : cell;
  };

  const take = (key: string, dirty: Set<string>): void => {
    const m = merged.get(key);
    if (!m) return;
    merged.delete(key);
    mergedItems.delete(m.item);
    for (const chunk of m.parts.keys()) {
      chunks.get(chunk)?.members.delete(key);
      dirty.add(chunk);
    }
  };

  return {
    prepare(scene, count) {
      const items = scene.items;
      if (scene !== preparing) {
        preparing = scene;
        next = 0;
      }
      const size = cellFor(scene);
      let done = 0;
      while (next < items.length && done < count) {
        const item = items[next++] as SceneItem;
        if (MERGED.has(item.part) && PLACED.get(item)?.cell !== size) {
          placed(item, size);
          done++;
        }
      }
      return next >= items.length;
    },

    settle() {
      if (alone === 0) return false;
      folding = true;
      return true;
    },

    build(scene, backdrops = NO_BACKDROPS) {
      // The cells follow the diagram's size: one that has grown or shrunk
      // by half (another diagram in the same view, say) starts afresh.
      const size = cellFor(scene);
      if (size !== cell) {
        cell = size;
        chunks.clear();
        merged.clear();
        mergedItems = new WeakSet();
        order = null;
        folding = true;
      }
      // Items drawn one by one, by the rank of their part.
      const singles: FarEntry[][] = PAINT.map(() => []);
      singles.push([]);
      // Items drawn alone that a transform moves, by rank, then transform.
      const moved: Map<string, FarMoved[]>[] = singles.map(() => new Map());
      const single = (item: SceneItem, key: string): void => {
        const r =
          item.kind === 'node' &&
          item.id !== undefined &&
          backdrops.has(item.id)
            ? rank('frame')
            : rank(item.part);
        (singles[r] as FarEntry[]).push({
          type: 'item',
          key,
          item,
        });
      };
      const changed: { key: string; item: SceneItem }[] = [];
      let kept = 0;
      scene.items.forEach((item, index) => {
        if (mergedItems.has(item)) {
          kept++;
          return;
        }
        const key = keyOf(item, index);
        if (
          !MERGED.has(item.part) ||
          (item.id !== undefined && backdrops.has(item.id))
        ) {
          single(plainItem(item), key);
          return;
        }
        if (merged.has(key)) kept++;
        changed.push({ key, item });
      });
      const fold = folding || changed.length > ALONE_MOST;
      folding = false;
      const dirty = new Set<string>();
      // Items gone from the scene leave their chunks.
      if (kept < merged.size) {
        const present = new Set<string>();
        scene.items.forEach((item, index) => {
          present.add(keyOf(item, index));
        });
        for (const key of [...merged.keys()])
          if (!present.has(key)) take(key, dirty);
      }
      alone = 0;
      for (const { key, item } of changed) {
        take(key, dirty);
        if (!fold) {
          const a = aloneItem(item);
          const g = a.elements[0];
          if (
            a.elements.length === 1 &&
            g?.type === 'g' &&
            g.transform &&
            !g.className
          ) {
            const byMove = moved[rank(item.part)] as Map<string, FarMoved[]>;
            const list = byMove.get(g.transform);
            // A turned item's turn was moved with it: the record carries
            // the turn of the item before the move, inside the move.
            const r = a.rotation;
            const [dx, dy] = r ? translation(g.transform) : [0, 0];
            const m: FarMoved = {
              key,
              kind: a.kind,
              part: a.part,
              opacity: a.opacity,
              ...(r ? { rotation: { ...r, x: r.x - dx, y: r.y - dy } } : {}),
              elements: g.children,
            };
            if (list) list.push(m);
            else byMove.set(g.transform, [m]);
          } else single(a, key);
          alone++;
          continue;
        }
        const parts = placed(item, cell);
        if (parts.size === 0) continue;
        merged.set(key, { item, parts });
        mergedItems.add(item);
        for (const [chunk, list] of parts) {
          let c = chunks.get(chunk);
          if (!c) {
            c = { members: new Map(), chunk: null };
            chunks.set(chunk, c);
            order = null;
          }
          c.members.set(key, list);
          dirty.add(chunk);
        }
      }
      for (const key of dirty) {
        const c = chunks.get(key);
        if (!c) continue;
        if (c.members.size === 0) {
          chunks.delete(key);
          order = null;
        } else c.chunk = chunkOf(key, c.members);
      }
      order ??= [...chunks.entries()]
        .sort(([a], [b]) => {
          const r = rankOfChunk(a) - rankOfChunk(b);
          return r || (a < b ? -1 : a > b ? 1 : 0);
        })
        .map(([, c]) => c);
      const built = order
        .map(c => c.chunk)
        .filter((c): c is FarChunk => c !== null);
      // Chunks and single items, in paint order: everything of one part
      // before the next, chunks of a part beneath what of it is drawn alone.
      const entries: FarEntry[] = [];
      let c = 0;
      singles.forEach((list, r) => {
        while (c < built.length && rankOfChunk((built[c] as FarChunk).key) <= r)
          entries.push({ type: 'chunk', chunk: built[c++] as FarChunk });
        for (const e of list) entries.push(e);
        let i = 0;
        for (const [transform, items] of moved[r] as Map<string, FarMoved[]>)
          entries.push({
            type: 'moved',
            key: `moved:${r}:${i++}`,
            transform,
            items,
          });
      });
      for (; c < built.length; c++)
        entries.push({ type: 'chunk', chunk: built[c] as FarChunk });
      return { entries };
    },
  };
}
