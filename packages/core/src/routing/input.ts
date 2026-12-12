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

   A turned node is read by its bounds: the page-aligned box its turned
   box fits in is its box for everything routing does, the obstacle
   included, and its outline is the turned outline. The box before turning
   is kept beside it, for the outline alone.

   Every number that comes back is rounded to 0.01 with the rule text
   measurement and layout use, so routes compare byte for byte in every
   engine. */

import {
  facingSide,
  isTurned,
  normalAngle,
  rotatedBounds,
  sameBox,
} from '../geometry/angle';
import { type Flips, isFlipped, mirrorSide, sameFlips } from '../geometry/flip';
import { framePaddings } from '../geometry/frame-room';
import type {
  EdgeLabelSizes,
  EdgePath,
  GroupBox,
  NodeBox,
  Rect,
  Size,
  Sizes,
} from '../geometry/types';
import type { Kind } from '../kinds/kind';
import { backdropIds } from '../model/backdrop';
import { END_FIELDS, ENDS, type EndName, endOf } from '../model/ends';
import { laidOutAs } from '../model/layout-of';
import { regionsOf } from '../model/region';
import { innerDoc } from '../model/region-doc';
import { docTree, isRadialDoc } from '../model/tree-doc';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  Id,
  Padding,
  Point,
} from '../model/types';
import type { DefaultLayout } from '../parts/layouts';
import {
  type EdgeEnd,
  type EdgeRequest,
  type Frame,
  type LabelSlot,
  type Obstacle,
  ROUTER_DEFAULTS,
  type RoutedEdge,
  type RouteInput,
  type RouterOptions,
} from '../router';
import { registryOf } from '../shapes/given';
import { DEFAULT_STROKE, headsOf, headWidth } from '../shapes/heads';
import { distanceToOutline, type OutlinePolygon } from '../shapes/outline';
import { type ShapeRegistry, shapeRegistry } from '../shapes/registry';
import type { ShapeDefinition } from '../shapes/types';
import { roundPx } from '../text/rules';
import { type Branch, branchBetween, trimInside } from './branch';
import { busesOf, busRuns, type EdgeBuses } from './bus';
import { type Cleared, clearDocOfFrames, type Slide } from './clear-frames';
import { clipEnds, type OutlineOf, outlinesFor } from './clip-ends';
import { placeEndLabels } from './end-labels';
import {
  anyBarEnd,
  type BarEnds,
  barEnds,
  type EndPoint,
  type EndSpec,
  endSpec,
  turnedEnds,
} from './end-point';
import { BARE_RUN, headRun } from './ends';
import { foldsOf } from './folds';
import { type LabelPlan, placeLabels } from './labels';
import { type PlainPlaces, plainEdge, plainPlaces } from './plain-route';
import { routingOf } from './routing-of';

export { foldsOf, routingOf };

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
 *  keep clear of with the theme's room for frames. */
export type RoutingSizes = Pick<Sizes, 'edgeLabels' | 'groupTitles'> &
  Partial<Pick<Sizes, 'nodes' | 'framePadding'>>;

/** Options for routing a document. All optional. */
export interface RoutingOptions {
  /** Where node shapes are looked up: a registry from `shapeRegistry`, or
   *  the host's list of definitions, made into one (once per array).
   *  Absent: the built-ins. A list that cannot be used throws a
   *  `DefinitionsError`. */
  shapes?: ShapeRegistry | readonly ShapeDefinition[] | undefined;
  /** Tuning passed to the router. Absent: its defaults, with the corner
   *  radius the scene draws. */
  router?: RouterOptions;
  /** Slide stretches of the routes that run along a frame's border clear
   *  of it, where that changes nothing else. Layout asks
   *  for it on a fresh layout, whose frames are fitted round their members
   *  and leave no room for a route between them and the border. */
  clearFrames?: boolean;
  /** The layout of a document that names none; see
   *  `DrawingOptions.defaultLayout`. Give every step the same. */
  defaultLayout?: DefaultLayout | undefined;
  /** The host's own kinds; see `DrawingOptions.kinds`. Give every step
   *  the same. */
  kinds?: readonly Kind[] | undefined;
}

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

