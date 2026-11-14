/* A document as the router's input, and the router's routes as the
   document's edge paths.

   The router knows boxes, outlines and frames, not documents. Here every
   visible node but a backdrop becomes an obstacle (with its flattened outline when its
   shape is not a plain rectangle), every drawn group a frame, and every
   orthogonal edge between ends that have boxes a request: a side named in
   `fromPort` or `toPort` limits the sides the end may use, a named port of
   the shape fixes the end at that point and direction, waypoints and the
   loop side pass through, and each end keeps a straight run long enough
   for its arrowhead at the edge's stroke. Edges drawn `straight` or
   `curved` are not the router's: the scene draws them through their
   points as a polyline or a curve, so they keep the plain line between
   their ends. Hidden edges, and edges to anything without a box, are left
   out. A backdrop is an end only: edges may end on it and pass over it,
   labels may sit on it, and nothing goes round it.

   Every number that comes back is rounded to 0.01 with the rule text
   measurement and layout use, so routes compare byte for byte in every
   engine. */

import type {
  EdgeLabelSizes,
  EdgePath,
  GroupBox,
  NodeBox,
  Rect,
  Size,
  Sizes,
} from '../geometry/types';
import { backdropIds } from '../model/backdrop';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  Id,
  Point,
} from '../model/types';
import type {
  EdgeEnd,
  EdgeRequest,
  Frame,
  LabelSlot,
  Obstacle,
  RoutedEdge,
  RouteInput,
  RouterOptions,
} from '../router';
import { distanceToOutline, type OutlinePolygon } from '../shapes/outline';
import { type ShapeRegistry, shapeRegistry } from '../shapes/registry';
import { roundPx } from '../text/rules';
import { clearDocOfFrames, type Slide } from './clear-frames';
import { clipEnds, type OutlineOf, outlinesFor } from './clip-ends';
import { placeEndLabels } from './end-labels';
import { type EndPoint, fixedEnd } from './end-point';
import {
  CORNER_RADIUS,
  DEFAULT_STROKE,
  headRun,
  headsOf,
  headWidth,
  isSide,
} from './ends';
import { type LabelPlan, placeLabels } from './labels';
import { plainEdge } from './plain-route';
import { routingOf } from './routing-of';

export { routingOf };

/** The boxes of a document's visible parts: a `Geometry`'s nodes and
 *  groups, or boxes made from the document's own positions. */
export interface RoutingBoxes {
  /** Every visible node. */
  nodes: readonly NodeBox[];
  /** Group frames: every drawn group, and any group not drawn that an
   *  edge ends at. Groups that are not drawn are only edge ends. */
  groups: readonly GroupBox[];
}

/** The sizes routing reads: the edge labels, and the frame titles labels
 *  keep clear of. */
export type RoutingSizes = Pick<Sizes, 'edgeLabels' | 'groupTitles'>;

/** Options for routing a document. All optional. */
export interface RoutingOptions {
  /** Where node shapes are looked up. Absent: the built-ins. */
  shapes?: ShapeRegistry;
  /** Tuning passed to the router. Absent: its defaults, with the corner
   *  radius the scene draws. */
  router?: RouterOptions;
  /** Slide stretches of the routes that run along a frame's border clear
   *  of it, where that changes nothing else. Layout asks
   *  for it on a fresh layout, whose frames are fitted round their members
   *  and leave no room for a route between them and the border. */
  clearFrames?: boolean;
}

/** The run kept at an end with no head: a corner and a little air, the
 *  same as the router's own clearance. */
const BARE_RUN = 12;
/** How far off its outline an end may come back before it is moved. */
const OUTLINE_SLACK = 0.25;

/** A label slot moved with the stretch it lies on, if that was slid. */
function slidSlot(slot: LabelSlot, slides: readonly Slide[]): LabelSlot {
  for (const s of slides) {
    const k = s.horizontal ? 'y' : 'x';
    const v = s.horizontal ? 'x' : 'y';
    const on = (p: Point) =>
      Math.abs(p[k] - s.from) < 0.02 &&
      p[v] >= s.lo - 0.02 &&
      p[v] <= s.hi + 0.02;
    if (on(slot.a) && on(slot.b))
      return { a: { ...slot.a, [k]: s.to }, b: { ...slot.b, [k]: s.to } };
  }
  return slot;
}

