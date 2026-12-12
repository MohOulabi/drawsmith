/**
 * A draw.io page's cells to a document. A page is an `mxGraphModel` whose
 * `root` holds `mxCell` elements (some wrapped in `object` or `UserObject`,
 * which then carry the id and label): the root cell, layers whose parent is
 * the root, and vertices and edges whose parent is a layer, a vertex or,
 * for a line's labels, an edge. Positions are relative to the parent
 * vertex, so they are made absolute here.
 */

import { pageLink } from '../file/links';
import { normalAngle } from '../geometry/angle';
import { coerceDoc, isUsableLink, LIMITS } from '../index';
import { isDotPattern } from '../model/dash-pattern';
import {
  hasRunStyle,
  normalRuns,
  refitRuns,
  wholeRunsToStyle,
} from '../model/runs';
import type {
  ArrowHead,
  Color,
  DashStyle,
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  EdgeStyle,
  FontWeight,
  GradientDirection,
  GroupStyle,
  HexColor,
  NodeStyle,
  Point,
  Side,
  TextRun,
} from '../model/types';
import { htmlToText } from './labels';
import type { DrawioFont } from './start';
import {
  isOn,
  parseStyle,
  type ReadColor,
  readColor,
  readNumber,
  type Style,
  withOpacity,
} from './style';
import {
  DRAWIO_JUMP_SIZE,
  DRAWIO_JUMPS,
  type DrawioShapeRow,
  headRow,
  isShapeName,
  routingRow,
  shapeRow,
} from './tables';
import type { WarningList } from './warnings';
import { childNamed, type XmlElement } from './xml';

/** One cell as read from the page. */
interface Cell {
  /** The id draw.io gave it, by which other cells name it. */
  readonly raw: string;
  /** The id it has in the document. */
  id: string;
  readonly cell: XmlElement;
  /** The `object` or `UserObject` around it, if any. */
  readonly wrapper: XmlElement | undefined;
  readonly parent: string | undefined;
  readonly style: Style;
  readonly vertex: boolean;
  readonly edge: boolean;
  readonly geometry: XmlElement | undefined;
  role: Role;
  /** The text of its label, HTML reduced; '' when it has none. */
  label: string;
  /** Its label in several looks, read from its HTML. */
  runs?: TextRun[];
}

type Role =
  | 'root'
  | 'layer'
  | 'node'
  | 'box'
  | 'row'
  | 'group'
  | 'edge'
  | 'edge-label'
  | 'skip';

/** A box drawn at an absolute place. */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const TEXT_LIMIT = LIMITS.textLength;

/** The least width of a figure drawn as the actor icon, so a short name
 *  fits under it, and the height of the row its label takes there. */
const ACTOR_WIDTH = 84;
const ACTOR_LABEL_ROW = 28;

/** The attribute of the cell, or of its wrapper for the id and label. */
function attr(c: Cell, name: string): string | undefined {
  return c.cell.attrs.get(name);
}

/** How a cell is named in a message: its label, else its id. */
function named(c: Cell): string {
  const text = c.label.replace(/\s+/g, ' ').trim();
  return text
    ? `"${text.length > 40 ? `${text.slice(0, 39)}…` : text}" (cell ${c.raw || '?'})`
    : `Cell ${c.raw || '?'}`;
}

function clampCoord(v: number): number {
  return Math.max(-LIMITS.coordinate, Math.min(LIMITS.coordinate, v));
}

function clampSize(v: number): number {
  return Math.min(LIMITS.size, v);
}

/** Everything a page read needs while it is read. */
class PageReader {
  readonly cells: Cell[] = [];
  readonly byRaw = new Map<string, Cell>();
  readonly children = new Map<string, Cell[]>();
  readonly abs = new Map<Cell, Box>();
  /** Cells whose parent chain loops, read at the top. */
  readonly cyclic = new Set<Cell>();
  /** Whether each vertex asked about is a stack of rows. */
  readonly stacks = new Map<Cell, boolean>();
  formatting = false;
  clamped = false;
  /** Cells whose label links have been mapped. */
  readonly linksRead = new Set<Cell>();
  readonly w: WarningList;
  /** The fonts the page names, filled as cells are read. */
  readonly fonts: DrawioFont[];
  /** The id each page of the file has in the file read, by the id
   *  draw.io gave it, when the file is read whole. */
  readonly pages: ReadonlyMap<string, string> | undefined;

  constructor(
    w: WarningList,
    root: XmlElement,
    fonts: DrawioFont[] = [],
    pages?: ReadonlyMap<string, string>
  ) {
    this.w = w;
    this.fonts = fonts;
    this.pages = pages;
    this.collect(root);
  }

  private collect(root: XmlElement): void {
    const used = new Set<string>();
    for (const el of root.children) {
      let cell: XmlElement | undefined;
      let wrapper: XmlElement | undefined;
      if (el.name === 'mxCell') cell = el;
      else if (el.name === 'object' || el.name === 'UserObject') {
        wrapper = el;
        cell = childNamed(el, 'mxCell');
      }
      if (!cell) continue;
      const raw = (wrapper ?? cell).attrs.get('id') ?? '';
      used.add(raw);
      const style = parseStyle(cell.attrs.get('style'));
      const c: Cell = {
        raw,
        id: raw,
        cell,
        wrapper,
        parent: cell.attrs.get('parent'),
        style,
        vertex: cell.attrs.get('vertex') === '1',
        edge: cell.attrs.get('edge') === '1',
        geometry: cell.children.find(
          g =>
            g.name === 'mxGeometry' &&
            (g.attrs.get('as') ?? 'geometry') === 'geometry'
        ),
        role: 'skip',
        label: '',
      };
      const value = wrapper
        ? (wrapper.attrs.get('label') ?? '')
        : (cell.attrs.get('value') ?? '');
      c.label = this.labelText(value, style, c);
      this.cells.push(c);
    }
    // Ids: every cell's own where it is usable, else another.
    const taken = new Set<string>();
    let minted = 0;
    const mint = (base: string): string => {
      let id: string;
      do id = `${base}:${++minted}`;
      while (used.has(id) || taken.has(id));
      return id;
    };
    for (const c of this.cells) {
      if (c.raw && !this.byRaw.has(c.raw)) this.byRaw.set(c.raw, c);
      if (c.raw === '') {
        c.id = mint('cell');
        this.w.add(
          'renamed-id',
          `A cell with no id was given the id ${c.id}.`,
          undefined,
          'info'
        );
      } else if (c.raw.length > LIMITS.idLength) {
        c.id = mint(c.raw.slice(0, 200));
        this.w.add(
          'renamed-id',
          `A cell's id is longer than ${LIMITS.idLength} characters; it is ${c.id} in the document.`,
          c.raw.slice(0, 200),
          'info'
        );
      } else if (taken.has(c.raw)) {
        c.id = mint(c.raw);
        this.w.add(
          'duplicate-id',
          `Two cells have the id ${c.raw}; the second is ${c.id} in the document.`,
          c.raw,
          'info'
        );
      }
      taken.add(c.id);
    }
    for (const c of this.cells) {
      if (c.parent === undefined) continue;
      const list = this.children.get(c.parent);
      if (list) list.push(c);
      else this.children.set(c.parent, [c]);
    }
  }

  /** A label's text: HTML reduced when the style says it is HTML. */
  labelText(value: string, style: Style, cell?: Cell): string {
    let text = value;
    if (isOn(style, 'html') && /[<&]/.test(value)) {
      const reduced = htmlToText(value);
      text = reduced.text;
      if (reduced.reduced) this.formatting = true;
      if (reduced.runs && cell) cell.runs = reduced.runs;
    }
    return text.replace(/\r\n?/g, '\n');
  }

