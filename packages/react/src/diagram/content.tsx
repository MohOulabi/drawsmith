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
  DiagramNode,
  Geometry,
  Id,
} from '@drawsmith/core';
import type { Scene, SceneElement, SceneItem } from '@drawsmith/core/svg';
import {
  memo,
  type ReactElement,
  type ReactNode,
  type Ref,
  useLayoutEffect,
  useRef,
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
  content: ReactNode;
  /** Default `shape`. */
  under?: ContentUnder;
}

/** What a renderer is told about the element it draws. */
export interface ContentState {
  /** The element's box (a node's, or an edge label's), in canvas units: the
   *  content is laid out in a box of this size. */
  width: number;
  height: number;
  /** Selected in an editor; always false in a viewer. */
  selected: boolean;
  /** Under the pointer in an editor (and not selected); always false in a
   *  viewer. */
  hovered: boolean;
  /** The diagram's own colours when it has them, else undefined: the
   *  page's, which its CSS knows. The `--drawsmith-*` variables reach the content
   *  either way. */
  colorMode: 'light' | 'dark' | undefined;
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

/** One piece of content, placed. */
export interface PlacedContent {
  /** `<part>:<id>`. */
  key: string;
  id: Id;
  part: 'node' | 'edge-label';
  /** The box, in canvas units. */
  x: number;
  y: number;
  w: number;
  h: number;
  content: ReactNode;
  under: ContentUnder;
}

/** What `resolveContent` reads. */
export interface ContentInput {
  renderNode?: RenderNode | undefined;
  renderEdgeLabel?: RenderEdgeLabel | undefined;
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
}

/** What `resolveContent` gives. */
export interface ContentOutput {
  /** Every piece to draw, in the scene's paint order. */
  placed: readonly PlacedContent[];
  /** The scene item to draw in place of one, without the label content
   *  replaces; absent while nothing is replaced. The same function while
   *  what is replaced stays the same. */
  swap: ((item: SceneItem) => SceneItem) | undefined;
  /** Whether an element's label is drawn, so it can be edited where it is.
   *  The same function for the component's life. */
  labelShown: (id: Id) => boolean;
}

interface Kept {
  data: object;
  w: number;
  h: number;
  selected: boolean;
  hovered: boolean;
  colorMode: string | undefined;
  out: { content: ReactNode; under: ContentUnder } | null;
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

type Box = { x: number; y: number; w: number; h: number };

/** Nodes' boxes and edge labels' boxes by `<part>:<id>`. Made afresh each
 *  time: an editor moves boxes in place while it drags. */
function boxesOf(g: Geometry): Map<string, Box> {
  const m = new Map<string, Box>();
  for (const b of g.nodes) m.set(`node:${b.id}`, b);
  for (const e of g.edges) if (e.label) m.set(`edge-label:${e.id}`, e.label);
  return m;
}

const BY_ID = new WeakMap<DiagramDoc, Map<string, object>>();

/** The document's nodes and edges by id, made once per document. */
function byId(doc: DiagramDoc): Map<string, object> {
  let m = BY_ID.get(doc);
  if (!m) {
    m = new Map();
    for (const n of doc.nodes) m.set(`node:${n.id}`, n);
    for (const e of doc.edges) m.set(`edge-label:${e.id}`, e);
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
        labelShown: id => {
          const k = m.kept.get(`node:${id}`) ?? m.kept.get(`edge-label:${id}`);
          if (k) return !k.out || k.out.under === 'all';
          // Not in sight, so never asked: ask now.
          const { doc, geometry, renderNode, renderEdgeLabel } = m.input;
          const all = doc && byId(doc);
          const node = all?.get(`node:${id}`) as DiagramNode | undefined;
          const edge = all?.get(`edge-label:${id}`) as DiagramEdge | undefined;
          const box = node
            ? geometry?.nodes.find(b => b.id === id)
            : geometry?.edges.find(e => e.id === id)?.label;
          if (!box) return true;
          const state = {
            width: box.w,
            height: box.h,
            selected: false,
            hovered: false,
            colorMode: m.input.colorMode,
          };
          const out = normal(
            node
              ? renderNode?.(node, state)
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
  const { doc, geometry, renderNode, renderEdgeLabel, only } = input;
  if (!doc || !geometry || !(renderNode || renderEdgeLabel)) {
    if (m.kept.size) {
      m.kept = new Map();
      m.placed = new Map();
      m.modes = '';
      m.output = { ...m.output, placed: [], swap: undefined };
    }
    return m.output;
  }
  const all = byId(doc);
  const selected = new Set(input.selection);
  const kept = new Map<string, Kept>();
  const placed: PlacedContent[] = [];
  let modes = '';
  const visit = (
    part: PlacedContent['part'],
    id: Id,
    box: { x: number; y: number; w: number; h: number },
    draw: (data: never, state: ContentState) => ReactNode | HostContent
  ): void => {
    const key = `${part}:${id}`;
    const data = all.get(key);
    if (!data || (only && !only.has(id))) return;
    const state: ContentState = {
      width: box.w,
      height: box.h,
      selected: selected.has(id),
      hovered: input.hover === id,
      colorMode: input.colorMode,
    };
    let k = m.kept.get(key);
    if (
      !k ||
      !same(k.data, data) ||
      k.w !== box.w ||
      k.h !== box.h ||
      k.selected !== state.selected ||
      k.hovered !== state.hovered ||
      k.colorMode !== state.colorMode
    )
      k = {
        data,
        w: box.w,
        h: box.h,
        selected: state.selected,
        hovered: state.hovered,
        colorMode: state.colorMode,
        out: normal(draw(data as never, state)),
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
      p.content !== k.out.content ||
      p.under !== k.out.under
    )
      p = { key, id, part, x: box.x, y: box.y, w: box.w, h: box.h, ...k.out };
    placed.push(p);
  };
  const boxes = boxesOf(geometry);
  for (const item of input.scene?.items ?? []) {
    const id = item.id;
    if (id === undefined) continue;
    const box = boxes.get(`${item.part}:${id}`);
    if (!box) continue;
    if (item.part === 'node' && renderNode) visit('node', id, box, renderNode);
    else if (item.part === 'edge-label' && renderEdgeLabel)
      visit('edge-label', id, box, renderEdgeLabel);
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
          const u =
            item.id !== undefined && under.get(`${item.part}:${item.id}`);
          return u && u !== 'all' ? stripItem(item, u) : item;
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
    if (el.type === 'path')
      out.push({
        ...el,
        fill: el.fill === 'none' ? 'none' : 'transparent',
        stroke: 'none',
      });
    else if (el.type === 'g' && el.className !== 'drawsmith-icon')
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
    if (item.part === 'edge-label') {
      // The middle label comes first: its backing, then its lines.
      let end = 1;
      while (els[end]?.type === 'text') end++;
      elements = [
        ...(under === 'shape' ? els.slice(0, 1) : []),
        ...els.slice(end),
      ];
    } else
      elements =
        under === 'nothing'
          ? hollow(els)
          : els.filter(
              el =>
                el.type !== 'text' &&
                !(el.type === 'g' && el.className === 'drawsmith-icon')
            );
    out = { ...item, elements };
    made.set(under, out);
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
 *  selected; everything else lets presses through to the drawing. */
const RULES =
  '.drawsmith-content [data-drawsmith-interactive]{pointer-events:auto;user-select:text;-webkit-user-select:text}';

/** One piece of content on its box. Drawn again when it moves, but the
 *  content is the same element, so the host's components are not. */
const Slot = memo(function Slot(props: { p: PlacedContent }): ReactElement {
  const { p } = props;
  const ref = useRef<HTMLDivElement>(null);
  // Content with nothing to press or type into says nothing of its own:
  // the node's name and the diagram's description already say it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: read again only when the content changes
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.querySelector('[data-drawsmith-interactive]'))
      el.removeAttribute('aria-hidden');
    else el.setAttribute('aria-hidden', 'true');
  }, [p.content]);
  return (
    <div
      ref={ref}
      data-drawsmith-part={p.part}
      data-drawsmith-kind={p.part === 'node' ? 'node' : 'edge'}
      data-drawsmith-id={p.id}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        translate: `${p.x}px ${p.y}px`,
        width: p.w,
        height: p.h,
        // A node's content fills its box; an edge label's is centred on
        // its box and may be wider, overflowing both ways alike.
        ...(p.part === 'node'
          ? { display: 'grid', gridTemplate: 'minmax(0,1fr) / minmax(0,1fr)' }
          : {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }),
      }}
    >
      {p.content}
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
        <Slot key={p.key} p={p} />
      ))}
    </div>
  );
}
