import type { Kind } from '../kinds/kind';
import { backdropIds } from '../model/backdrop';
import { isActivationBar } from '../model/bar';
import { laidOutAs } from '../model/layout-of';
import { routingOf } from '../model/routing-of';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Id,
  Point,
  Routing,
} from '../model/types';
import type { DefaultLayout } from '../parts/layouts';
import { flattenPath, insideOutline } from '../shapes/outline';
import { placedOutline, placedPath } from '../shapes/placed';
import type { ShapeRegistry } from '../shapes/registry';
import type { ShapeDefinition } from '../shapes/types';
import {
  along,
  cleanPoints,
  edgePathData,
  midpoint,
} from '../svg/scene/edge-path';
import { beneathEdges, visibility } from '../svg/visibility';
import { rotatedBounds } from './angle';
import { type BoxIndex, type BoxIndexFactory, packBoxes } from './box-index';
import {
  boxesTouch,
  boxInside,
  distanceToLine,
  distanceToSegment,
  lineTouchesBox,
  roundedBoxDistance,
  segmentTouchesBox,
} from './measure';
import { boundsOf, grow, unionAll } from './rect';
import type {
  EdgePath,
  Geometry,
  NodeBox,
  NodeSize,
  Rect,
  Sizes,
} from './types';

/** The kind of document element a hit or an item is. */
export type IndexKind = 'node' | 'edge' | 'group';

/** Which drawn part of an element an item is, named as the scene names
 *  its items. */
export type IndexPart =
  | 'frame'
  | 'collapsed'
  | 'frame-title'
  | 'band'
  | 'stem'
  | 'edge'
  | 'edge-label'
  | 'node';

/** A document element, by kind and id. */
export interface ElementRef {
  kind: IndexKind;
  id: Id;
}

/** One drawn part of one element: what a point lands on. */
export interface Hit extends ElementRef {
  part: IndexPart;
  /** For a node, the name of the part of its shape the point is on, when
   *  that part has one (`ShapePart.name`): a part drawn above the outline
   *  wins over the body under it. Absent: the point is on no named part. */
  shapePart?: string;
}

/** One drawn part of one element, with the box it is drawn in. */
export interface IndexedItem extends Hit {
  /** Everything the part draws lies in this box, in canvas units. */
  box: Rect;
}

/** How close a point must come to count as on something. */
export interface HitOptions {
  /** Slack around lines and outlines, in screen pixels. Default 4. */
  tolerance?: number;
  /** Screen pixels per canvas unit, so the slack is the same on screen at
   *  every zoom. Default 1. */
  zoom?: number;
}

/** What counts as in a rectangle. */
export interface RectOptions {
  /** `touch` (default): any part of the element meets the rectangle.
   *  `inside`: every part of it lies inside. */
  mode?: 'touch' | 'inside';
}

/** The sizes and stroke widths the scene draws with, where an index needs
 *  them. Defaults are the default theme's. */
export interface IndexTheme {
  /** An edge's stroke width. Default 1.4. */
  edgeStrokeWidth: number;
  /** How far round an orthogonal edge's corners are. Default 10. */
  edgeCornerRadius: number;
  /** A node's stroke width. Default 1.4. */
  nodeStrokeWidth: number;
  /** A frame's stroke width. Default 1. */
  frameStrokeWidth: number;
  /** A frame's corner radius. Default 0. */
  frameRadius: number;
  /** A frame title's inset from the frame's corner. Default 10. */
  frameTitleInset: number;
  /** A lifeline stem's width. Default 1. */
  stemWidth: number;
  /** Half the size of the cross ending a destroyed lifeline. Default 8. */
  destroySize: number;
  /** How large arrowheads are drawn. Default 0.9. */
  arrowScale: number;
}

/** Defaults that match the default theme (checked by a test). */
export const INDEX_THEME: IndexTheme = {
  edgeStrokeWidth: 1.4,
  edgeCornerRadius: 10,
  nodeStrokeWidth: 1.4,
  frameStrokeWidth: 1,
  frameRadius: 0,
  frameTitleInset: 10,
  stemWidth: 1,
  destroySize: 8,
  arrowScale: 0.9,
};