  /** The cell's parent, when it is a cell of this page that is not itself
   *  or one of its own children. */
  parentOf(c: Cell): Cell | undefined {
    if (c.parent === undefined || this.cyclic.has(c)) return undefined;
    const p = this.byRaw.get(c.parent);
    return p === c ? undefined : p;
  }

  /** Finds the cells whose parent chain loops, so every walk up stops. */
  findCycles(): void {
    const state = new Map<Cell, 1 | 2>();
    for (const start of this.cells) {
      if (state.has(start)) continue;
      const path: Cell[] = [];
      let c: Cell | undefined = start;
      while (c && !state.has(c)) {
        state.set(c, 1);
        path.push(c);
        const p: Cell | undefined =
          c.parent === undefined ? undefined : this.byRaw.get(c.parent);
        if (p && state.get(p) === 1) {
          this.cyclic.add(p);
          this.w.add(
            'parent-cycle',
            `${named(p)} is inside itself through its parents; it is read at the top.`,
            p.raw
          );
          break;
        }
        c = p;
      }
      for (const done of path) state.set(done, 2);
    }
  }

  num(c: Cell, el: XmlElement | undefined, name: string): number {
    const v = el?.attrs.get(name);
    if (v === undefined) return 0;
    const n = readNumber(v);
    if (n === undefined) {
      this.w.add(
        'invalid-value',
        `${named(c)}: ${name}="${v.slice(0, 20)}" is not a number; 0 is used.`,
        c.raw,
        'warning',
        { given: `${name}=${v.slice(0, 20)}` }
      );
      return 0;
    }
    return n;
  }

  /** The absolute box of a vertex, its geometry added to its parent
   *  vertex's place. Worked out up the chain without recursion. */
  boxOf(c: Cell): Box {
    const known = this.abs.get(c);
    if (known) return known;
    const chain: Cell[] = [];
    let at: Cell | undefined = c;
    while (at && !this.abs.has(at) && at.vertex) {
      chain.push(at);
      at = this.parentOf(at);
    }
    for (let i = chain.length - 1; i >= 0; i--) {
      const v = chain[i] as Cell;
      const p = this.parentOf(v);
      const origin = p?.vertex ? this.abs.get(p) : undefined;
      const g = v.geometry;
      let x = this.num(v, g, 'x');
      let y = this.num(v, g, 'y');
      const w = Math.max(0, this.num(v, g, 'width'));
      const h = Math.max(0, this.num(v, g, 'height'));
      if (origin && g?.attrs.get('relative') === '1') {
        x *= origin.w;
        y *= origin.h;
        const offset = g ? childNamed(g, 'mxPoint') : undefined;
        if (offset?.attrs.get('as') === 'offset') {
          x += this.num(v, offset, 'x');
          y += this.num(v, offset, 'y');
        }
      }
      this.abs.set(v, {
        x: (origin?.x ?? 0) + x,
        y: (origin?.y ?? 0) + y,
        w,
        h,
      });
    }
    return this.abs.get(c) ?? { x: 0, y: 0, w: 0, h: 0 };
  }

  /** Where the coordinates of an edge's points start: its parent vertex's
   *  place, or the page's origin. */
  originOf(c: Cell): { x: number; y: number } {
    const p = this.parentOf(c);
    return p?.vertex ? this.boxOf(p) : { x: 0, y: 0 };
  }

  point(c: Cell, el: XmlElement): Point {
    const o = this.originOf(c);
    return {
      x: this.coord(o.x + this.num(c, el, 'x')),
      y: this.coord(o.y + this.num(c, el, 'y')),
    };
  }

  coord(v: number): number {
    const k = clampCoord(v);
    if (k !== v) this.clamped = true;
    return k;
  }
}

/** The shape row and name for a vertex's style. */
function shapeOf(style: Style): {
  name: string;
  row: DrawioShapeRow | undefined;
} {
  const rounded = isOn(style, 'rounded');
  const given = style.values.get('shape');
  if (given !== undefined && given !== '')
    return { name: given, row: shapeRow(given, rounded) };
  const name = style.names.find(n => isShapeName(n)) ?? 'rectangle';
  return { name, row: shapeRow(name, rounded) };
}

/** Whether a vertex is a stack of rows: draw.io's class and entity boxes
 *  are a swimlane laid out as a stack, every child a plain row. */
function isStackBox(r: PageReader, c: Cell): boolean {
  const known = r.stacks.get(c);
  if (known !== undefined) return known;
  const kids = (r.children.get(c.raw) ?? []).filter(k => k.vertex);
  const stack =
    c.style.values.get('childLayout') === 'stackLayout' &&
    kids.length > 0 &&
    kids.every(k => !(r.children.get(k.raw) ?? []).some(g => g.vertex));
  r.stacks.set(c, stack);
  return stack;
}

function isTable(c: Cell): boolean {
  return c.style.values.get('shape') === 'table';
}

/** The options `readPage` takes. */
export interface ReadPageOptions {
  readonly warnings: WarningList;
}

/**
 * Reads one page's `mxGraphModel` into a document. Never throws for any
 * input it can be given; the caller guards it anyway.
 */