/** Rounded points without the stretches the rounding closed: a repeated
 *  point is dropped, and where that leaves the line running on in one
 *  direction, the corner between. Nothing else is touched, so a route
 *  kept as drawn stays as it was. */
function joinRounded(points: Point[]): Point[] {
  const out: Point[] = [];
  let joined = -1;
  for (const p of points) {
    const n = out.length;
    const b = out[n - 1];
    if (b && b.x === p.x && b.y === p.y) {
      joined = n - 1;
      continue;
    }
    const a = out[n - 2];
    if (
      joined === n - 1 &&
      a &&
      b &&
      ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y)) &&
      (b.x - a.x) * (p.x - b.x) + (b.y - a.y) * (p.y - b.y) > 0
    )
      out[n - 1] = p;
    else out.push(p);
  }
  return out;
}

/** A node's box as routing reads it: a copy of the box, or, for a turned
 *  node, of its bounds, with no angle. */
function boundsOf(n: NodeBox): NodeBox {
  const b = rotatedBounds(n);
  if (b === n) return { ...n };
  const { angle: _angle, ...plain } = n;
  return { ...plain, x: b.x, y: b.y, w: b.w, h: b.h };
}

/** Whether two readings of a node or group's box draw it the same, its
 *  flips with it; false when either is missing. */
