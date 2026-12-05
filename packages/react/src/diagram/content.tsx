// A host's own content inside nodes and on edge labels: HTML of its own
// React components, drawn in a layer over the `<svg>` that the view moves
// with one CSS transform, as the drawing's group is moved, so it pans and
// zooms with the drawing in the same frame without rendering. Each piece is
// placed on its element's box from the geometry, and kept until its node,
// its box or its state changes, so a renderer is called only then.
//
// The scene underneath keeps the element's shape (its outline and fill) and
// leaves out only the label the content takes the place of, so selection,
// hits, edges and themes work as for any node. The string renderer, the
// server's markup and exports never see any of this: they draw the plain
// shape and label.

import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Geometry,
  Id,
} from '@drawsmith/core';
import {
  type Kind,
  type ShapeDefinition,
  type ShapeRegistry,
  shapeRegistry,
  shapesWithKinds,
} from '@drawsmith/core';
import type { Scene, SceneElement, SceneItem } from '@drawsmith/core/svg';
import { innerBox, normalAngle, ownElements } from '@drawsmith/core/svg';
import type { MarkStore } from '@drawsmith/dom';
import {
  memo,
  type ReactElement,
  type ReactNode,
  type Ref,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';

/** What is drawn under a host's content: `shape` (the default), the
 *  element's own shape without its label (for an edge label, its backing
 *  without the text); `nothing`, no drawing at all, the element's box still
 *  used for edges, hits and selection; `all`, the shape and the label, with
 *  the content laid over them. */
export type ContentUnder = 'shape' | 'nothing' | 'all';

/** Content with a choice of what is drawn under it; a renderer may return
 *  this or the content alone. */
export interface HostContent {
  /** What to draw: any React content, laid out in the element's box. */
  content: ReactNode;
  /** Default `shape`. */
  under?: ContentUnder;
}

/** A box within an element's box, in canvas units, from its top left. */
export interface ContentInner {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What a renderer is told about the element it draws. */
export interface ContentState {
  /** The element's box (a node's, or an edge label's), in canvas units: the
   *  content is laid out in a box of this size. */
  width: number;
  /** The box's height, in canvas units, as `width` is its width. */
  height: number;
  /** The area inside the node's shape that its label would use, as a box
   *  within the element's box, from its top left, in canvas units: smaller
   *  than the box in a diamond, an ellipse, a cylinder, a hexagon or a
   *  parallelogram, the label box of a host's shape, and the whole box for
   *  a rectangle and for anything but a node. Content laid out to it stays
   *  inside the outline at every zoom, as content laid out to the box
   *  fills the box. */
  inner: ContentInner;
  /** How far the node is turned, in degrees clockwise from 0 up to but
   *  not 360; 0 for anything but a node. The content is laid out in the
   *  node's own frame (`width`, `height` and `inner` are the box before
   *  turning) and turned with the node about the middle of its box, so
   *  content that should stay upright turns itself back by this. */
  angle: number;
  /** Selected in an editor; always false in a viewer. */
  selected: boolean;
  /** Under the pointer in an editor (and not selected); always false in a
   *  viewer. */
  hovered: boolean;
  /** The diagram's own colours when it has them, else undefined: the
   *  page's, which its CSS knows. The `--drawsmith-*` variables reach the content
   *  either way. */
  colorMode: 'light' | 'dark' | undefined;
  /** The element's mark (see `Marks`), when the view was given one for
   *  it: a status chip can follow it with no listener of its own. When
   *  only the mark changes, only this element's content is drawn again. */
  mark: string | undefined;
}

/**
 * Draws a node with the host's own content, or returns undefined (or null,
 * or false) to leave it drawn as usual. Called while the view renders, not
 * as a component: it returns elements and calls no hooks itself (the
 * components it returns may). Called again only when the node (anything
 * but its position), its size or its state changes.
 */
export type RenderNode = (
  node: DiagramNode,
  state: ContentState
) => ReactNode | HostContent;

/** Draws an edge's middle label with the host's own content, on the box
 *  layout gave the label; as `RenderNode`. Asked only for edges with a
 *  label. */
export type RenderEdgeLabel = (
  edge: DiagramEdge,
  state: ContentState
) => ReactNode | HostContent;

/** Draws one of an edge's end labels (`fromLabel` at the `from` end,
 *  `toLabel` at the `to` end) with the host's own content, on the box
 *  layout gave it; as `RenderNode`. Asked only for ends with a label. A
 *  sibling of `RenderEdgeLabel`, so a renderer written for middle labels
 *  is never handed an end. */
export type RenderEndLabel = (
  edge: DiagramEdge,
  end: 'from' | 'to',
  state: ContentState
) => ReactNode | HostContent;

/** Draws a frame's title with the host's own content, on the box of the
 *  title's backing, from its start; as `RenderNode`. Asked only for drawn
 *  frames with a title. */
export type RenderFrameTitle = (
  group: DiagramGroup,
  state: ContentState
) => ReactNode | HostContent;

/** Which piece of an element content takes the place of. */
export type ContentPart =
  | 'node'
  | 'edge-label'
  | 'edge-from'
  | 'edge-to'
  | 'frame-title';

/** One piece of content, placed. */
export interface PlacedContent {
  /** `<part>:<id>`. */
  key: string;
  id: Id;
  part: ContentPart;
  /** The box, in canvas units. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** How far a node's box is turned, in degrees clockwise about its
   *  middle; absent when it is not. */
  angle?: number;
  content: ReactNode;
  under: ContentUnder;
  /** The mark the content was drawn with. */
  mark?: string | undefined;
  /** The content drawn again for another mark. */
  redraw?: (mark: string | undefined) => ReactNode;
}

/** What `resolveContent` reads. */
export interface ContentInput {
  renderNode?: RenderNode | undefined;
  renderEdgeLabel?: RenderEdgeLabel | undefined;
  renderEndLabel?: RenderEndLabel | undefined;
  renderFrameTitle?: RenderFrameTitle | undefined;
  /** Absent: nothing is drawn (before the view is live, on a server). */
  doc?: DiagramDoc | undefined;
  geometry?: Geometry | null | undefined;
  /** The scene drawn from them: content goes in its paint order, so what
   *  is drawn on top keeps its content on top. */
  scene?: Scene | null | undefined;
  /** Ids of the elements in sight; absent: all of them. */
  only?: ReadonlySet<Id> | undefined;
  selection?: readonly Id[];
  hover?: Id | null;
  colorMode?: 'light' | 'dark' | undefined;
  /** The view's marks, told to each renderer as `state.mark`. */
  marks?: MarkStore | null | undefined;
  /** The host's shapes the view draws with, whose label boxes give a
   *  node's `inner`. */
  shapes?: readonly ShapeDefinition[] | undefined;
  /** The host's kinds the view draws with, whose own shapes join the
   *  host's. */
  kinds?: readonly Kind[] | undefined;
  /** The document's backdrops (`backdropIds`): content lies above the
   *  whole drawing and cannot go beneath the lines, so `renderNode` is not
   *  asked for them and they keep their shape and label. */
  backdrops?: ReadonlySet<Id> | undefined;
}

const NO_IDS: ReadonlySet<Id> = new Set();

/** What `resolveContent` gives. */
export interface ContentOutput {
  /** Every piece to draw, in the scene's paint order. */
  placed: readonly PlacedContent[];
  /** The scene item to draw in place of one, without the label content
   *  replaces; absent while nothing is replaced. The same function while
   *  what is replaced stays the same. */
  swap: ((item: SceneItem) => SceneItem) | undefined;
  /** Whether an element's label is drawn, so it can be edited where it is.
   *  `now` is the document and geometry in force, for an element this
   *  layer has not been given yet (one just added, before the next
   *  render). The same function for the component's life. */
  labelShown: (
    id: Id,
    now?: { doc: DiagramDoc; geometry: Geometry | null | undefined }
  ) => boolean;
}

interface Kept {
  data: object;
  w: number;
  h: number;
  inner: ContentInner;
  angle: number;
  selected: boolean;
  hovered: boolean;
  colorMode: string | undefined;
  mark: string | undefined;
  out: { content: ReactNode; under: ContentUnder } | null;
  redraw: (mark: string | undefined) => ReactNode;
}

interface Memory {
  input: ContentInput;
  kept: Map<string, Kept>;
  placed: Map<string, PlacedContent>;
  modes: string;
  output: ContentOutput;
}

function normal(out: ReactNode | HostContent): Kept['out'] {
  if (out == null || typeof out === 'boolean') return null;
  return typeof out === 'object' && !Array.isArray(out) && 'content' in out
    ? { content: out.content, under: out.under ?? 'shape' }
    : { content: out as ReactNode, under: 'shape' };
}

/** Equal but for where a node is: moving it calls no renderer. */
function same(a: object, b: object): boolean {
  if (a === b) return true;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  const moves = (k: string): boolean => k === 'x' || k === 'y';
  for (const k in x) if (!moves(k) && x[k] !== y[k]) return false;
  for (const k in y) if (!(moves(k) || k in x)) return false;
  return true;
}

type Box = { x: number; y: number; w: number; h: number; angle?: number };

/** The registry for a host's shapes; the built-ins' own for a list that
 *  cannot be used, which the drawing reports itself. */
function registryOf(
  list: readonly ShapeDefinition[] | undefined,
  kinds: readonly Kind[] | undefined
): ShapeRegistry {
  try {
    return shapeRegistry(shapesWithKinds(list, kinds));
  } catch {
    return shapeRegistry();
  }
}

/** The area inside a node's shape at a size; the whole box for anything
 *  else. */
function innerOf(
  shapes: ShapeRegistry,
  node: DiagramNode | undefined,
  w: number,
  h: number
): ContentInner {
  if (!node) return { x: 0, y: 0, width: w, height: h };
  const b = innerBox(shapes.get(node.shape), node, w, h);
  return { x: b.x, y: b.y, width: b.w, height: b.h };
}

function sameInner(a: ContentInner, b: ContentInner): boolean {
  return (
    a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
  );
}

/** Nodes' boxes and edge labels' boxes by `<part>:<id>`. Made afresh each
 *  time: an editor moves boxes in place while it drags. */
/** How far a node's box is turned, from 0 up to but not 360. */
function turnOf(box: Box): number {
  return box.angle === undefined ? 0 : normalAngle(box.angle);
}

function boxesOf(g: Geometry): Map<string, Box> {
  const m = new Map<string, Box>();
  for (const b of g.nodes) m.set(`node:${b.id}`, b);
  for (const e of g.edges) {
    if (e.label) m.set(`edge-label:${e.id}`, e.label);
    if (e.fromLabel) m.set(`edge-from:${e.id}`, e.fromLabel);
    if (e.toLabel) m.set(`edge-to:${e.id}`, e.toLabel);
  }
  return m;
}

/** The box of a frame title's backing, read from the path the scene drew
 *  it with: the bounds of its points. */
function titleBox(item: SceneItem): Box | undefined {
  // An item moved by a transform as it is drawn (see the session's
  // `getItemShift`) holds the item as built inside one group.
  let els = item.elements;
  let dx = 0;
  let dy = 0;
  const only = els[0];
  if (els.length === 1 && only?.type === 'g' && only.transform) {
    const [x = 0, y = 0] = (only.transform.match(/-?[\d.]+/g) ?? []).map(
      Number
    );
    dx = x;
    dy = y;
    els = only.children;
  }
  const first = els[0];
  if (first?.type !== 'path') return undefined;
  const tokens = first.d.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const xs: number[] = [];
  const ys: number[] = [];
  let command = '';
  let args: number[] = [];
  const take = (): void => {
    if (command === 'H') xs.push(...args);
    else if (command === 'V') ys.push(...args);
    else if (command === 'M' || command === 'L' || command === 'A')
      for (let i = command === 'A' ? 5 : 0; i + 1 < args.length; i += 2) {
        xs.push(args[i] as number);
        ys.push(args[i + 1] as number);
      }
    args = [];
  };
  for (const t of tokens)
    if (/[A-Za-z]/.test(t)) {
      take();
      command = t;
    } else args.push(Number(t));
  take();
  if (!xs.length || !ys.length) return undefined;
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return {
    x: x + dx,
    y: y + dy,
    w: Math.max(...xs) - x,
    h: Math.max(...ys) - y,
  };
}

const BY_ID = new WeakMap<DiagramDoc, Map<string, object>>();

/** The document's nodes, edges and groups by `<part>:<id>`, made once per
 *  document. */
function byId(doc: DiagramDoc): Map<string, object> {
  let m = BY_ID.get(doc);
  if (!m) {
    m = new Map();
    for (const n of doc.nodes) m.set(`node:${n.id}`, n);
    for (const e of doc.edges) {
      m.set(`edge-label:${e.id}`, e);
      m.set(`edge-from:${e.id}`, e);
      m.set(`edge-to:${e.id}`, e);
    }
    for (const g of doc.groups ?? []) m.set(`frame-title:${g.id}`, g);
    BY_ID.set(doc, m);
  }
  return m;
}

/** Where `resolveContent` keeps what it made between renders: a ref of
 *  the view's own, empty to start with. */
export interface ContentMemory {
  current: unknown;
}

/**
 * The host's content for the elements in sight, from `renderNode` and
 * `renderEdgeLabel`, each called only when its element, its box or its
 * state changed since the last call with the same memory. Called while a
 * view renders; a building block of `Diagram` and the editing `Canvas`.
 */
export function resolveContent(
  memory: ContentMemory,
  input: ContentInput
): ContentOutput {
  if (!memory.current) {
    const m: Memory = {
      input,
      kept: new Map(),
      placed: new Map(),
      modes: '',
      output: {
        placed: [],
        swap: undefined,
        labelShown: (id, now) => {
          const k =
            m.kept.get(`node:${id}`) ??
            m.kept.get(`edge-label:${id}`) ??
            m.kept.get(`frame-title:${id}`);
          if (k) return !k.out || k.out.under === 'all';
          // Not in sight, or not rendered yet, so never asked: ask now.
          const { renderNode, renderEdgeLabel } = m.input;
          const doc = now?.doc ?? m.input.doc;
          const geometry = now?.geometry ?? m.input.geometry;
          const all = doc && byId(doc);
          const node = m.input.backdrops?.has(id)
            ? undefined
            : (all?.get(`node:${id}`) as DiagramNode | undefined);
          const edge = all?.get(`edge-label:${id}`) as DiagramEdge | undefined;
          const group = all?.get(`frame-title:${id}`) as
            | DiagramGroup
            | undefined;
          const titled = group
            ? m.input.scene?.items.find(
                i => i.part === 'frame-title' && i.id === id
              )
            : undefined;
          const box = node
            ? geometry?.nodes.find(b => b.id === id)
            : group
              ? titled && titleBox(titled)
              : geometry?.edges.find(e => e.id === id)?.label;
          if (!box) return true;
          const state: ContentState = {
            width: box.w,
            height: box.h,
            inner: innerOf(
              registryOf(m.input.shapes, m.input.kinds),
              node,
              box.w,
              box.h
            ),
            angle: node ? turnOf(box) : 0,
            selected: false,
            hovered: false,
            colorMode: m.input.colorMode,
            mark: m.input.marks?.get(id),
          };
          const out = normal(
            node
              ? renderNode?.(node, state)
              : group
                ? m.input.renderFrameTitle?.(group, state)
                : edge && renderEdgeLabel?.(edge, state)
          );
          return !out || out.under === 'all';
        },
      },
    };
    memory.current = m;
  }
  const m = memory.current as Memory;
  m.input = input;
  const {
    doc,
    geometry,
    renderNode,
    renderEdgeLabel,
    renderEndLabel,
    renderFrameTitle,
    only,
  } = input;
  if (
    !doc ||
    !geometry ||
    !(renderNode || renderEdgeLabel || renderEndLabel || renderFrameTitle)
  ) {
    if (m.kept.size) {
      m.kept = new Map();
      m.placed = new Map();
      m.modes = '';
      m.output = { ...m.output, placed: [], swap: undefined };
    }
    return m.output;
  }
  const all = byId(doc);
  // A host's content lies above the whole drawing and cannot go beneath
  // the lines, so a backdrop is always drawn as its shape and label.
  const backdrops = input.backdrops ?? NO_IDS;
  const selected = new Set(input.selection);
  const shapes = registryOf(input.shapes, input.kinds);
  const kept = new Map<string, Kept>();
  const placed: PlacedContent[] = [];
  let modes = '';
  const visit = (
    part: PlacedContent['part'],
    id: Id,
    box: Box,
    draw: (data: never, state: ContentState) => ReactNode | HostContent
  ): void => {
    const key = `${part}:${id}`;
    const data = all.get(key);
    if (!data || (only && !only.has(id))) return;
    const angle = part === 'node' ? turnOf(box) : 0;
    const state: ContentState = {
      width: box.w,
      height: box.h,
      inner: innerOf(
        shapes,
        part === 'node' ? (data as DiagramNode) : undefined,
        box.w,
        box.h
      ),
      angle,
      selected: selected.has(id),
      hovered: input.hover === id,
      colorMode: input.colorMode,
      mark: input.marks?.get(id),
    };
    let k = m.kept.get(key);
    if (
      !k ||
      !same(k.data, data) ||
      k.w !== box.w ||
      k.h !== box.h ||
      !sameInner(k.inner, state.inner) ||
      k.angle !== angle ||
      k.selected !== state.selected ||
      k.hovered !== state.hovered ||
      k.colorMode !== state.colorMode ||
      k.mark !== state.mark
    )
      k = {
        data,
        w: box.w,
        h: box.h,
        inner: state.inner,
        angle,
        selected: state.selected,
        hovered: state.hovered,
        colorMode: state.colorMode,
        mark: state.mark,
        out: normal(draw(data as never, state)),
        redraw: mark =>
          normal(draw(data as never, { ...state, mark }))?.content,
      };
    kept.set(key, k);
    if (!k.out) return;
    modes += `${key}=${k.out.under};`;
    let p = m.placed.get(key);
    if (
      !p ||
      p.x !== box.x ||
      p.y !== box.y ||
      p.w !== box.w ||
      p.h !== box.h ||
      (p.angle ?? 0) !== angle ||
      p.content !== k.out.content ||
      p.under !== k.out.under
    )
      p = {
        key,
        id,
        part,
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        ...(angle === 0 ? {} : { angle }),
        ...k.out,
        mark: k.mark,
        redraw: k.redraw,
      };
    placed.push(p);
  };
  const boxes = boxesOf(geometry);
  const fromEnd: RenderEdgeLabel | undefined =
    renderEndLabel && ((edge, state) => renderEndLabel(edge, 'from', state));
  const toEnd: RenderEdgeLabel | undefined =
    renderEndLabel && ((edge, state) => renderEndLabel(edge, 'to', state));
  for (const item of input.scene?.items ?? []) {
    const id = item.id;
    if (id === undefined) continue;
    const at = (part: string): Box | undefined => boxes.get(`${part}:${id}`);
    if (item.part === 'node') {
      if (backdrops.has(id)) continue;
      const box = at('node');
      if (box && renderNode) visit('node', id, box, renderNode);
    } else if (item.part === 'edge-label')
      for (const [part, draw] of [
        ['edge-label', renderEdgeLabel],
        ['edge-from', fromEnd],
        ['edge-to', toEnd],
      ] as const) {
        const box = at(part);
        if (box && draw) visit(part, id, box, draw);
      }
    else if (item.part === 'frame-title' && renderFrameTitle) {
      const box = titleBox(item);
      if (box) visit('frame-title', id, box, renderFrameTitle);
    }
  }
  m.kept = kept;
  const before = m.output.placed;
  const changed =
    placed.length !== before.length || placed.some((p, i) => before[i] !== p);
  m.placed = new Map(placed.map(p => [p.key, p]));
  let { swap } = m.output;
  if (modes !== m.modes) {
    m.modes = modes;
    const under = new Map(placed.map(p => [p.key, p.under]));
    swap = under.size
      ? item => {
          if (item.id === undefined) return item;
          if (item.part !== 'edge-label') {
            const u = under.get(`${item.part}:${item.id}`);
            return u && u !== 'all' ? stripItem(item, u) : item;
          }
          // An edge's labels are one item, a block each: the middle, the
          // `from` end and the `to` end, those it has, in that order.
          const edge =
            m.input.doc && byId(m.input.doc).get(`edge-label:${item.id}`);
          const blocks: ContentUnder[] = [];
          for (const [key, part] of [
            ['label', 'edge-label'],
            ['fromLabel', 'edge-from'],
            ['toLabel', 'edge-to'],
          ] as const)
            if ((edge as DiagramEdge | undefined)?.[key])
              blocks.push(under.get(`${part}:${item.id}`) ?? 'all');
          return blocks.some(u => u !== 'all')
            ? stripLabels(item, blocks)
            : item;
        }
      : undefined;
  }
  if (changed || swap !== m.output.swap)
    m.output = { ...m.output, placed, swap };
  return m.output;
}

const STRIPPED = new WeakMap<SceneItem, Map<ContentUnder, SceneItem>>();

/** Elements drawn with nothing showing but still taking a press: fills
 *  turned transparent, strokes, text and icons gone. */
function hollow(elements: SceneElement[]): SceneElement[] {
  const out: SceneElement[] = [];
  for (const el of elements)
    if (el.type === 'path') {
      // Left untagged, so a mark's style never paints what is only there
      // to be pressed.
      const { 'data-drawsmith-piece': _piece, ...rest } = el;
      out.push({
        ...rest,
        fill: el.fill === 'none' ? 'none' : 'transparent',
        stroke: 'none',
      });
    } else if (el.type === 'g' && el.className !== 'drawsmith-icon')
      out.push({ ...el, children: hollow(el.children) });
  return out;
}

/**
 * A node's or an edge label's item without what content takes the place
 * of: a node's text and icon (`shape`) or everything but a transparent
 * outline for hits (`nothing`); an edge's middle label text (`shape`) or
 * its backing too (`nothing`). The same object for the same item.
 */
export function stripItem(item: SceneItem, under: ContentUnder): SceneItem {
  let made = STRIPPED.get(item);
  if (!made) {
    made = new Map();
    STRIPPED.set(item, made);
  }
  let out = made.get(under);
  if (!out) {
    const els = item.elements;
    let elements: SceneElement[];
    if (item.part === 'edge-label') return stripLabels(item, [under]);
    if (item.part === 'frame-title')
      // The backing, then the lines of the title.
      elements = under === 'shape' ? els.filter(el => el.type !== 'text') : [];
    else
      elements =
        under === 'nothing'
          ? hollow(ownElements(els))
          : els.filter(
              el =>
                el.type !== 'text' &&
                !(el.type === 'g' && el.className === 'drawsmith-icon')
            );
    out = { ...item, elements };
    /* Under content that takes the whole node's place, the host's card
       casts its own shadow, if any: the outline that is left shows
       nothing, and its copies go with it. Under content that takes the
       words' place, the outline and its copies stay as they are. */
    if (under === 'nothing' && out.shadow) {
      const { shadow: _, ...bare } = out;
      out = bare;
    }
    made.set(under, out);
  }
  return out;
}

const STRIPPED_LABELS = new WeakMap<SceneItem, Map<string, SceneItem>>();

/** An edge's labels without what content takes the place of, given what
 *  is under the content of each block in order (`all` for a block that
 *  keeps everything): a block is its backing, then its lines. The same
 *  object for the same item and blocks. */
function stripLabels(item: SceneItem, blocks: ContentUnder[]): SceneItem {
  let made = STRIPPED_LABELS.get(item);
  if (!made) {
    made = new Map();
    STRIPPED_LABELS.set(item, made);
  }
  const key = blocks.join();
  let out = made.get(key);
  if (!out) {
    const elements: SceneElement[] = [];
    let block = -1;
    for (const el of item.elements) {
      if (el.type !== 'text') block++;
      const u = blocks[block] ?? 'all';
      if (u === 'all' || (u === 'shape' && el.type !== 'text'))
        elements.push(el);
    }
    out = { ...item, elements };
    made.set(key, out);
  }
  return out;
}

/** The transform that puts content where the view shows the drawing. */
export function placeContent(
  layer: HTMLElement | null,
  view: { x: number; y: number; zoom: number }
): void {
  if (layer)
    layer.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
}

/** Marked elements take their own pointer, and their text can be
 *  selected; everything else lets presses through to the drawing. A
 *  button's words are not text to select, so a drag that starts on one
 *  selects nothing, as on a page. */
const RULES =
  '.drawsmith-content [data-drawsmith-own-input]{pointer-events:auto;user-select:text;-webkit-user-select:text}' +
  '.drawsmith-content [data-drawsmith-own-input]:is(button,[role="button"]),.drawsmith-content [data-drawsmith-own-input] :is(button,[role="button"]){user-select:none;-webkit-user-select:none}';

/** One piece of content on its box. Drawn again when it moves, but the
 *  content is the same element, so the host's components are not. */
const Slot = memo(function Slot(props: {
  p: PlacedContent;
  marks: MarkStore | null | undefined;
}): ReactElement {
  const { p, marks } = props;
  const ref = useRef<HTMLDivElement>(null);
  // A mark that changed since the view drew the piece draws this piece
  // again, and nothing else.
  const mark = useSyncExternalStore(
    useCallback(
      (l: () => void) => marks?.subscribe(p.id, l) ?? (() => {}),
      [marks, p.id]
    ),
    () => marks?.get(p.id),
    () => p.mark
  );
  const content = useMemo(
    () => (mark === p.mark || !p.redraw ? p.content : p.redraw(mark)),
    [p, mark]
  );
  // Content with nothing to press or type into says nothing of its own:
  // the node's name and the diagram's description already say it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: read again only when the content changes
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.querySelector('[data-drawsmith-own-input]'))
      el.removeAttribute('aria-hidden');
    else el.setAttribute('aria-hidden', 'true');
  }, [content]);
  return (
    <div
      ref={ref}
      data-drawsmith-mark={mark}
      data-drawsmith-part={p.part}
      data-drawsmith-kind={
        p.part === 'node' ? 'node' : p.part === 'frame-title' ? 'group' : 'edge'
      }
      data-drawsmith-id={p.id}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        translate: `${p.x}px ${p.y}px`,
        // A turned node's content turns with it about the middle of its
        // box, the property's own origin, which a glide leaves alone.
        ...(p.angle ? { rotate: `${p.angle}deg` } : {}),
        width: p.w,
        height: p.h,
        // A node's content fills its box; an edge label's is centred on
        // its box and may be wider, overflowing both ways alike; a frame
        // title's starts where the title does.
        ...(p.part === 'node'
          ? { display: 'grid', gridTemplate: 'minmax(0,1fr) / minmax(0,1fr)' }
          : {
              display: 'flex',
              alignItems: 'center',
              justifyContent:
                p.part === 'frame-title' ? 'flex-start' : 'center',
            }),
      }}
    >
      {content}
    </div>
  );
});

/**
 * The layer of content, for the box that holds a view's `<svg>`: placed at
 * its top left, moved by `placeContent` as the view moves. A building block
 * of `Diagram` and the editing `Canvas`.
 */
export function ContentLayer(props: {
  placed: readonly PlacedContent[];
  ref?: Ref<HTMLDivElement>;
  /** The view's marks, which each piece follows on its own. */
  marks?: MarkStore | null | undefined;
}): ReactElement {
  return (
    <div
      ref={props.ref}
      className='drawsmith-content'
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        transformOrigin: '0 0',
        pointerEvents: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    >
      <style>{RULES}</style>
      {props.placed.map(p => (
        <Slot key={p.key} p={p} marks={props.marks} />
      ))}
    </div>
  );
}