export function readPage(
  model: XmlElement,
  w: WarningList,
  fonts: DrawioFont[] = [],
  pages?: ReadonlyMap<string, string>
): DiagramDoc {
  const rootEl = childNamed(model, 'root');
  const r = new PageReader(
    w,
    rootEl ?? { name: 'root', attrs: new Map(), children: [], text: '' },
    fonts,
    pages
  );
  r.findCycles();

  // Roles: the root cell and layers first, then what each vertex is.
  const layers: Cell[] = [];
  for (const c of r.cells) {
    const p = r.parentOf(c);
    if (!c.vertex && !c.edge) {
      if (!p) c.role = 'root';
      else if (!r.parentOf(p)) {
        c.role = 'layer';
        layers.push(c);
      }
    }
  }
  if (layers.length > 1)
    w.add(
      'layers-flattened',
      `The page has ${layers.length} layers (${layers
        .slice(0, 5)
        .map(l => (l.label ? `"${l.label}"` : l.raw))
        .join(
          ', '
        )}${layers.length > 5 ? ', …' : ''}); they are read as one, in order.`,
      undefined,
      'info',
      { count: layers.length }
    );

  for (const c of r.cells) {
    if (c.edge) {
      c.role = 'edge';
      continue;
    }
    if (!c.vertex) continue;
    const p = r.parentOf(c);
    if (p?.edge) {
      c.role = 'edge-label';
      continue;
    }
    // A box's rows, and the cells of a table's rows.
    const pp = p ? r.parentOf(p) : undefined;
    if (
      (p?.vertex && (isStackBox(r, p) || isTable(p))) ||
      (pp?.vertex && isTable(pp))
    ) {
      c.role = 'row';
      continue;
    }
    if (isStackBox(r, c) || isTable(c)) {
      c.role = 'box';
      continue;
    }
    const kids = r.children.get(c.raw) ?? [];
    const { row } = shapeOf(c.style);
    if (
      kids.some(k => k.vertex && !r.cyclic.has(k)) ||
      isOn(c.style, 'container') ||
      row?.to === 'frame'
    )
      c.role = 'group';
    else if (c.style.names.includes('group')) c.role = 'skip';
    else c.role = 'node';
  }

  // Hidden and locked, as draw.io has them: a cell is hidden when it or
  // anything it is inside (a layer, a container) is.
  const hiddenMemo = new Map<Cell, boolean>();
  const lockedMemo = new Map<Cell, boolean>();
  const inherited = (
    c: Cell,
    memo: Map<Cell, boolean>,
    own: (c: Cell) => boolean
  ): boolean => {
    const chain: Cell[] = [];
    let at: Cell | undefined = c;
    while (at && !memo.has(at)) {
      chain.push(at);
      at = r.parentOf(at);
    }
    let value = at ? (memo.get(at) as boolean) : false;
    for (let i = chain.length - 1; i >= 0; i--) {
      const x = chain[i] as Cell;
      value = value || own(x);
      memo.set(x, value);
    }
    return memo.get(c) as boolean;
  };
  const isHidden = (c: Cell) =>
    inherited(c, hiddenMemo, x => attr(x, 'visible') === '0');
  const isLocked = (c: Cell) =>
    inherited(c, lockedMemo, x => isOn(x.style, 'locked'));

  /** The nearest group a cell is inside. */
  const groupMemo = new Map<Cell, string | undefined>();
  const groupOf = (c: Cell): string | undefined => {
    const chain: Cell[] = [];
    let at = r.parentOf(c);
    let found: string | undefined;
    while (at) {
      if (groupMemo.has(at)) {
        found = groupMemo.get(at);
        break;
      }
      if (at.role === 'group') {
        found = at.id;
        break;
      }
      chain.push(at);
      at = r.parentOf(at);
    }
    for (const x of chain) groupMemo.set(x, found);
    return found;
  };

  const nodes: DiagramNode[] = [];
  const groups: DiagramGroup[] = [];
  const edges: DiagramEdge[] = [];
  /** Where an end attaches, by draw.io id: the element's id, and whether
   *  the end was moved there from a row or cell. */
  const ends = new Map<string, { id: string; moved: boolean; node: boolean }>();
  const boxes = new Map<string, Box>();

  for (const c of r.cells) {
    if (c.role === 'node' || c.role === 'box') {
      const node = readNode(r, c);
      withRuns(r, node, c);
      wholeRunsToStyle(node);
      const g = groupOf(c);
      if (g !== undefined) node.group = g;
      if (isHidden(c)) node.hidden = true;
      if (isLocked(c)) node.locked = true;
      nodes.push(node);
      ends.set(c.raw, { id: c.id, moved: false, node: true });
      boxes.set(c.id, r.boxOf(c));
    } else if (c.role === 'group') {
      const group = readGroup(r, c);
      withRuns(r, group, c);
      wholeRunsToStyle(group);
      const g = groupOf(c);
      if (g !== undefined) group.group = g;
      if (isHidden(c)) group.hidden = true;
      if (isLocked(c)) group.locked = true;
      groups.push(group);
      ends.set(c.raw, { id: c.id, moved: false, node: false });
    }
  }
  // An end on a row, or on a table's cell, goes to its box.
  for (const c of r.cells) {
    if (c.role !== 'row') continue;
    let at = r.parentOf(c);
    while (at && at.role === 'row') at = r.parentOf(at);
    const box = at ? ends.get(at.raw) : undefined;
    if (box) ends.set(c.raw, { id: box.id, moved: true, node: true });
  }

  const labels = new Map<string, Cell[]>();
  for (const c of r.cells)
    if (c.role === 'edge-label' && c.parent !== undefined) {
      const list = labels.get(c.parent);
      if (list) list.push(c);
      else labels.set(c.parent, [c]);
    }

  const borders = new BorderIndex(boxes);
  for (const c of r.cells) {
    if (c.role !== 'edge') continue;
    const at = labels.get(c.raw) ?? [];
    const edge = readEdge(r, c, ends, borders, at);
    if (!edge) continue;
    if (isHidden(c)) edge.hidden = true;
    if (isLocked(c)) edge.locked = true;
    edges.push(edge);
  }

  if (r.formatting)
    w.addOnce(
      'formatting-reduced',
      'Labels written as HTML were reduced to their text and line breaks; bold, colours, lists and links inside them were left out.'
    );
  if (r.clamped)
    w.addOnce(
      'value-clamped',
      'Positions or sizes beyond what the document allows were brought within it.'
    );

  const doc: DiagramDoc = {
    version: 1,
    notation: { name: 'drawio' },
    nodes,
    edges,
  };
  if (groups.length > 0) doc.groups = groups;
  const background = readColor(model.attrs.get('background'));
  if (background && background !== 'none' && background !== 'invalid')
    doc.background = background;
  // The document is built to be valid; coerceDoc is the guard that keeps
  // it so, and anything it had to repair is reported.
  const coerced = coerceDoc(doc);
  for (const note of coerced.notes)
    w.add('internal-error', `Repaired: ${note.message}`, undefined, 'info');
  return coerced.doc;
}

/** Node ends' boxes by the coordinates of their sides, to find a box
 *  whose border a loose end of a line lies on. */
class BorderIndex {
  private readonly xs = new Map<number, string[]>();
  private readonly ys = new Map<number, string[]>();
  private readonly boxes: Map<string, Box>;

  constructor(boxes: Map<string, Box>) {
    this.boxes = boxes;
    for (const [id, b] of boxes) {
      if (b.w <= 0 || b.h <= 0) continue;
      for (const x of [b.x, b.x + b.w]) push(this.xs, Math.round(x), id);
      for (const y of [b.y, b.y + b.h]) push(this.ys, Math.round(y), id);
    }
  }

  /** The node whose border holds the point, within one unit, with the
   *  side and the place along it. The first one found wins. */
  at(p: Point): { id: string; side: Side; at: number } | undefined {
    const near = (map: Map<number, string[]>, v: number): string[] => [
      ...(map.get(Math.round(v) - 1) ?? []),
      ...(map.get(Math.round(v)) ?? []),
      ...(map.get(Math.round(v) + 1) ?? []),
    ];
    for (const id of [...near(this.xs, p.x), ...near(this.ys, p.y)]) {
      const b = this.boxes.get(id) as Box;
      const side = sideOf(b, p);
      if (side) return { id, ...side };
    }
    return undefined;
  }
}

function push(map: Map<number, string[]>, key: number, id: string): void {
  const list = map.get(key);
  if (list) list.push(id);
  else map.set(key, [id]);
}

/** The side of a box a point lies on, within one unit, and its place
 *  along that side. */
function sideOf(b: Box, p: Point): { side: Side; at: number } | undefined {
  const along = (v: number, from: number, size: number) =>
    Math.max(0, Math.min(1, (v - from) / size));
  const inX = p.x >= b.x - 1 && p.x <= b.x + b.w + 1;
  const inY = p.y >= b.y - 1 && p.y <= b.y + b.h + 1;
  if (inY && Math.abs(p.x - b.x) <= 1)
    return { side: 'left', at: along(p.y, b.y, b.h) };
  if (inY && Math.abs(p.x - (b.x + b.w)) <= 1)
    return { side: 'right', at: along(p.y, b.y, b.h) };
  if (inX && Math.abs(p.y - b.y) <= 1)
    return { side: 'top', at: along(p.x, b.x, b.w) };
  if (inX && Math.abs(p.y - (b.y + b.h)) <= 1)
    return { side: 'bottom', at: along(p.x, b.x, b.w) };
  return undefined;
}

/** A fraction rounded to four places, so 1/3 reads as 0.3333. */
function fraction(v: number): number {
  return Math.round(Math.max(0, Math.min(1, v)) * 10_000) / 10_000;
}

/** A label cut to the document's limit. */
function limitText(r: PageReader, c: Cell, text: string): string {
  if (text.length <= TEXT_LIMIT) return text;
  r.w.add(
    'truncated',
    `${named(c)}: its label is longer than ${TEXT_LIMIT} characters and was cut.`,
    c.raw
  );
  return text.slice(0, TEXT_LIMIT);
}