function round(v: number): number {
  return roundPx(v) + 0;
}

function roundPoint(p: Point): Point {
  return { x: round(p.x), y: round(p.y) };
}

/** Whether an outline is just its box, which the router assumes anyway. */
function isBox(polys: OutlinePolygon[], box: Rect): boolean {
  if (polys.length !== 1) return false;
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  return (polys[0] as OutlinePolygon).every(
    p =>
      (near(p.x, box.x) || near(p.x, box.x + box.w)) &&
      (near(p.y, box.y) || near(p.y, box.y + box.h))
  );
}

/** For every node and group inside a collapsed group, the outermost
 *  collapsed group round it. */
export function foldsOf(doc: DiagramDoc): Map<Id, Id> {
  const groups = new Map((doc.groups ?? []).map(g => [g.id, g]));
  const out = new Map<Id, Id>();
  if (!(doc.groups ?? []).some(g => g.collapsed)) return out;
  const outer = (start: Id | undefined): Id | undefined => {
    let found: Id | undefined;
    const seen = new Set<Id>();
    for (let id = start; id !== undefined && !seen.has(id); ) {
      seen.add(id);
      const g = groups.get(id);
      if (!g) break;
      if (g.collapsed) found = g.id;
      id = g.group;
    }
    return found;
  };
  for (const n of doc.nodes) {
    const f = outer(n.group);
    if (f !== undefined) out.set(n.id, f);
  }
  for (const g of groups.values()) {
    const f = outer(g.group);
    if (f !== undefined) out.set(g.id, f);
  }
  return out;
}

/** An edge with an end moved to the collapsed group it folds into; a
 *  port and a place mean nothing on that box, so they go. */
function folded(e: DiagramEdge, from: Id, to: Id): DiagramEdge {
  const out: DiagramEdge = { ...e, from, to };
  if (from !== e.from) {
    delete out.fromPort;
    delete out.fromAt;
  }
  if (to !== e.to) {
    delete out.toPort;
    delete out.toAt;
  }
  return out;
}

/**
 * A document read for routing: its boxes, its edges sorted into the
 * router's and the plain ones, and everything needed to turn routes back
 * into edge paths. Made once; the editing router keeps one for its life.
 */
export class DocRouting {
  readonly doc: DiagramDoc;
  readonly shapes: ShapeRegistry;
  /** Node and group boxes by id. */
  readonly boxes: Map<Id, Rect>;
  /** The boxes in the way: every drawn node but the backdrops, and
   *  collapsed frames. */
  readonly nodes: NodeBox[];
  /** Backdrops: ends only, never in the way. */
  readonly backdrops: ReadonlySet<Id>;
  /** Drawn frames, in the order given. */
  readonly frames: GroupBox[];
  /** The edges drawn, in document order. */
  readonly edges: DiagramEdge[];
  /** Which of `edges` the router routes. */
  readonly routed: Set<Id>;
  readonly labels: Map<Id, EdgeLabelSizes>;
  readonly titles: Map<Id, Size>;
  readonly options: RouterOptions;
  private readonly nodeById: Map<Id, DiagramNode>;
  private readonly outlineOf: OutlineOf;
  private readonly vertical: boolean;
  private readonly clearFrames: boolean;