/** Options for `createDiagramIndex`. */
export interface DiagramIndexOptions {
  /** The shapes the document was drawn with. */
  shapes: ShapeRegistry;
  /** The sizes the document was laid out from, for the room frame titles
   *  take and where edge labels go that layout gave no box. Without them a
   *  title is taken to span its frame's top, and such labels are left out
   *  (layout places every label it was given a size for). */
  sizes?: Sizes;
  /** Theme values the drawing used, where they differ from the default. */
  theme?: Partial<IndexTheme>;
  /** Builds the box index. Default: `packBoxes`, a static packed index. */
  index?: BoxIndexFactory;
  /** The layout of a document that names none; see
   *  `DrawingOptions.defaultLayout`. Give every step the same. */
  defaultLayout?: DefaultLayout | undefined;
  /** The host's own kinds; see `DrawingOptions.kinds`. Give every step
   *  the same. */
  kinds?: readonly Kind[] | undefined;
}

/**
 * Questions about where things are drawn, answered from a diagram's
 * geometry without looking at every element.
 */
export interface DiagramIndex {
  /** Every drawn part, in paint order (first is painted lowest). */
  readonly items: readonly IndexedItem[];
  /** The topmost part drawn under `point`, or undefined. Nodes count where
   *  their outline is, not their box; lines, outlines and frame borders
   *  count within the tolerance. A part the point is on wins over parts it
   *  is only near, and among those only near it the nearest wins, so a
   *  click on a node only a few pixels across seen from far away takes
   *  that node, not a neighbour drawn above it within the tolerance. */
  hitTest(point: Point, options?: HitOptions): Hit | undefined;
  /** Every part drawn under `point`, topmost first. */
  hitTestAll(point: Point, options?: HitOptions): Hit[];
  /** The elements in `rect`, each once, in paint order of the lowest of
   *  their parts. */
  inRect(rect: Rect, options?: RectOptions): ElementRef[];
  /** The positions in `items` (ascending, so in paint order) of the parts
   *  whose box meets `view` grown by `margin` on every side. */
  inView(view: Rect, margin?: number): number[];
}

/** How one item is tested exactly, once its box says it may be hit. */
interface Shape {
  /** Distance from the drawn ink, or 0 inside a filled area. */
  distance(p: Point): number;
  /** Whether the item's drawing meets a rectangle. */
  touches(r: Rect): boolean;
}

interface Entry extends IndexedItem {
  /** Half the stroke width, added to the tolerance. */
  half: number;
  shape: Shape;
  /** Smaller boxes that together hold the part, indexed in place of its
   *  box: one per stretch of an edge, so a long edge that bends round
   *  much of the diagram is found only near its line. */
  pieces?: Rect[];
  /** A backdrop's body: a line or label near the point above it is taken
   *  before the body the point is inside. */
  beneath?: boolean;
  /** A node's named shape parts, in the order drawn, which `shape` holds
   *  beside the outline. */
  named?: readonly NamedPart[];
  /** With `named`, the node's outline alone. */
  body?: Shape;
}

/** A part of a node's shape with a name, placed where it is drawn. */
interface NamedPart {
  readonly name: string;
  readonly shape: Shape;
}

/** Computes something on first use and keeps it. */
function lazy<T>(make: () => T): () => T {
  let value: T | undefined;
  let made = false;
  return () => {
    if (!made) {
      value = make();
      made = true;
    }
    return value as T;
  };
}

/** A filled outline: the node's shape, flattened to polygons. */
function outlineShape(polygons: () => Point[][]): Shape {
  return {
    distance(p) {
      const polys = polygons();
      if (insideOutline(polys, p)) return 0;
      let best = Number.POSITIVE_INFINITY;
      for (const poly of polys)
        for (let i = 0; i < poly.length; i++) {
          const d = distanceToSegment(
            p,
            poly[i] as Point,
            poly[(i + 1) % poly.length] as Point
          );
          if (d < best) best = d;
        }
      return best;
    },
    touches(r) {
      const polys = polygons();
      for (const poly of polys)
        for (let i = 0; i < poly.length; i++)
          if (
            segmentTouchesBox(
              poly[i] as Point,
              poly[(i + 1) % poly.length] as Point,
              r
            )
          )
            return true;
      // The rectangle may lie wholly inside the outline.
      return insideOutline(polys, { x: r.x, y: r.y });
    },
  };
}