/** A colour, reporting one that cannot be read. */
function color(r: PageReader, c: Cell, key: string): ReadColor {
  const value = c.style.values.get(key);
  const read = readColor(value);
  if (read === 'invalid')
    r.w.add(
      'invalid-value',
      `${named(c)}: ${key}=${(value ?? '').slice(0, 30)} is not a colour Drawsmith reads; the default is used.`,
      c.raw,
      'warning',
      { given: `${key}=${(value ?? '').slice(0, 30)}` }
    );
  return read;
}

/** What style keys a cell has that are left out, to say once per cell. */
function droppedStyle(c: Cell, kind: 'node' | 'group' | 'edge'): string[] {
  const s = c.style;
  const out: string[] = [];
  // A node and a frame cast the document's shadow (`looks`); a line has
  // none.
  if (kind === 'edge' && isOn(s, 'shadow')) out.push('shadow');
  if (isOn(s, 'glass')) out.push('glass');
  if (isOn(s, 'sketch')) out.push('the sketched look');
  // A node's and a plain container's gradient is read (`fadeOf`).
  const gradient = readColor(s.values.get('gradientColor'));
  if (kind === 'edge' && gradient && gradient !== 'none')
    out.push('the gradient');
  if (kind !== 'edge') {
    // A node keeps its rotation as its angle (`angleOf`) and its flips as
    // its own (`flipOf`); a group can neither turn nor flip.
    if (
      kind === 'group' &&
      (readNumber(s.values.get('rotation')) ?? 0) % 360 !== 0
    )
      out.push('the rotation');
    if (kind === 'group' && (isOn(s, 'flipH') || isOn(s, 'flipV')))
      out.push('the flip');
    const direction = s.values.get('direction');
    if (direction && direction !== 'east') out.push(`direction=${direction}`);
    const lp = s.values.get('labelPosition');
    const vp = s.values.get('verticalLabelPosition');
    if ((lp && lp !== 'center') || (vp && vp !== 'middle'))
      out.push('the label placed outside the shape');
  } else {
    if (isOn(s, 'flowAnimation')) out.push('the animation');
    const shape = s.values.get('shape');
    if (shape && shape !== 'connector') out.push(`shape=${shape}`);
  }
  return out;
}

/** The style key each thing `droppedStyle` and its callers name is
 *  written with, for a host that says the warning in its own words. */
const DROPPED_KEYS: Readonly<Record<string, string>> = {
  shadow: 'shadow',
  glass: 'glass',
  'the sketched look': 'sketch',
  'the gradient': 'gradientColor',
  'the rotation': 'rotation',
  'the flip': 'flipH',
  'the label placed outside the shape': 'labelPosition',
  'the animation': 'flowAnimation',
  'the fill opacity': 'fillOpacity',
  'the outline opacity': 'strokeOpacity',
  'the title running down the side': 'horizontal',
  'the title band fill': 'fillColor',
  'the hidden line': 'strokeColor',
  'the background of one of its labels': 'labelBackgroundColor',
};

function droppedKey(what: string): string {
  if (what.startsWith('direction=')) return 'direction';
  if (what.startsWith('gradientDirection=')) return 'gradientDirection';
  if (what.startsWith('shape=')) return 'shape';
  if (what.startsWith('the font ')) return 'fontFamily';
  return DROPPED_KEYS[what] ?? what;
}

function reportDropped(r: PageReader, c: Cell, list: string[]): void {
  if (list.length === 0) return;
  r.w.add(
    'style-dropped',
    `${named(c)}: ${list.join(', ')} ${list.length === 1 ? 'is' : 'are'} not carried.`,
    c.raw,
    'warning',
    { given: [...new Set(list.map(droppedKey))].join(', ') }
  );
}

/** Opacity from 0 to 100 for one colour of a cell, by the style's own
 *  key for it. The whole cell's `opacity` is the element's own
 *  (`looks`). */
function opacityOf(s: Style, key: string): number {
  const own = readNumber(s.values.get(key)) ?? 100;
  return Math.max(0, Math.min(100, own));
}

/** The shadow draw.io's `shadow=1` is read as: the first the default
 *  theme has and the editor's shadow choice offers after none. draw.io
 *  has one shadow, whose colour, offset and blur keys are not read. */
export const DRAWIO_SHADOW = 'low';

/** The whole cell's look: its `opacity` as the element's, and for a node
 *  or a frame its `shadow` and its dashed outline (`dashed=1`, drawn in
 *  the theme's dash, or its dot when `dashPattern` is one of dots). */
function looks(
  s: Style,
  into: {
    opacity?: number;
    shadow?: string;
    dash?: boolean;
    dashStyle?: DashStyle;
  },
  box: boolean
): void {
  const opacity = readNumber(s.values.get('opacity'));
  if (opacity !== undefined && opacity < 100)
    into.opacity = Math.round(Math.max(0, opacity)) / 100;
  if (box && isOn(s, 'shadow')) into.shadow = DRAWIO_SHADOW;
  if (box && isOn(s, 'dashed')) {
    into.dash = true;
    if (dotted(s)) into.dashStyle = 'dotted';
  }
}

/** Whether a dashed cell's `dashPattern` is one of dots, as draw.io's
 *  own dotted patterns (`1 1`, `1 2`, `1 4`) are: draw.io counts it in
 *  the line's widths. */
function dotted(s: Style): boolean {
  const pattern = s.values.get('dashPattern');
  return pattern !== undefined && isDotPattern(pattern, 1);
}

/** draw.io's label inset, as a node's padding: `spacing` (2 when it is
 *  not written) on every side, and each side's own key added to it. A
 *  node with none of the keys keeps the document's inset. */
function paddingOf(s: Style): NodeStyle['padding'] {
  const sides = ['Top', 'Right', 'Bottom', 'Left'].map(side =>
    readNumber(s.values.get(`spacing${side}`))
  );
  const all = readNumber(s.values.get('spacing'));
  if (all === undefined && sides.every(v => v === undefined)) return undefined;
  const inset = (v: number): number => Math.max(0, Math.min(LIMITS.inset, v));
  const base = all ?? 2;
  if (sides.every(v => v === undefined)) return inset(base);
  const [t, r, b, l] = sides.map(v => inset(base + (v ?? 0))) as [
    number,
    number,
    number,
    number,
  ];
  return { t, r, b, l };
}

/** The text fields node, frame and line styles share. */
interface TextStyle {
  textColor?: Color;
  fontSize?: number;
  fontWeight?: FontWeight;
  font?: string;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
}

/** The text style shared by nodes, frames and lines: colour, size, bold
 *  and font. */