  constructor(
    doc: DiagramDoc,
    boxes: RoutingBoxes,
    sizes: RoutingSizes,
    options: RoutingOptions = {}
  ) {
    this.doc = doc;
    this.clearFrames = options.clearFrames === true;
    this.shapes = options.shapes ?? shapeRegistry();
    this.options = { cornerRadius: CORNER_RADIUS, ...options.router };
    this.nodeById = new Map(
      doc.nodes.filter(n => !n.hidden).map(n => [n.id, n])
    );
    this.outlineOf = outlinesFor(this.nodeById, this.shapes);
    this.vertical = doc.direction !== 'LR' && doc.direction !== 'RL';
    // What a collapsed frame holds is not drawn: an end inside one is
    // routed to the frame's box, which stands in the way as a node does,
    // and an edge with both ends folded into the same box is not drawn.
    const fold = foldsOf(doc);
    const collapsed = new Set(fold.values());
    // A backdrop has a box, so an edge may end on it, but it is not in
    // the way of anything.
    this.backdrops = backdropIds(doc);
    const placed = boxes.nodes
      .filter(n => !fold.has(n.id))
      .map(n => ({ ...n }));
    this.boxes = new Map<Id, Rect>();
    for (const n of placed) this.boxes.set(n.id, n);
    this.nodes =
      this.backdrops.size === 0
        ? placed
        : placed.filter(n => !this.backdrops.has(n.id));
    const drawn = new Set(
      (doc.groups ?? [])
        .filter(
          g => g.frame !== false && !g.hidden && !g.collapsed && !fold.has(g.id)
        )
        .map(g => g.id)
    );
    this.frames = [];
    for (const g of boxes.groups) {
      if (fold.has(g.id)) continue;
      const box = { ...g };
      this.boxes.set(g.id, box);
      if (drawn.has(g.id)) this.frames.push(box);
      else if (collapsed.has(g.id)) this.nodes.push(box);
    }
    this.edges = [];
    for (const e of doc.edges) {
      if (e.hidden || e.variant === 'message') continue;
      const from = fold.get(e.from);
      const to = fold.get(e.to);
      const edge: DiagramEdge =
        from === undefined && to === undefined
          ? e
          : folded(e, from ?? e.from, to ?? e.to);
      if (edge.from === edge.to && e.from !== e.to) continue;
      if (this.boxes.has(edge.from) && this.boxes.has(edge.to))
        this.edges.push(edge);
    }
    this.routed = new Set(
      this.edges.filter(e => routingOf(doc, e) === 'orthogonal').map(e => e.id)
    );
    const shown = new Set(this.edges.map(e => e.id));
    this.labels = new Map(
      sizes.edgeLabels.filter(l => shown.has(l.id)).map(l => [l.id, l])
    );
    this.titles = new Map();
    for (const t of sizes.groupTitles)
      if (drawn.has(t.id) && t.w > 0 && t.h > 0)
        this.titles.set(t.id, { w: t.w, h: t.h });
  }

  /** The router's obstacle for a node at `box`. */
  obstacle(id: Id, box: Rect): Obstacle {
    const o: Obstacle = { id, x: box.x, y: box.y, w: box.w, h: box.h };
    const polys = this.outlineOf(id, box);
    if (polys && !isBox(polys, box))
      o.outline = polys.map(poly => poly.map(p => ({ x: p.x, y: p.y })));
    return o;
  }

  /** The router's frames: the drawn ones, and the boxes of undrawn groups
   *  that edges end at, which the router needs as ends. */
  routerFrames(): Frame[] {
    const out: Frame[] = this.frames.map(f => ({
      id: f.id,
      x: f.x,
      y: f.y,
      w: f.w,
      h: f.h,
    }));
    const have = new Set(out.map(f => f.id));
    for (const e of this.edges) {
      if (!this.routed.has(e.id)) continue;
      for (const id of [e.from, e.to]) {
        if (have.has(id) || this.nodeById.has(id)) continue;
        const box = this.boxes.get(id) as Rect;
        out.push({ id, x: box.x, y: box.y, w: box.w, h: box.h });
        have.add(id);
      }
    }
    return out;
  }

  /** Where an end of `e` on a node is fixed, by the one rule every
   *  drawer uses (`fixedEnd`), or undefined when it is not. */
  fixed(e: DiagramEdge, end: 'from' | 'to'): EndPoint | undefined {
    const id = end === 'from' ? e.from : e.to;
    const node = this.nodeById.get(id);
    const box = node && this.boxes.get(id);
    if (!box) return undefined;
    return fixedEnd(
      this.shapes,
      node,
      box,
      end === 'from' ? e.fromPort : e.toPort,
      end === 'from' ? e.fromAt : e.toAt,
      this.outlineOf(id, box)
    );
  }