/** A filled box, or several. */
function boxesShape(boxes: readonly Rect[], radius = 0): Shape {
  return {
    distance(p) {
      let best = Number.POSITIVE_INFINITY;
      for (const b of boxes)
        best = Math.min(best, Math.max(0, roundedBoxDistance(p, b, radius)));
      return best;
    },
    touches: r => boxes.some(b => boxesTouch(b, r)),
  };
}

/** Room the scene leaves between a fragment's tab or side and its
 *  condition or a section's words, and round those words on their backing. */
const FRAGMENT_WORDS_INSET = 8;
const FRAGMENT_WORDS_PAD = 4;

/** Where a fragment draws its words, as the scene places them: the tab
 *  with the condition beside it along the top, and each later section's
 *  words just under its line, all on the tab's side. Empty without the
 *  sizes the document was laid out from. */
function fragmentWords(
  n: DiagramNode,
  box: NodeBox,
  size: NodeSize | undefined
): Rect[] {
  if (!size?.tab) return [];
  const right = n.style?.align === 'right';
  const from = (w: number, y: number, h: number): Rect => {
    const wide = Math.min(box.w, w);
    return { x: right ? box.x + box.w - wide : box.x, y, w: wide, h };
  };
  const th = Math.min(box.h, size.tab.h);
  const guard = size.guard;
  const out = [
    from(
      size.tab.w +
        (guard ? FRAGMENT_WORDS_INSET + guard.w + FRAGMENT_WORDS_PAD : 0),
      box.y + Math.min(0, (th - (guard?.h ?? 0)) / 2),
      Math.max(th, guard?.h ?? 0)
    ),
  ];
  (n.branches ?? []).forEach((_, i) => {
    const y = box.sections?.[i];
    const words = size.sections?.[i];
    if (y === undefined || !words) return;
    out.push(
      from(FRAGMENT_WORDS_INSET + words.w + FRAGMENT_WORDS_PAD, y + 2, words.h)
    );
  });
  return out;
}

/** Two shapes as one: the nearer of the two, touching where either does. */
function eitherShape(a: Shape, b: Shape): Shape {
  return {
    distance: p => Math.min(a.distance(p), b.distance(p)),
    touches: r => a.touches(r) || b.touches(r),
  };
}

/** The outline of a box and nothing inside it: frames and fragments. */
function borderShape(box: Rect, radius: number, half: number): Shape {
  const inner = grow(box, -half);
  return {
    distance: p => Math.abs(roundedBoxDistance(p, box, radius)),
    touches: r =>
      boxesTouch(box, r) &&
      !(inner.w > 0 && inner.h > 0 && boxInside(r, inner)),
  };
}

/** An open line. */
function lineShape(points: () => Point[]): Shape {
  return {
    distance: p => distanceToLine(p, points()),
    touches: r => lineTouchesBox(points(), r),
  };
}

/** The boxes a drawn edge stays in, one per stretch between two of its
 *  points; for a curve each holds the control points the scene's spline is
 *  drawn with (a Bézier stays inside them). Rounded corners stay inside
 *  the boxes of the stretches they join. */
function edgePieces(points: readonly Point[], routing: Routing): Rect[] {
  const out: Rect[] = [];
  const curved = routing === 'curved' && points.length >= 3;
  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i] as Point;
    const p2 = points[i + 1] as Point;
    if (!curved) {
      out.push(boundsOf([p1, p2]));
      continue;
    }
    const p0 = points[i - 1] ?? p1;
    const p3 = points[i + 2] ?? p2;
    out.push(
      boundsOf([
        p1,
        p2,
        { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 },
        { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 },
      ])
    );
  }
  // A curve through two points is an S between them, inside their box.
  return out;
}

/** Room around an edge's points for its arrowheads, which reach past the
 *  line's end across it. */
const HEAD_ROOM = 8;

/** Text that starts right to left, whose title sits at the frame's right. */
const RTL_START = /^[^A-Za-z]*[֐-ࣿיִ-﷿ﹰ-﻿]/;