function textStyle(
  r: PageReader,
  c: Cell,
  out: TextStyle,
  dropped: string[]
): void {
  const s = c.style;
  const fc = color(r, c, 'fontColor');
  if (fc && fc !== 'none' && fc !== 'invalid')
    out.textColor = withOpacity(fc, opacityOf(s, 'textOpacity'));
  const size = readNumber(s.values.get('fontSize'));
  if (size !== undefined && size > 0)
    out.fontSize = Math.min(LIMITS.fontSize, size);
  const bits = readNumber(s.values.get('fontStyle')) ?? 0;
  if (bits & 1) out.fontWeight = 700;
  if (bits & 2) out.italic = true;
  if (bits & 4) out.underline = true;
  if (bits & 8) out.strikethrough = true;
  const family = s.values.get('fontFamily');
  if (family && family.toLowerCase() !== 'helvetica') {
    if (/^[\p{L}\p{N}"'][\p{L}\p{M}\p{N} ,'"._&+#@-]{0,127}$/u.test(family)) {
      out.font = family;
      askedFor(r, c, family);
    } else dropped.push(`the font ${family.slice(0, 30)}`);
  }
}

/** A font source as draw.io writes it, percent-encoded or not, when it is
 *  an http or https address a link may be. */
function fontSource(value: string | undefined): string | undefined {
  if (!value) return undefined;
  let text = value.trim();
  if (/^https?%3A/i.test(text))
    try {
      text = decodeURIComponent(text);
    } catch {
      return undefined;
    }
  return /^https?:\/\//i.test(text) && isUsableLink(text) ? text : undefined;
}

/** Notes a font a cell names, once for each family, with the first
 *  source the file gives for it. */
function askedFor(r: PageReader, c: Cell, family: string): void {
  const given = c.style.values.get('fontSource');
  const source = fontSource(given);
  if (given && source === undefined)
    r.w.add(
      'unsafe-link',
      `${named(c)}: the source of the font ${family.slice(0, 30)} is not an http or https address, so it was left out.`,
      c.raw,
      'info'
    );
  const known = r.fonts.find(f => f.family === family);
  if (!known) {
    r.fonts.push({
      family,
      ...(source === undefined ? {} : { source }),
      count: 1,
    });
    return;
  }
  known.count++;
  if (known.source === undefined && source !== undefined) known.source = source;
}

/** The side draw.io's `gradientDirection` names, as the document's. */
const GRADIENT_SIDES: Readonly<Record<string, GradientDirection>> = {
  south: 'bottom',
  east: 'right',
  north: 'top',
  west: 'left',
};

/** A fill that fades into `gradientColor`, at the fill's opacity, to the
 *  side `gradientDirection` names; a radial one is drawn from top to
 *  bottom and named in `style-dropped`. None where nothing is filled. */
function fadeOf(
  r: PageReader,
  c: Cell,
  style: NodeStyle | GroupStyle,
  dropped: string[]
): void {
  const to = color(r, c, 'gradientColor');
  if (!to || to === 'none' || to === 'invalid' || style.fill === '#ffffff00')
    return;
  style.gradient = withOpacity(to, opacityOf(c.style, 'fillOpacity'));
  const way = c.style.values.get('gradientDirection') ?? 'south';
  const side = GRADIENT_SIDES[way];
  if (!side) dropped.push(`gradientDirection=${way.slice(0, 30)}`);
  else if (side !== 'bottom') style.gradientDirection = side;
}

/** The style of a node's box: fill, outline, text. */
function boxStyle(
  r: PageReader,
  c: Cell,
  dropped: string[],
  text: boolean
): NodeStyle {
  const s = c.style;
  const style: NodeStyle = {};
  if (text) {
    style.strokeWidth = 0;
    style.fill = '#ffffff00';
  }
  const fill = color(r, c, 'fillColor');
  const stroke = color(r, c, 'strokeColor');
  const fillOpacity = opacityOf(s, 'fillOpacity');
  const strokeOpacity = opacityOf(s, 'strokeOpacity');
  if (fill === 'none') style.fill = '#ffffff00';
  else if (fill && fill !== 'invalid')
    style.fill = withOpacity(fill, fillOpacity);
  else if (fillOpacity < 100 && !text) dropped.push('the fill opacity');
  fadeOf(r, c, style, dropped);
  if (stroke === 'none') style.strokeWidth = 0;
  else if (stroke && stroke !== 'invalid')
    style.color = withOpacity(stroke, strokeOpacity);
  else if (strokeOpacity < 100 && !text) dropped.push('the outline opacity');
  const width = readNumber(s.values.get('strokeWidth'));
  if (width !== undefined && style.strokeWidth !== 0)
    style.strokeWidth = Math.max(0, Math.min(LIMITS.strokeWidth, width));
  textStyle(r, c, style, dropped);
  const align = s.values.get('align');
  if (align === 'left' || align === 'right') style.align = align;
  const valign = s.values.get('verticalAlign');
  if (valign === 'top' || valign === 'bottom') style.valign = valign;
  const padding = paddingOf(s);
  if (padding !== undefined) style.padding = padding;
  looks(s, style, true);
  return style;
}

/** The corner radius of a rounded rectangle, when the style gives one. */
function radiusOf(s: Style, w: number, h: number): number | undefined {
  const arc = readNumber(s.values.get('arcSize'));
  if (arc === undefined) return undefined;
  const r = isOn(s, 'absoluteArcSize')
    ? Math.min(w / 2, h / 2, arc / 2)
    : (Math.min(w, h) * arc) / 100;
  return Math.max(0, Math.min(LIMITS.inset, Math.round(r * 100) / 100));
}

function setBox(
  r: PageReader,
  c: Cell,
  into: { x?: number; y?: number; w?: number; h?: number },
  positionOnly = false
): Box {
  const b = r.boxOf(c);
  into.x = r.coord(b.x);
  into.y = r.coord(b.y);
  if (!positionOnly && b.w > 0 && b.h > 0) {
    into.w = clampSize(b.w);
    into.h = clampSize(b.h);
    if (into.w !== b.w || into.h !== b.h) r.clamped = true;
  }
  return b;
}

/** How draw.io writes a link to another page of its file, before the
 *  page's id. */
const DRAWIO_PAGE_LINK = 'data:page/id,';

/** A link as the document holds it, by the rules for a cell's link: a
 *  link to another page is `#page=<id>` in a file read whole, and any
 *  other link must be one a document keeps. A link that cannot be kept is
 *  left out with a warning; `where` says whose link it was. */
function mapLink(
  r: PageReader,
  c: Cell,
  link: string,
  where: string
): string | undefined {
  if (link.startsWith(DRAWIO_PAGE_LINK)) {
    const page = r.pages?.get(link.slice(DRAWIO_PAGE_LINK.length));
    if (page !== undefined) return pageLink(page);
    r.w.add(
      'unsafe-link',
      r.pages
        ? `${named(c)}: ${where} names a page the file does not have, so it was left out.`
        : `${named(c)}: ${where} goes to another page of the file, which reading one page cannot keep, so it was left out. Read the file whole with fromDrawioFile to keep it.`,
      c.raw
    );
    return undefined;
  }
  if (link.length <= LIMITS.linkLength && isUsableLink(link)) return link;
  r.w.add(
    'unsafe-link',
    `${named(c)}: ${where} ${link.slice(0, 40)} is not http, https, mailto or relative, so it was left out.`,
    c.raw
  );
  return undefined;
}

function readLink(r: PageReader, c: Cell): string | undefined {
  const link = c.wrapper?.attrs.get('link');
  if (link === undefined || link === '') return undefined;
  return mapLink(r, c, link, 'the link');
}

/** The cell's label runs with their links mapped as a cell's link is, once
 *  per cell; a link that cannot be kept is taken off its words. Returns the
 *  links kept, each once, in the order the label has them. */
function labelLinks(r: PageReader, c: Cell): string[] {
  if (!c.runs) return [];
  const found: string[] = [];
  if (!r.linksRead.has(c)) {
    r.linksRead.add(c);
    const mapped = new Map<string, string | undefined>();
    const runs = c.runs.map(run => {
      if (run.link === undefined) return run;
      if (!mapped.has(run.link))
        mapped.set(run.link, mapLink(r, c, run.link, 'a link in its label'));
      const link = mapped.get(run.link);
      const out = { ...run };
      if (link === undefined) delete out.link;
      else out.link = link;
      return out;
    });
    c.runs = tidyRuns(runs);
  }
  for (const run of c.runs ?? [])
    if (run.link !== undefined && !found.includes(run.link))
      found.push(run.link);
  return found;
}

/** Runs in their one form, or none when no run looks other than the
 *  label. */
function tidyRuns(runs: TextRun[]): TextRun[] | undefined {
  const out = normalRuns(runs);
  return out.some(hasRunStyle) ? out : undefined;
}

/** A node's link: its own, else the one link its label holds. A label's
 *  link that becomes the node's is taken off its words, since the node's
 *  link covers them. Where there are more links than one, the first is the
 *  node's and the rest stay only on the words they were written on. */
function nodeLink(r: PageReader, c: Cell, node: DiagramNode): void {
  const own = readLink(r, c);
  const links = labelLinks(r, c);
  const all =
    own === undefined ? links : [own, ...links.filter(l => l !== own)];
  const first = all[0];
  if (first === undefined) return;
  node.link = first;
  if (c.runs?.some(run => run.link === first))
    c.runs = tidyRuns(
      c.runs.map(run => {
        if (run.link !== first) return run;
        const out = { ...run };
        delete out.link;
        return out;
      })
    );
  if (all.length > 1)
    r.w.add(
      'extra-links',
      `${named(c)}: it has ${all.length} links${own === undefined ? ' in its label' : ', its own and in its label'}. The first is the node's link, and the others open only from the words they are on.`,
      c.raw,
      'info',
      { count: all.length }
    );
}

/** What a wrapper carries that the document cannot. */
function wrapperFeatures(r: PageReader, c: Cell): void {
  const wrapper = c.wrapper;
  if (!wrapper) return;
  if (wrapper.attrs.get('tooltip'))
    r.w.add(
      'unsupported-feature',
      `${named(c)}: its tooltip is not carried.`,
      c.raw,
      'info'
    );
  if (wrapper.attrs.get('placeholders') === '1')
    r.w.add(
      'unsupported-feature',
      `${named(c)}: placeholders in its label are shown as written.`,
      c.raw
    );
}

/** draw.io's `rotation`, degrees clockwise about the middle of the box
 *  before turning, as the document's own `angle`: the same measure. */
function readAngle(c: Cell, node: DiagramNode): void {
  const angle = normalAngle(readNumber(c.style.values.get('rotation')) ?? 0);
  if (angle !== 0) node.angle = angle;
}

/** draw.io's `flipH` and `flipV` as the node's `flipX` and `flipY`: draw.io
 *  mirrors a shape before it turns it, as the document does. */
function readFlips(c: Cell, node: DiagramNode): void {
  if (isOn(c.style, 'flipH')) node.flipX = true;
  if (isOn(c.style, 'flipV')) node.flipY = true;
}

/** The runs of a cell's label on its element, fitted to the label the
 *  element was given (cut, or joined with others, it may differ), with
 *  their links mapped. */
function withRuns(
  r: PageReader,
  el: { label?: string; labelRuns?: TextRun[] },
  c: Cell
): void {
  labelLinks(r, c);
  if (!c.runs || el.label === undefined) return;
  const runs = refitRuns(c.runs, el.label);
  if (runs) el.labelRuns = runs;
}

function readNode(r: PageReader, c: Cell): DiagramNode {
  const node: DiagramNode = { id: c.id };
  const dropped = droppedStyle(c, 'node');
  const label = limitText(r, c, c.label);
  if (label) node.label = label;
  const b = setBox(r, c, node);
  readAngle(c, node);
  readFlips(c, node);
  if (c.role === 'box') {
    if (isOn(c.style, 'rounded')) node.shape = 'round';
    const rows = rowsOf(r, c);
    if (rows.some(list => list.length > 0)) node.compartments = rows;
    const style = boxStyle(r, c, dropped, false);
    // A box's title and rows are placed by the box itself.
    delete style.align;
    delete style.valign;
    delete style.padding;
    const fill = color(r, c, 'swimlaneFillColor');
    if (fill && fill !== 'none' && fill !== 'invalid') style.fill = fill;
    if (Object.keys(style).length > 0) node.style = style;
    reportDropped(r, c, dropped);
    wrapperFeatures(r, c);
    nodeLink(r, c, node);
    return node;
  }
  const { name, row } = shapeOf(c.style);
  const to = row?.to ?? 'rect';
  if (!row)
    r.w.add(
      'unknown-shape',
      `${named(c)}: draw.io's shape ${name} is not one Drawsmith has; it is drawn as a rectangle.`,
      c.raw,
      'warning',
      { given: name }
    );
  else if (to === 'image')
    r.w.add(
      'image-not-carried',
      `${named(c)}: its picture is not carried; it is drawn as a plain rectangle.`,
      c.raw
    );
  else if (row.fit === 'approximate')
    r.w.add(
      'approximate-shape',
      `${named(c)}: draw.io's ${name} is drawn as the nearest built-in, ${to}${to === 'icon' ? ' with the actor icon (drawn by the icon set in use, else only the label)' : ''}.`,
      c.raw,
      'warning',
      { given: name, drawnAs: to }
    );
  const text = to === 'text';
  if (to === 'icon') {
    // The icon draws its label under the figure, as draw.io places it.
    const at = dropped.indexOf('the label placed outside the shape');
    if (at >= 0) dropped.splice(at, 1);
  }
  const style = boxStyle(r, c, dropped, text);
  if (to === 'icon') delete style.valign;
  if (to !== 'text' && to !== 'image' && to !== 'frame' && to !== 'rect')
    node.shape = to;
  if (to === 'icon') {
    node.icon = 'actor';
    // draw.io's figure has its label under it, outside its box; the icon
    // node's box holds both, so it takes the label's row below and room
    // for the label's width, about the figure's middle.
    if (node.w !== undefined && node.h !== undefined && node.x !== undefined) {
      const w = Math.max(node.w, ACTOR_WIDTH);
      node.x = r.coord(node.x - (w - node.w) / 2);
      node.w = w;
      node.h = clampSize(node.h + ACTOR_LABEL_ROW);
    }
  }
  if (to === 'round' && b.w > 0 && b.h > 0) {
    const relative = !isOn(c.style, 'absoluteArcSize');
    const arc = readNumber(c.style.values.get('arcSize'));
    if (relative && arc !== undefined && arc >= 50) node.shape = 'stadium';
    else {
      const radius = radiusOf(c.style, b.w, b.h);
      if (radius !== undefined) style.radius = radius;
    }
  }
  if (Object.keys(style).length > 0) node.style = style;
  reportDropped(r, c, dropped);
  wrapperFeatures(r, c);
  nodeLink(r, c, node);
  return node;
}

/** A class or entity box's rows, in compartments: a stack's children,
 *  a line among them starting the next compartment; or a table's rows,
 *  each its cells' text. */
function rowsOf(r: PageReader, c: Cell): string[][] {
  const kids = (r.children.get(c.raw) ?? []).filter(k => k.vertex);
  const oneLine = (t: string) => t.replace(/\s*\n\s*/g, ' ').trim();
  if (isTable(c)) {
    const rows = kids.map(row => {
      const cells = (r.children.get(row.raw) ?? []).filter(k => k.vertex);
      return cells.length > 0
        ? cells.map(k => oneLine(k.label))
        : [oneLine(row.label)];
    });
    const table = rows.some(row => row.length > 1);
    return [
      rows
        .filter(row => row.some(Boolean))
        .map(row =>
          (table ? joinCells(row) : (row[0] as string)).slice(0, TEXT_LIMIT)
        ),
    ];
  }
  // A stack row keeps the tabs at its ends: a row written with an empty
  // first cell starts with one, and a row with only a key ends with one.
  const stackLine = (t: string) =>
    t.replace(/[ \r]*\n[ \r]*/g, ' ').replace(/^[ \r\n]+|[ \r\n]+$/g, '');
  const out: string[][] = [[]];
  for (const k of kids) {
    const { row } = shapeOf(k.style);
    if (row?.drawio === 'line' && !oneLine(k.label)) out.push([]);
    else
      (out[out.length - 1] as string[]).push(
        stackLine(k.label).slice(0, TEXT_LIMIT)
      );
  }
  return out;
}

/** A table row's cells as one row: joined by a tab, empty cells at the end
 *  left off, and at least one tab, as `writeRows` writes a row. */
export function joinCells(cells: readonly string[]): string {
  const row = cells.map(c => c.replace(/\r\n|[\t\r\n]/g, ' ').trim());
  while (row.length > 0 && row[row.length - 1] === '') row.pop();
  return row.length > 1 ? row.join('\t') : `${row[0] ?? ''}\t`;
}

function readGroup(r: PageReader, c: Cell): DiagramGroup {
  const group: DiagramGroup = { id: c.id };
  const dropped = droppedStyle(c, 'group');
  const label = limitText(r, c, c.label);
  if (label) group.label = label;
  setBox(r, c, group);
  if (group.w === undefined) {
    delete group.x;
    delete group.y;
  }
  const { name, row } = shapeOf(c.style);
  if (c.style.names.includes('group')) {
    group.frame = false;
    return group;
  }
  if (attr(c, 'collapsed') === '1') group.collapsed = true;
  const to = row?.to ?? 'rect';
  if (!['rect', 'round', 'frame', 'text'].includes(to) || !row)
    r.w.add(
      'approximate-container',
      `${named(c)}: it holds other shapes, so its ${name} is drawn as a frame.`,
      c.raw,
      'warning',
      { given: name }
    );
  if (to === 'frame' && c.style.values.get('horizontal') === '0')
    dropped.push('the title running down the side');
  const style: GroupStyle = {};
  const fill = color(r, c, 'fillColor');
  const stroke = color(r, c, 'strokeColor');
  const body = color(r, c, 'swimlaneFillColor');
  const hex = (v: ReadColor): v is HexColor =>
    v !== undefined && v !== 'none' && v !== 'invalid';
  if (to === 'frame') {
    // A swimlane's fill is its title band's; its body is swimlaneFillColor.
    if (hex(stroke)) style.color = stroke;
    else if (hex(fill)) style.color = fill;
    if (hex(stroke) && hex(fill) && fill !== '#ffffff')
      dropped.push('the title band fill');
    if (hex(body)) style.fill = body;
    // draw.io fades the title band, which the document does not fill.
    const fade = readColor(c.style.values.get('gradientColor'));
    if (fade && fade !== 'none') dropped.push('the gradient');
  } else {
    if (hex(stroke)) style.color = stroke;
    if (hex(fill)) style.fill = fill;
    else if (fill === 'none') style.fill = '#ffffff00';
    fadeOf(r, c, style, dropped);
  }
  if (stroke === 'none') style.strokeWidth = 0;
  else {
    const width = readNumber(c.style.values.get('strokeWidth'));
    if (width !== undefined)
      style.strokeWidth = Math.max(0, Math.min(LIMITS.strokeWidth, width));
  }
  const text: TextStyle = {};
  textStyle(r, c, text, dropped);
  Object.assign(style, text);
  looks(c.style, style, true);
  if (Object.keys(style).length > 0) group.style = style;
  reportDropped(r, c, dropped);
  wrapperFeatures(r, c);
  if (c.wrapper?.attrs.get('link'))
    r.w.add(
      'unsupported-feature',
      `${named(c)}: a frame has no link, so its link was left out.`,
      c.raw
    );
  return group;
}

/** The head at one end of a line. */
function headOf(
  r: PageReader,
  c: Cell,
  end: 'start' | 'end'
): ArrowHead | undefined {
  const value =
    c.style.values.get(`${end}Arrow`) ?? (end === 'end' ? 'classic' : 'none');
  const filled = c.style.values.get(`${end}Fill`) !== '0';
  const row = headRow(value);
  if (!row) {
    r.w.add(
      'approximate-head',
      `${named(c)}: the arrowhead ${value.slice(0, 30)} is not one Drawsmith has; the default is drawn.`,
      c.raw,
      'warning',
      { given: value.slice(0, 30) }
    );
    return undefined;
  }
  if (row.fit === 'approximate')
    r.w.add(
      'approximate-head',
      `${named(c)}: the arrowhead ${row.drawio} is drawn as the nearest built-in, ${filled ? row.filled : row.hollow}.`,
      c.raw,
      'warning',
      { given: row.drawio, drawnAs: filled ? row.filled : row.hollow }
    );
  return filled ? row.filled : row.hollow;
}

/** A fixed connection point (`exitX`, `exitY`) as a side and a place
 *  along it, when it lies on a side. */
function fixedPoint(
  r: PageReader,
  c: Cell,
  prefix: 'exit' | 'entry',
  onNode: boolean
): { side: Side; at: number } | undefined {
  const x = readNumber(c.style.values.get(`${prefix}X`));
  const y = readNumber(c.style.values.get(`${prefix}Y`));
  if (x === undefined || y === undefined) return undefined;
  const which = prefix === 'exit' ? 'start' : 'end';
  if (!onNode) {
    r.w.add(
      'connection-point-dropped',
      `${named(c)}: its ${which} is fixed to a point on a frame, which Drawsmith does not hold; the router chooses where it attaches.`,
      c.raw
    );
    return undefined;
  }
  const dx = readNumber(c.style.values.get(`${prefix}Dx`)) ?? 0;
  const dy = readNumber(c.style.values.get(`${prefix}Dy`)) ?? 0;
  const e = 1e-6;
  let found: { side: Side; at: number } | undefined;
  if (Math.abs(x) < e) found = { side: 'left', at: fraction(y) };
  else if (Math.abs(x - 1) < e) found = { side: 'right', at: fraction(y) };
  else if (Math.abs(y) < e) found = { side: 'top', at: fraction(x) };
  else if (Math.abs(y - 1) < e) found = { side: 'bottom', at: fraction(x) };
  if (!found || y < -e || y > 1 + e || x < -e || x > 1 + e) {
    r.w.add(
      'connection-point-dropped',
      `${named(c)}: its ${which} is fixed at ${x}, ${y} of its shape, which is not on a side; the router chooses where it attaches.`,
      c.raw
    );
    return undefined;
  }
  if (dx !== 0 || dy !== 0)
    r.w.add(
      'style-dropped',
      `${named(c)}: the offset of its ${which}'s connection point is not carried.`,
      c.raw,
      'warning',
      { given: `${prefix}Dx, ${prefix}Dy` }
    );
  return found;
}

/** A line's labels by where they sit along it: its own value and the
 *  label cells inside it, before a third of the way, past two thirds, or
 *  between. A slot holding one label keeps that label's runs, and labels
 *  joined into one keep only the line's own. */
function edgeLabels(
  r: PageReader,
  c: Cell,
  children: Cell[]
): {
  from?: string;
  middle?: string;
  to?: string;
  runs: { from?: TextRun[]; middle?: TextRun[]; to?: TextRun[] };
} {
  const slots: {
    from: Cell[];
    middle: Cell[];
    to: Cell[];
  } = {
    from: [],
    middle: [],
    to: [],
  };
  const place = (cell: Cell): void => {
    if (!cell.label.trim()) return;
    const x = readNumber(cell.geometry?.attrs.get('x')) ?? 0;
    const relative = cell.geometry?.attrs.get('relative') === '1' || cell === c;
    const at = relative ? x : 0;
    (at <= -1 / 3 ? slots.from : at >= 1 / 3 ? slots.to : slots.middle).push(
      cell
    );
  };
  place(c);
  for (const k of children) place(k);
  const out: {
    from?: string;
    middle?: string;
    to?: string;
    runs: { from?: TextRun[]; middle?: TextRun[]; to?: TextRun[] };
  } = { runs: {} };
  for (const key of ['from', 'middle', 'to'] as const) {
    const list = slots[key];
    if (list.length === 0) continue;
    if (list.length > 1)
      r.w.add(
        'labels-joined',
        `${named(c)}: ${list.length} labels sit at its ${key === 'middle' ? 'middle' : key === 'from' ? 'start' : 'end'}; they are joined into one.`,
        c.raw,
        'warning',
        { count: list.length }
      );
    const text = limitText(r, c, list.map(k => k.label).join('\n'));
    out[key] = text;
    // One label keeps its runs. Labels joined keep the line's own, fitted
    // to the joined text, and the others' looks are left out.
    const kept = list.length === 1 ? list[0] : list.find(k => k === c);
    if (kept) labelLinks(r, kept);
    if (kept?.runs) {
      const runs = refitRuns(kept.runs, text);
      if (runs) out.runs[key] = runs;
    }
    if (list.some(k => k !== kept && k.runs)) r.formatting = true;
  }
  return out;
}

/** The ground a line's labels sit on (`labelBackgroundColor`): the line's
 *  own, else the first its label cells give. `none` and draw.io's
 *  `default` leave the theme's backing. The document holds one ground for
 *  all of a line's labels, so a label cell that asks for another is
 *  named in a `style-dropped` warning. */
function labelGround(
  r: PageReader,
  c: Cell,
  labelCells: Cell[]
): HexColor | undefined {
  const read = (cell: Cell): HexColor | undefined => {
    const v = color(r, cell, 'labelBackgroundColor');
    return v && v !== 'none' && v !== 'invalid' ? v : undefined;
  };
  const own = read(c);
  const given = labelCells.map(read).filter(v => v !== undefined);
  const ground = own ?? given[0];
  if (ground && given.some(v => v !== ground))
    reportDropped(r, c, ['the background of one of its labels']);
  return ground;
}

function readEdge(
  r: PageReader,
  c: Cell,
  ends: Map<string, { id: string; moved: boolean; node: boolean }>,
  borders: BorderIndex,
  labelCells: Cell[]
): DiagramEdge | undefined {
  const g = c.geometry;
  const endAt = (
    which: 'source' | 'target'
  ): { id: string; node: boolean; side?: Side; at?: number } | undefined => {
    const raw = attr(c, which);
    const found = raw === undefined ? undefined : ends.get(raw);
    if (found) {
      if (found.moved)
        r.w.add(
          'end-moved',
          `${named(c)}: its ${which === 'source' ? 'start' : 'end'} is on a row of a box; it is attached to the box.`,
          c.raw
        );
      return found;
    }
    // A loose end is kept only where it lies on a node's border.
    const point = g?.children.find(
      p => p.name === 'mxPoint' && p.attrs.get('as') === `${which}Point`
    );
    if (!point) return undefined;
    const anchored = borders.at(r.point(c, point));
    return anchored ? { ...anchored, node: true } : undefined;
  };
  const from = endAt('source');
  const to = endAt('target');
  if (!from || !to) {
    r.w.add(
      'free-end',
      `${named(c)}: ${!from && !to ? 'neither end is' : `its ${!from ? 'start' : 'end'} is not`} attached to a shape, which a Drawsmith line needs, so it was left out.`,
      c.raw
    );
    return undefined;
  }
  const edge: DiagramEdge = { id: c.id, from: from.id, to: to.id };
  const labels = edgeLabels(r, c, labelCells);
  if (labels.middle !== undefined) edge.label = labels.middle;
  if (labels.from !== undefined) edge.fromLabel = labels.from;
  if (labels.to !== undefined) edge.toLabel = labels.to;
  if (labels.runs.middle) edge.labelRuns = labels.runs.middle;
  if (labels.runs.from) edge.fromLabelRuns = labels.runs.from;
  if (labels.runs.to) edge.toLabelRuns = labels.runs.to;

  const exit =
    fixedPoint(r, c, 'exit', from.node) ??
    (from.side ? { side: from.side, at: fraction(from.at ?? 0.5) } : undefined);
  if (exit) {
    edge.fromPort = exit.side;
    edge.fromAt = exit.at;
  }
  const entry =
    fixedPoint(r, c, 'entry', to.node) ??
    (to.side ? { side: to.side, at: fraction(to.at ?? 0.5) } : undefined);
  if (entry) {
    edge.toPort = entry.side;
    edge.toAt = entry.at;
  }

  const s = c.style;
  const edgeStyle = s.values.get('edgeStyle');
  if (isOn(s, 'curved')) edge.routing = 'curved';
  else if (edgeStyle === undefined || edgeStyle === '')
    edge.routing = 'straight';
  else {
    const row = routingRow(edgeStyle);
    edge.routing = row?.routing ?? 'orthogonal';
    if (!row || row.fit === 'approximate')
      r.w.add(
        'approximate-routing',
        `${named(c)}: draw.io's ${edgeStyle.slice(0, 40)} is drawn as the nearest routing, ${edge.routing}.`,
        c.raw,
        'warning',
        { given: edgeStyle.slice(0, 40), drawnAs: edge.routing }
      );
  }
  const toHead = headOf(r, c, 'end');
  if (toHead !== undefined && toHead !== 'solid') edge.toHead = toHead;
  const fromHead = headOf(r, c, 'start');
  if (fromHead !== undefined && fromHead !== 'none') edge.fromHead = fromHead;
  if (isOn(s, 'dashed')) {
    edge.dash = true;
    if (dotted(s)) edge.dashStyle = 'dotted';
  }

  const points = g?.children.find(
    p => p.name === 'Array' && p.attrs.get('as') === 'points'
  );
  if (points) {
    const list = points.children
      .filter(p => p.name === 'mxPoint')
      .map(p => r.point(c, p));
    if (list.length > 0) edge.waypoints = list;
  }

  const dropped = droppedStyle(c, 'edge');
  const style: EdgeStyle = {};
  const stroke = color(r, c, 'strokeColor');
  if (stroke === 'none') dropped.push('the hidden line');
  else if (stroke && stroke !== 'invalid')
    style.color = withOpacity(stroke, opacityOf(s, 'strokeOpacity'));
  const width = readNumber(s.values.get('strokeWidth'));
  if (width !== undefined && width > 0)
    style.strokeWidth = Math.min(LIMITS.strokeWidth, width);
  textStyle(r, c, style, dropped);
  const ground = labelGround(r, c, labelCells);
  if (ground) style.labelFill = ground;
  const jump = s.values.get('jumpStyle');
  if (jump) {
    const row = DRAWIO_JUMPS.find(j => j.drawio === jump);
    if (row?.jumps !== 'none') style.jumps = row?.jumps ?? 'arc';
    if (row?.fit !== 'exact') dropped.push('jumpStyle');
    const size = readNumber(s.values.get('jumpSize'));
    if (style.jumps && size !== undefined && size !== DRAWIO_JUMP_SIZE)
      dropped.push('jumpSize');
  }
  looks(s, style, false);
  if (Object.keys(style).length > 0) edge.style = style;
  reportDropped(r, c, dropped);
  if (c.wrapper?.attrs.get('link'))
    r.w.add(
      'unsupported-feature',
      `${named(c)}: a line has no link, so its link was left out.`,
      c.raw
    );
  if (c.wrapper?.attrs.get('tooltip'))
    r.w.add(
      'unsupported-feature',
      `${named(c)}: its tooltip is not carried.`,
      c.raw,
      'info'
    );
  return edge;
}