  /** One end of an edge as the router reads it: a fixed end at its point,
   *  a side with no place wishing the middle of that side, shared with the
   *  other ends there. */
  private end(
    e: DiagramEdge,
    which: 'from' | 'to',
    run: number,
    width: number | undefined
  ): EdgeEnd {
    const id = which === 'from' ? e.from : e.to;
    const port = which === 'from' ? e.fromPort : e.toPort;
    const end: EdgeEnd = { id, run };
    if (width !== undefined) end.width = width;
    // Ports are ignored on an end at a group.
    if (!this.nodeById.has(id) || port === undefined) return end;
    const fixed = this.fixed(e, which);
    if (fixed) {
      end.port = { x: fixed.x, y: fixed.y };
      end.sides = [fixed.side];
    } else if (isSide(port)) {
      end.sides = [port];
      end.middle = true;
    }
    return end;
  }

  /** The router's request for one of its edges. */
  request(e: DiagramEdge): EdgeRequest {
    const heads = headsOf(e);
    const stroke = e.style?.strokeWidth ?? DEFAULT_STROKE;
    const req: EdgeRequest = {
      id: e.id,
      from: this.end(
        e,
        'from',
        headRun(heads.from, stroke) ?? BARE_RUN,
        headWidth(heads.from, stroke)
      ),
      to: this.end(
        e,
        'to',
        headRun(heads.to, stroke) ?? BARE_RUN,
        headWidth(heads.to, stroke)
      ),
    };
    if (e.waypoints && e.waypoints.length > 0)
      req.waypoints = e.waypoints.map(p => ({ x: p.x, y: p.y }));
    if (e.loopSide) req.loopSide = e.loopSide;
    const label = this.labels.get(e.id)?.label;
    if (label) req.label = { w: label.w, h: label.h };
    return req;
  }

  /** The backdrops edges the router routes end at, as ends only. */
  routerTargets(): Frame[] {
    const out: Frame[] = [];
    if (this.backdrops.size === 0) return out;
    const have = new Set<Id>();
    for (const e of this.edges) {
      if (!this.routed.has(e.id)) continue;
      for (const id of [e.from, e.to]) {
        if (have.has(id) || !this.backdrops.has(id)) continue;
        const box = this.boxes.get(id) as Rect;
        out.push({ id, x: box.x, y: box.y, w: box.w, h: box.h });
        have.add(id);
      }
    }
    return out;
  }

  /** Everything the router needs to route this document's edges. */
  input(): RouteInput {
    const targets = this.routerTargets();
    return {
      obstacles: this.nodes.map(n => this.obstacle(n.id, n)),
      frames: this.routerFrames(),
      ...(targets.length > 0 && { targets }),
      edges: this.edges
        .filter(e => this.routed.has(e.id))
        .map(e => this.request(e)),
    };
  }

  /** The plain line of an edge the router does not route. */
  plain(e: DiagramEdge): EdgePath | undefined {
    const path = plainEdge(
      e,
      this.boxes,
      this.nodeById,
      this.shapes,
      this.vertical,
      this.labels.get(e.id),
      this.nodes,
      this.outlineOf
    );
    if (path) path.points = path.points.map(roundPoint);
    return path;
  }

  /** The route with any end that missed its node's outline moved onto it
   *  along its last stretch. The router means every end to lie on the
   *  outline, and nearly all do; a few ends on shapes made of several
   *  parts, and some self-loops, come back a few units off it. */
  private onOutlines(points: Point[], e: DiagramEdge): Point[] {
    const off = (id: Id, p: Point): OutlinePolygon[] | undefined => {
      const box = this.nodeById.has(id) ? this.boxes.get(id) : undefined;
      const polys = box && this.outlineOf(id, box);
      return polys && distanceToOutline(polys, p) > OUTLINE_SLACK
        ? polys
        : undefined;
    };
    if (points.length < 2) return points;
    const from = off(e.from, points[0] as Point);
    const to = off(e.to, points[points.length - 1] as Point);
    return from || to ? clipEnds(points, from, to) : points;
  }

  /** A routed edge as a path, with its end labels; the middle label is
   *  placed with every other label afterwards. */
  path(r: RoutedEdge, edge: DiagramEdge): EdgePath {
    const path: EdgePath = {
      id: r.id,
      points: this.onOutlines(r.points, edge).map(roundPoint),
    };
    placeEndLabels(path, this.labels.get(r.id), this.nodes);
    return path;
  }