export function sameDrawn(
  a: (Rect & { angle?: number } & Flips) | undefined,
  b: (Rect & { angle?: number } & Flips) | undefined
): boolean {
  return !!a && !!b && sameBox(a, b) && sameFlips(a, b);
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

/** An edge with an end moved to the collapsed group it folds into; a
 *  port and a place mean nothing on that box, so they go. */
function folded(e: DiagramEdge, from: Id, to: Id): DiagramEdge {
  const out: DiagramEdge = { ...e, from, to };
  for (const which of ENDS)
    if (out[which] !== e[which]) {
      delete out[END_FIELDS[which].port];
      delete out[END_FIELDS[which].at];
    }
  return out;
}

/** What placing labels again asks beyond the paths and slots: the plan's
 *  choices (see `LabelPlan`), and the boxes already taken by labels that
 *  are not placed again. */
export interface LabelOptions
  extends Pick<LabelPlan, 'only' | 'onLine' | 'keep' | 'keepOnLine'> {
  taken?: readonly Rect[];
}

/** The ends on bars of a document with no bar. */
const NO_BAR_ENDS: BarEnds = new Map();

function samePoint(a: EndPoint | undefined, b: EndPoint | undefined): boolean {
  if (!a || !b) return a === b;
  return a.x === b.x && a.y === b.y && a.side === b.side;
}

/**
 * A document read for routing: its boxes, its edges sorted into the
 * router's and the plain ones, and everything needed to turn routes back
 * into edge paths. Made once; the editing router keeps one for its life.
 */
export class DocRouting {
  readonly doc: DiagramDoc;
  readonly shapes: ShapeRegistry;
  /** Node and group boxes by id. A turned node's box is its bounds. */
  readonly boxes: Map<Id, Rect>;
  /** The boxes in the way: every drawn node but the backdrops, and
   *  collapsed frames, a turned node by its bounds. */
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
  /** The padding each frame is fitted with, own or the theme's. */
  readonly padding: Map<Id, number | Padding>;
  readonly options: RouterOptions;
  /** The buses the ends of each line ride (`busesOf`). */
  readonly buses: Map<Id, EdgeBuses>;
  private readonly nodeById: Map<Id, DiagramNode>;
  /** A mind map's curved branches, by line, drawn as the radial layout
   *  draws them. */
  private readonly branches: Map<Id, Branch>;
  /** Each node's own box, before turning, with its angle: read only to
   *  place its outline, and to tell whether it changed. */
  private readonly own: Map<Id, NodeBox>;
  private readonly outlineOf: OutlineOf;
  private readonly vertical: boolean;
  private readonly clearFrames: boolean;

  constructor(
    doc: DiagramDoc,
    boxes: RoutingBoxes,
    sizes: RoutingSizes,
    options: RoutingOptions = {}
  ) {
    doc = laidOutAs(doc, options);
    this.doc = doc;
    this.clearFrames = options.clearFrames === true;
    this.shapes = registryOf(options.shapes);
    this.options = {
      cornerRadius: ROUTER_DEFAULTS.cornerRadius,
      ...options.router,
    };
    this.nodeById = new Map(
      doc.nodes.filter(n => !n.hidden).map(n => [n.id, n])
    );
    // The outline of a node is placed on its own box, turned with it,
    // whatever box it is asked for at.
    const outlines = outlinesFor(this.nodeById, this.shapes);
    this.outlineOf = (id, box) => outlines(id, this.own.get(id) ?? box);
    this.vertical = doc.direction !== 'LR' && doc.direction !== 'RL';
    this.branches = branchesOf(doc, sizes);
    // What a collapsed frame holds is not drawn: an end inside one is
    // routed to the frame's box, which stands in the way as a node does,
    // and an edge with both ends folded into the same box is not drawn.
    const fold = foldsOf(doc);
    const collapsed = new Set(fold.values());
    // A backdrop has a box, so an edge may end on it, but it is not in
    // the way of anything.
    this.backdrops = backdropIds(doc);
    const kept = boxes.nodes.filter(n => !fold.has(n.id));
    this.own = new Map(kept.map(n => [n.id, { ...n }]));
    this.mirrored = kept.some(isFlipped);
    const placed = kept.map(boundsOf);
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
    this.buses = busesOf(doc, this.shapes, fold);
    this.routed = new Set(
      this.edges.filter(e => routingOf(doc, e) === 'orthogonal').map(e => e.id)
    );
    const shown = new Set(this.edges.map(e => e.id));
    this.labels = new Map(
      sizes.edgeLabels.filter(l => shown.has(l.id)).map(l => [l.id, l])
    );
    this.padding = framePaddings(doc.groups ?? [], sizes.framePadding);
    this.titles = new Map();
    for (const t of sizes.groupTitles)
      if (drawn.has(t.id) && t.w > 0 && t.h > 0)
        this.titles.set(t.id, { w: t.w, h: t.h });
  }

  /** The box before turning, with its angle, of node `id`, for telling
   *  whether it changed; undefined for anything that is not a node. */
  ownBox(id: Id): NodeBox | undefined {
    return this.own.get(id);
  }

  /**
   * Moves, resizes, turns or mirrors node or group `c.id` in place: its
   * box takes `c`'s place, its size where given and, for a node, its angle
   * and flips where given, absent keeping the ones it had. Gives back the
   * box routing now reads (a turned node's bounds), or undefined for an
   * id with no box. Call `boxesChanged` once the boxes are all placed.
   */
  place(c: {
    id: Id;
    x: number;
    y: number;
    w?: number;
    h?: number;
    angle?: number;
    flipX?: boolean;
    flipY?: boolean;
  }): Rect | undefined {
    const box = this.boxes.get(c.id);
    if (!box) return undefined;
    const own = this.own.get(c.id);
    const at = own ?? box;
    at.x = c.x;
    at.y = c.y;
    if (c.w !== undefined) at.w = c.w;
    if (c.h !== undefined) at.h = c.h;
    if (!own) return box;
    if (c.angle !== undefined) {
      const angle = normalAngle(c.angle);
      if (angle === 0) delete own.angle;
      else own.angle = angle;
    }
    for (const k of ['flipX', 'flipY'] as const)
      if (c[k] === true) own[k] = true;
      else if (c[k] === false) delete own[k];
    // Ends on the content's sides move with a mirror as they do with a
    // turn: an unturned mirrored box is read as one too.
    if (c.flipX !== undefined || c.flipY !== undefined || isFlipped(own))
      this.mirrored = true;
    const b = rotatedBounds(own);
    box.x = b.x;
    box.y = b.y;
    box.w = b.w;
    box.h = b.h;
    return box;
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

  /** How end `which` of `e` meets its node, by the one reading every
   *  drawer takes (`endSpec`), on a node's own box, which a turned node's
   *  sides and ports turn with. An end at a group is free: ports are
   *  ignored there. */
  spec(e: DiagramEdge, which: EndName): EndSpec {
    const { id } = endOf(e, which);
    const box = this.own.get(id) ?? this.boxes.get(id);
    return endSpec(
      e,
      which,
      this.shapes,
      this.nodeById,
      box,
      () => box && this.outlineOf(id, box),
      this.bars(),
      this.doc.direction
    );
  }

  /** Where the ends on bars and turned nodes sit for the boxes as they
   *  are now. */
  private barPlaced: BarEnds | undefined;

  /** Where the ends of every edge drawn on a bar sit (`barEnds`), and the
   *  ends on turned nodes that name a side or a port (`turnedEnds`),
   *  worked out once for the boxes as they are, until `boxesChanged`. */
  bars(): BarEnds {
    if (this.barPlaced) return this.barPlaced;
    const bars = anyBarEnd(this.edges, this.nodeById)
      ? barEnds(
          this.edges,
          this.boxes,
          this.nodeById,
          this.outlineOf,
          this.doc.direction
        )
      : NO_BAR_ENDS;
    const turned = this.anyTurned()
      ? turnedEnds(
          this.edges,
          this.boxes,
          this.own,
          this.nodeById,
          this.shapes,
          this.buses
        )
      : NO_BAR_ENDS;
    if (turned.size === 0) this.barPlaced = bars;
    else if (bars.size === 0) this.barPlaced = turned;
    else {
      const both = new Map(bars);
      for (const [id, ends] of turned)
        both.set(id, { ...both.get(id), ...ends });
      this.barPlaced = both;
    }
    return this.barPlaced;
  }

  /** Whether any node is turned. */
  private anyTurned(): boolean {
    for (const b of this.own.values()) if (isTurned(b)) return true;
    return false;
  }

  /** Whether a node was ever mirrored in this routing, whose plain lines'
   *  places are then worked out again with the rest. */
  private mirrored = false;

  /** Says that boxes were moved, resized, turned or mirrored in place, so
   *  the ends on bars and turned nodes are worked out again. */
  boxesChanged(): void {
    if (this.barPlaced === NO_BAR_ENDS && !this.anyTurned() && !this.mirrored)
      return;
    this.barPlaced = undefined;
    // The plain lines' places hold the ends on bars too.
    this.plainPlaced = undefined;
  }

  /** The edges with an end on a bar whose place there differs between
   *  `was` and the places worked out now. */
  barMoves(was: BarEnds): Id[] {
    const now = this.bars();
    const out: Id[] = [];
    if (was.size === 0 && now.size === 0) return out;
    for (const e of this.edges) {
      const a = was.get(e.id);
      const b = now.get(e.id);
      if (!a && !b) continue;
      if (!samePoint(a?.from, b?.from) || !samePoint(a?.to, b?.to))
        out.push(e.id);
    }
    return out;
  }

  /** One end of an edge as the router reads it: a fixed end at its point,
   *  a side with no place wishing the middle of that side, shared with the
   *  other ends there. */
  private end(
    e: DiagramEdge,
    which: EndName,
    run: number,
    width: number | undefined
  ): EdgeEnd {
    const end: EdgeEnd = { id: endOf(e, which).id, run };
    if (width !== undefined) end.width = width;
    const bus = this.buses.get(e.id)?.[which];
    if (bus !== undefined) end.bus = bus;
    const spec = this.spec(e, which);
    if (spec.kind === 'fixed') {
      end.port = { x: spec.point.x, y: spec.point.y };
      end.sides = [spec.point.side];
    } else if (spec.kind === 'middle') {
      end.sides = [spec.side];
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
    // A loop's side is its node's own, and is mirrored and turns with it.
    if (e.loopSide) {
      const own = this.own.get(e.from);
      req.loopSide = facingSide(
        own ? mirrorSide(e.loopSide, own) : e.loopSide,
        own?.angle
      );
    }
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

  /** Where the ends of the plain lines on named sides sit, worked out
   *  once. */
  private plainPlaced: PlainPlaces | undefined;

  /** The plain line of an edge the router does not route. */
  plain(e: DiagramEdge): EdgePath | undefined {
    const branch = this.branch(e);
    if (branch) return branch;
    this.plainPlaced ??= plainPlaces(
      this.doc,
      this.edges.filter(x => !this.routed.has(x.id)),
      this.boxes,
      this.nodeById,
      this.shapes,
      this.outlineOf,
      this.bars()
    );
    const path = plainEdge(
      e,
      this.boxes,
      this.nodeById,
      this.shapes,
      this.vertical,
      this.labels.get(e.id),
      this.nodes,
      this.outlineOf,
      this.plainPlaced,
      id => this.own.get(id),
      {
        ends: this.buses.get(e.id) ?? {},
        curved: routingOf(this.doc, e) === 'curved',
      }
    );
    if (path) {
      path.points = path.points.map(roundPoint);
      this.countDashes(path, e);
    }
    return path;
  }

  /** Counts the dashes of a dashed line from its `to` end when only that
   *  end is merged (`EdgePath.dashFrom`). */
  private countDashes(path: EdgePath, e: DiagramEdge): void {
    const buses = this.buses.get(e.id);
    if (e.dash === true && buses?.to !== undefined && buses.from === undefined)
      path.dashFrom = 'to';
  }

  /** A mind map's branch that names no end and no bend, drawn as the
   *  radial layout draws it, so a map drawn from its places looks as it
   *  did when laid out; undefined for any other line. */
  private branch(e: DiagramEdge): EdgePath | undefined {
    const b = this.branches.get(e.id);
    if (
      !b ||
      e.waypoints?.length ||
      e.fromPort !== undefined ||
      e.toPort !== undefined ||
      e.fromAt !== undefined ||
      e.toAt !== undefined
    )
      return undefined;
    const from = this.boxes.get(e.from);
    const to = this.boxes.get(e.to);
    if (!from || !to) return undefined;
    const fromOutline = this.outlineOf(e.from, from);
    const toOutline = this.outlineOf(e.to, to);
    const points = clipEnds(
      trimInside(
        branchBetween(from, to, b.fromRoot, b.underline),
        fromOutline,
        toOutline
      ),
      fromOutline,
      toOutline
    );
    const path: EdgePath = { id: e.id, points: points.map(roundPoint) };
    placeEndLabels(path, this.labels.get(e.id), this.nodes);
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
    // A jog smaller than the rounding, as between two fixed ends whose
    // places are written to four digits, is no stretch once rounded.
    const path: EdgePath = {
      id: r.id,
      points: joinRounded(this.onOutlines(r.points, edge).map(roundPoint)),
    };
    placeEndLabels(path, this.labels.get(r.id), this.nodes);
    this.countDashes(path, edge);
    return path;
  }

  /** The middle labels of `paths`, placed clear of every node, frame
   *  border and title, and of `options.taken`. */
  placeLabels(
    paths: EdgePath[],
    slots: Map<Id, LabelSlot[]>,
    options: LabelOptions = {}
  ): void {
    const { only, taken = [], onLine = false, keep, keepOnLine } = options;
    const middle = new Map<Id, Size>();
    for (const [id, l] of this.labels) if (l.label) middle.set(id, l.label);
    const roundedSlots = new Map<Id, { a: Point; b: Point }[]>();
    for (const [id, list] of slots)
      roundedSlots.set(
        id,
        list.map(s => ({ a: roundPoint(s.a), b: roundPoint(s.b) }))
      );
    const runs = busRuns(this.doc, { edges: paths }, this.shapes);
    const plan: LabelPlan = {
      ...(runs.size > 0 ? { runs } : {}),
      edges: this.edges,
      nodes: [...this.nodeById.values()],
      labels: middle,
      titles: this.titles,
      padding: this.padding,
      slots: roundedSlots,
      routingOf: e => routingOf(this.doc, e),
      ...(only ? { only } : {}),
      onLine,
      ...(keep ? { keep } : {}),
      ...(keepOnLine ? { keepOnLine } : {}),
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
      const slid = this.keepOffFrames(paths);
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

  /** Slides the stretches of `paths` that run beside a drawn frame's
   *  border off it where nothing else changes (`clearDocOfFrames`), in
   *  place; with `only`, the stretches of those edges alone, every other
   *  path left as it is. Labels are not placed again. */
  keepOffFrames(paths: EdgePath[], only?: ReadonlySet<Id>): Cleared {
    const groups: GroupBox[] = [];
    for (const [id, b] of this.boxes)
      if (!this.nodeById.has(id)) groups.push({ id, ...b });
    return clearDocOfFrames(
      this.doc,
      { nodes: this.nodes, groups: this.frames, edges: paths },
      groups,
      this.shapes,
      (id, p) => {
        const box = this.boxes.get(id);
        const polys = box && this.outlineOf(id, box);
        return !!polys && distanceToOutline(polys, p) <= OUTLINE_SLACK;
      },
      only
    );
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
  clearDocOfFrames(doc, g, groups, shapes, (id, p) => {
    const box = boxes.get(id);
    const polys = box && outlineOf(id, box);
    return !!polys && distanceToOutline(polys, p) <= OUTLINE_SLACK;
  });
}

/**
 * The branches of a mind map that are drawn curved, by line: the line
 * from each node's parent, as `docTree` reads it, unless it is drawn
 * another way. Underlined leaves are those `sizes` marks. Empty for any
 * other document. In a document with regions, the branches of each region
 * whose rule is `radial`, and of the canvas when it is drawn round its
 * root, each read from its own document.
 */
function branchesOf(doc: DiagramDoc, sizes: RoutingSizes): Map<Id, Branch> {
  const plan = regionsOf(doc);
  if (plan.regions.length === 0) return branchesIn(doc, sizes);
  const out = new Map<Id, Branch>();
  for (const r of [plan.root, ...plan.regions]) {
    if (r.group && r.rule !== 'radial') continue;
    const inner = innerDoc(doc, r.group?.id ?? null) as DiagramDoc;
    for (const [id, b] of branchesIn(inner, sizes)) out.set(id, b);
  }
  return out;
}

function branchesIn(doc: DiagramDoc, sizes: RoutingSizes): Map<Id, Branch> {
  const out = new Map<Id, Branch>();
  if (!isRadialDoc(doc, null)) return out;
  const tree = docTree(doc);
  const roots = new Set(tree.roots);
  const underline = new Set(
    (sizes.nodes ?? []).filter(n => n.underline).map(n => n.id)
  );
  for (const [child, line] of tree.line) {
    if (routingOf(doc, line) !== 'curved') continue;
    const parent = tree.parent.get(child);
    out.set(line.id, {
      fromRoot:
        parent !== undefined && roots.has(parent) && doc.oneSided !== true,
      underline: underline.has(child),
    });
  }
  return out;
}