/**
 * An index of where a diagram's parts are drawn, from its document, its
 * geometry and the shapes it was drawn with, for hit testing, selection by
 * rectangle and culling.
 *
 * The parts are those the scene draws (frames, collapsed groups, frame
 * titles, sequence bands, lifeline stems, edges, edge labels, nodes) in
 * the scene's paint order, and only for elements the scene draws: hidden
 * ones, and ones inside a collapsed group, have no parts. Shapes are
 * flattened the first time a query comes near them, so building the index
 * costs one box per part.
 */
export function createDiagramIndex(
  given: DiagramDoc,
  geometry: Geometry,
  options: DiagramIndexOptions
): DiagramIndex {
  const doc = laidOutAs(given, options);
  const th: IndexTheme = { ...INDEX_THEME, ...options.theme };
  const vis = visibility(doc);
  const nodeBoxes = new Map<Id, NodeBox>();
  for (const b of geometry.nodes)
    if (!nodeBoxes.has(b.id)) nodeBoxes.set(b.id, b);
  const groupBoxes = new Map<Id, Rect>();
  for (const b of geometry.groups)
    if (!groupBoxes.has(b.id)) groupBoxes.set(b.id, b);
  const edgePaths = new Map<Id, EdgePath>();
  for (const p of geometry.edges)
    if (!edgePaths.has(p.id)) edgePaths.set(p.id, p);
  const titleSizes = new Map(
    (options.sizes?.groupTitles ?? []).map(t => [t.id, t])
  );
  const labelSizes = new Map(
    (options.sizes?.edgeLabels ?? []).map(t => [t.id, t])
  );
  const nodeSizes = new Map((options.sizes?.nodes ?? []).map(t => [t.id, t]));
  const bottom =
    geometry.bounds.w > 0 || geometry.bounds.h > 0
      ? geometry.bounds.y + geometry.bounds.h
      : 0;

  // Built in the scene's paint order: frames (outer first), collapsed
  // groups and backdrops, bands, stems, edges, activation bars, frame
  // titles, edge labels, nodes.
  const frames: Entry[] = [];
  const titles: Entry[] = [];
  const bands: Entry[] = [];
  const stems: Entry[] = [];
  const lines: Entry[] = [];
  const bars: Entry[] = [];
  const labels: Entry[] = [];
  const nodes: Entry[] = [];
  const done = new Set<Id>();

  for (const b of beneathEdges(doc, vis, backdropIds(doc))) {
    if (b.kind === 'node') {
      const n = b.node;
      const box = nodeBoxes.get(n.id);
      if (!box || !vis.nodes.has(n.id) || done.has(n.id)) continue;
      done.add(n.id);
      nodeEntries(n, box, frames);
      continue;
    }
    const g = b.group;
    const box = groupBoxes.get(g.id);
    if (!box || done.has(g.id)) continue;
    done.add(g.id);
    if (vis.frames.has(g.id)) frameEntries(g, box);
    else if (vis.collapsed.has(g.id)) {
      // A second card peeks out 5 units below and right of the box.
      const cards = [box, { ...box, x: box.x + 5, y: box.y + 5 }];
      const sw = g.style?.strokeWidth ?? th.frameStrokeWidth;
      frames.push({
        kind: 'group',
        id: g.id,
        part: 'collapsed',
        box: grow(unionAll(cards), sw / 2),
        half: sw / 2,
        shape: boxesShape(cards, g.style?.radius ?? th.frameRadius),
      });
    }
  }

  const nodesById = new Map(doc.nodes.map(n => [n.id, n]));
  for (const n of doc.nodes) {
    const box = nodeBoxes.get(n.id);
    if (!box || !vis.nodes.has(n.id) || done.has(n.id)) continue;
    done.add(n.id);
    nodeEntries(n, box, isActivationBar(n, nodesById) ? bars : undefined);
  }

  for (const e of doc.edges) {
    const path = edgePaths.get(e.id);
    if (!path || !vis.edges.has(e.id) || done.has(e.id)) continue;
    done.add(e.id);
    edgeEntries(e, path);
  }

  const entries: Entry[] = [
    ...frames,
    ...bands,
    ...stems,
    ...lines,
    ...bars,
    ...titles,
    ...labels,
    ...nodes,
  ];
  // The boxes indexed, and the part each belongs to.
  const boxes: Rect[] = [];
  const owners: number[] = [];
  entries.forEach((e, i) => {
    for (const b of e.pieces ?? [e.box]) {
      boxes.push(b);
      owners.push(i);
    }
  });
  const tree: BoxIndex = (options.index ?? packBoxes)(boxes);
  /** Positions of the parts with a box that meets the rectangle, each
   *  once, in paint order. */
  const search = (
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ): number[] => {
    const found = tree.search(minX, minY, maxX, maxY);
    const parts = found.map(b => owners[b] as number).sort((a, b) => a - b);
    return parts.filter((v, i) => i === 0 || v !== parts[i - 1]);
  };
  const keyOf = (e: Entry): string => `${e.kind}\u0000${e.id}`;
  /** How many parts each element has. */
  const partsOf = new Map<string, number>();
  for (const e of entries)
    partsOf.set(keyOf(e), (partsOf.get(keyOf(e)) ?? 0) + 1);

  function frameEntries(g: DiagramGroup, box: Rect): void {
    const sw = g.style?.strokeWidth ?? th.frameStrokeWidth;
    const radius = g.style?.radius ?? th.frameRadius;
    frames.push({
      kind: 'group',
      id: g.id,
      part: 'frame',
      box: grow(box, sw / 2),
      half: sw / 2,
      shape: borderShape(box, radius, sw / 2),
    });
    if (!g.label?.trim()) return;
    const size = titleSizes.get(g.id);
    const inset = th.frameTitleInset;
    const top = box.y + Math.round(inset * 0.6);
    const h = Math.min(size?.h ?? 2 * inset, box.y + box.h - top);
    let title: Rect = { x: box.x, y: top, w: box.w, h };
    if (size) {
      const w = Math.min(box.w, size.w);
      title = RTL_START.test(g.label)
        ? { x: box.x + box.w - w, y: top, w, h }
        : { x: box.x, y: top, w, h };
    }
    if (title.h > 0)
      titles.push({
        kind: 'group',
        id: g.id,
        part: 'frame-title',
        box: title,
        half: 0,
        shape: boxesShape([title]),
      });
  }

  /** The parts of a node; a backdrop's go into `into`, with the frames. */
  function nodeEntries(n: DiagramNode, box: NodeBox, into?: Entry[]): void {
    const shape = n.compartments !== undefined ? 'rect' : n.shape;
    const def = options.shapes.get(shape);
    const sw = n.style?.strokeWidth ?? th.nodeStrokeWidth;
    const half = sw / 2;
    if (def.name === 'fragment') {
      // A fragment, or a highlighted band (a fragment with no operator),
      // covers the messages it spans; only its outline is its own, with
      // the words it draws: its tab, its condition and its sections'.
      const band = !n.label?.trim();
      const outline = borderShape(box, n.style?.radius ?? 0, half);
      const words = band ? [] : fragmentWords(n, box, nodeSizes.get(n.id));
      (band ? bands : nodes).push({
        kind: 'node',
        id: n.id,
        part: band ? 'band' : 'node',
        box: unionAll([grow(box, half), ...words]),
        half,
        shape:
          words.length > 0 ? eitherShape(outline, boxesShape(words)) : outline,
      });
      return;
    }
    if (def.name === 'lifeline') {
      const x = box.x + box.w / 2;
      const y1 = box.y + box.h;
      const length = box.stem ?? n.stem;
      const y2 = length !== undefined ? y1 + length : bottom;
      if (y2 > y1) {
        const d = n.destroyAt !== undefined ? th.destroySize : 0;
        const stem = [
          { x, y: y1 },
          { x, y: y2 },
        ];
        stems.push({
          kind: 'node',
          id: n.id,
          part: 'stem',
          box: { x: x - d - 1, y: y1, w: 2 * d + 2, h: y2 - y1 + d + 1 },
          half: Math.max(th.stemWidth / 2, d),
          shape: lineShape(() => stem),
        });
      }
    }
    // A turned node is hit where its turned outline is; its entry's box
    // is the turned box's bounds.
    const polygons = lazy(() => placedOutline(def, n, box));
    const outline = outlineShape(polygons);
    const named = namedParts(def, n, box);
    const bounds = grow(rotatedBounds(box), half);
    (into ?? nodes).push({
      kind: 'node',
      id: n.id,
      part: 'node',
      box: named ? unionAll([bounds, grow(named.box, half)]) : bounds,
      half,
      shape: named
        ? named.parts.reduce((a, p) => eitherShape(a, p.shape), outline)
        : outline,
      ...(named && { named: named.parts, body: outline }),
      ...(into === frames && { beneath: true }),
    });
  }

  /** The parts of a host's shape that have a name, placed and turned as
   *  the node is, with the box round them; undefined when it has none. A
   *  built-in shape names none, so only a host's is asked. */
  function namedParts(
    def: ShapeDefinition,
    n: DiagramNode,
    box: NodeBox
  ): { parts: NamedPart[]; box: Rect } | undefined {
    if (!def.name.startsWith('custom:') || !def.parts) return undefined;
    let given: ReturnType<NonNullable<ShapeDefinition['parts']>>;
    try {
      given = def.parts(box.w, box.h, n);
    } catch {
      return undefined;
    }
    const parts: NamedPart[] = [];
    const boxes: Rect[] = [];
    for (const part of Array.isArray(given) ? given : []) {
      if (typeof part?.name !== 'string' || part.name === '') continue;
      const d =
        part.type === 'line'
          ? `M${part.x1} ${part.y1}L${part.x2} ${part.y2}`
          : part.type === 'path' && typeof part.d === 'string'
            ? part.d
            : undefined;
      if (d === undefined) continue;
      const placed = placedPath(d, box);
      if (placed.length === 0) continue;
      const filled =
        part.type === 'path' &&
        part.paint !== undefined &&
        part.paint !== 'line' &&
        part.paint !== 'none';
      const lines = placed.map(poly =>
        filled || part.type === 'path' ? [...poly, poly[0] as Point] : poly
      );
      const stroke: Shape = {
        distance: p => {
          if (filled && insideOutline(placed, p)) return 0;
          let best = Number.POSITIVE_INFINITY;
          for (const l of lines) best = Math.min(best, distanceToLine(p, l));
          return best;
        },
        touches: r => lines.some(l => lineTouchesBox(l, r)),
      };
      parts.push({ name: part.name, shape: stroke });
      boxes.push(boundsOf(placed.flat()));
    }
    return parts.length > 0 ? { parts, box: unionAll(boxes) } : undefined;
  }

  function edgeEntries(e: DiagramEdge, path: EdgePath): void {
    const points = cleanPoints(path.points);
    if (points.length < 2) return;
    const routing = routingOf(doc, e);
    const sw = e.style?.strokeWidth ?? th.edgeStrokeWidth;
    const half = sw / 2;
    // The line as the scene draws it: rounded corners and curves included.
    const drawn = lazy(
      () =>
        flattenPath(edgePathData(points, routing, th.edgeCornerRadius))[0] ??
        points
    );
    const pieces = edgePieces(points, routing).map(r =>
      grow(r, half + HEAD_ROOM)
    );
    lines.push({
      kind: 'edge',
      id: e.id,
      part: 'edge',
      box: unionAll(pieces),
      half,
      shape: lineShape(drawn),
      ...(pieces.length > 1 ? { pieces } : {}),
    });
    const rects: Rect[] = [];
    const sized = labelSizes.get(e.id);
    for (const key of ['label', 'fromLabel', 'toLabel'] as const) {
      const placed = path[key];
      const size = sized?.[key];
      if (placed) rects.push(placed);
      else if (size) {
        /* Layout gave no box: the scene puts the middle label on the middle
           of the line and the end labels beside it a little way along from
           each end. */
        const scale = th.arrowScale * Math.max(1, Math.sqrt(sw / 1.6));
        const at =
          key === 'label'
            ? midpoint(points)
            : along(
                key === 'fromLabel' ? points : [...points].reverse(),
                18 * scale
              );
        const side = key === 'label' ? 0 : 1;
        const cx = at.p.x - at.dir.y * side * (size.w / 2 + 4);
        const cy = at.p.y + at.dir.x * side * (size.h / 2 + 4);
        rects.push({
          x: cx - size.w / 2,
          y: cy - size.h / 2,
          w: size.w,
          h: size.h,
        });
      }
    }
    if (rects.length)
      labels.push({
        kind: 'edge',
        id: e.id,
        part: 'edge-label',
        box: unionAll(rects),
        half: 0,
        shape: boxesShape(rects),
      });
  }

  function slack(o: HitOptions | undefined): number {
    return (o?.tolerance ?? 4) / (o?.zoom && o.zoom > 0 ? o.zoom : 1);
  }

  /** Positions of entries under `p`, topmost first. */
  function under(p: Point, o: HitOptions | undefined): number[] {
    const t = slack(o);
    const found = search(p.x - t, p.y - t, p.x + t, p.y + t).reverse();
    const out: number[] = [];
    for (const i of found) {
      const e = entries[i] as Entry;
      if (e.shape.distance(p) <= t + e.half) out.push(i);
    }
    return out;
  }

  /** The entry at `i` as a hit at `p`, with the named part of its shape
   *  the point is on: the topmost the point is on, else, outside the
   *  body, the nearest within the slack `t`. */
  const hitOf = (i: number, p: Point, t: number): Hit => {
    const e = entries[i] as Entry;
    const hit: Hit = { kind: e.kind, id: e.id, part: e.part };
    if (!e.named) return hit;
    let on: string | undefined;
    let near: string | undefined;
    let nearest = Number.POSITIVE_INFINITY;
    for (const part of e.named) {
      const d = part.shape.distance(p) - e.half;
      if (d <= 0) on = part.name;
      else if (d <= t && d < nearest) {
        nearest = d;
        near = part.name;
      }
    }
    const inBody = e.body !== undefined && e.body.distance(p) === 0;
    const name = on ?? (inBody ? undefined : near);
    return name === undefined ? hit : { ...hit, shapePart: name };
  };

  return {
    items: entries.map(({ kind, id, part, box }) => ({ kind, id, part, box })),
    hitTest(point, o) {
      const t = slack(o);
      const p = point;
      const found = search(p.x - t, p.y - t, p.x + t, p.y + t).reverse();
      let near: number | undefined;
      let nearest = Number.POSITIVE_INFINITY;
      for (const i of found) {
        const e = entries[i] as Entry;
        const d = e.shape.distance(p) - e.half;
        if (d <= 0)
          return hitOf(e.beneath && near !== undefined ? near : i, p, t);
        if (d < nearest && d <= t) {
          near = i;
          nearest = d;
        }
      }
      return near === undefined ? undefined : hitOf(near, p, t);
    },
    hitTestAll: (point, o) =>
      under(point, o).map(i => hitOf(i, point, slack(o))),
    inRect(rect, o) {
      const inside = o?.mode === 'inside';
      const found = search(rect.x, rect.y, rect.x + rect.w, rect.y + rect.h);
      // An element is in when one part touches, or (inside) when every
      // part of it lies inside, so all its parts are looked at.
      const verdict = new Map<string, { ref: ElementRef; ok: boolean }>();
      for (const i of found) {
        const e = entries[i] as Entry;
        const k = keyOf(e);
        const ok = inside ? boxInside(e.box, rect) : e.shape.touches(rect);
        const seen = verdict.get(k);
        if (!seen) verdict.set(k, { ref: { kind: e.kind, id: e.id }, ok });
        else seen.ok = inside ? seen.ok && ok : seen.ok || ok;
      }
      if (inside) {
        // A part the search did not find lies outside the rectangle.
        const count = new Map<string, number>();
        for (const i of found) {
          const k = keyOf(entries[i] as Entry);
          count.set(k, (count.get(k) ?? 0) + 1);
        }
        for (const [k, v] of verdict)
          if (v.ok && (count.get(k) ?? 0) !== (partsOf.get(k) ?? 0))
            v.ok = false;
      }
      const out: ElementRef[] = [];
      for (const v of verdict.values()) if (v.ok) out.push(v.ref);
      return out;
    },
    inView(view, margin = 0) {
      return search(
        view.x - margin,
        view.y - margin,
        view.x + view.w + margin,
        view.y + view.h + margin
      );
    },
  };
}