  /** The middle labels of `paths`, placed clear of every node, frame
   *  border and title, and of `taken`. */
  placeLabels(
    paths: EdgePath[],
    slots: Map<Id, LabelSlot[]>,
    only?: ReadonlySet<Id>,
    taken: readonly Rect[] = [],
    onLine = false,
    keep?: ReadonlyMap<Id, Point>
  ): void {
    const middle = new Map<Id, Size>();
    for (const [id, l] of this.labels) if (l.label) middle.set(id, l.label);
    const roundedSlots = new Map<Id, { a: Point; b: Point }[]>();
    for (const [id, list] of slots)
      roundedSlots.set(
        id,
        list.map(s => ({ a: roundPoint(s.a), b: roundPoint(s.b) }))
      );
    const plan: LabelPlan = {
      edges: this.edges,
      nodes: [...this.nodeById.values()],
      labels: middle,
      titles: this.titles,
      slots: roundedSlots,
      ...(only ? { only } : {}),
      onLine,
      ...(keep ? { keep } : {}),
    };
    placeLabels(
      { nodes: this.nodes, groups: this.frames, edges: paths },
      plan,
      taken
    );
    for (const p of paths) {
      if (only && !only.has(p.id)) continue;
      for (const k of ['label', 'fromLabel', 'toLabel'] as const) {
        const r = p[k];
        if (r)
          p[k] = { x: round(r.x), y: round(r.y), w: round(r.w), h: round(r.h) };
      }
    }
  }

  /** Every drawn edge as a path, from the router's routes for its edges
   *  and the plain line for the rest, labels placed, in document order. */
  read(routes: readonly RoutedEdge[]): EdgePath[] {
    const byId = new Map(routes.map(r => [r.id, r]));
    const slots = new Map<Id, LabelSlot[]>();
    const paths: EdgePath[] = [];
    for (const e of this.edges) {
      const r = byId.get(e.id);
      if (r) {
        paths.push(this.path(r, e));
        if (r.slots) slots.set(e.id, r.slots);
        continue;
      }
      const plain = this.plain(e);
      if (plain) paths.push(plain);
    }
    if (this.clearFrames) {
      const groups: GroupBox[] = [];
      for (const [id, b] of this.boxes)
        if (!this.nodeById.has(id)) groups.push({ id, ...b });
      const slid = clearDocOfFrames(
        this.doc,
        { nodes: this.nodes, groups: this.frames, edges: paths },
        groups,
        (id, p) => {
          const box = this.boxes.get(id);
          const polys = box && this.outlineOf(id, box);
          return !!polys && distanceToOutline(polys, p) <= OUTLINE_SLACK;
        }
      );
      // A label slot on a stretch that was slid goes with it; a route that
      // lost a step has none left.
      for (const id of slid.reshaped) slots.delete(id);
      for (const [id, list] of slid.slides) {
        const own = slots.get(id);
        if (own)
          slots.set(
            id,
            own.map(slot => slidSlot(slot, list))
          );
      }
    }
    this.placeLabels(paths, slots);
    return paths;
  }
}

/**
 * Routes already drawn over placed boxes, slid off the borders of the
 * drawn frames where that changes nothing else (`clearOfFrames`), in
 * place. Layout runs it on ELK's routes of a fresh layout, whose frames
 * are fitted round their members after ELK drew them. `groups` are the
 * boxes of every group an edge may end on.
 * @internal
 */
export function keepOffFrames(
  doc: DiagramDoc,
  g: {
    nodes: readonly NodeBox[];
    groups: readonly GroupBox[];
    edges: EdgePath[];
  },
  groups: readonly GroupBox[],
  shapes: ShapeRegistry = shapeRegistry()
): void {
  const nodeById = new Map(doc.nodes.map(n => [n.id, n]));
  const outlineOf = outlinesFor(nodeById, shapes);
  const boxes = new Map(g.nodes.map(n => [n.id, n]));
  clearDocOfFrames(doc, g, groups, (id, p) => {
    const box = boxes.get(id);
    const polys = box && outlineOf(id, box);
    return !!polys && distanceToOutline(polys, p) <= OUTLINE_SLACK;
  });
}
