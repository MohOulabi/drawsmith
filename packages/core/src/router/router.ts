/* The router: routes every edge, spreads the ports on each side, settles
   corridors and finds label slots, and keeps all of it so that moving one
   obstacle reroutes only what the move affects.

   Each edge is routed first with its ports at the middle of a side (or at
   its exact port). Then the edges on each side of each box are spread
   along it, in the order their routes leave in, so they do not cross each
   other on the way out; spreading slides an end along its side, and when
   the slid route would no longer be clear the edge is searched again with
   its port fixed there. Last, corridors are settled (see settle.ts).

   While something is dragged, `move` marks the edges it affects and `step`
   reroutes them, as many as fit in the caller's frame, nearest first, and
   settles only the corridors they touch. Edges still waiting keep their old
   route with the moved end carried along. `settle` finishes the work and
   settles everything, for when the drag ends. */

import {
  Buckets,
  backs,
  crossCount,
  DX,
  DY,
  face,
  headingOf,
  lat,
  lengthOf,
  outlineHit,
  overlaps,
  segBox,
  simplify,
  span,
  withLat,
} from './geom';
import {
  aligned,
  apartOffsets,
  fitAround,
  MIDDLE_WEIGHT,
  reach,
  straightened,
  within,
} from './ports';
import {
  type Block,
  type Costs,
  Searcher,
  type SearchSpec,
  type Terminal,
} from './search';
import {
  CHANNEL,
  clear,
  nudge,
  place,
  type SettleContext,
  type Settling,
  unstair,
} from './settle';
import { slotsOf } from './slots';
import {
  type Box,
  type EdgeRequest,
  type Frame,
  type Obstacle,
  type Point,
  ROUTER_DEFAULTS,
  type RoutedEdge,
  type RouteInput,
  type RouterOptions,
} from './types';

interface Item extends Box {
  id: string;
  outline?: Point[][];
  frame: boolean;
}

interface Ed {
  req: EdgeRequest;
  n: number;
  /** Items at the two ends. */
  ends: [number, number];
  /** The route with ports at the middle of their sides. */
  base: Point[];
  /** The route with its ports spread along their sides. */
  raw: Point[];
  /** The settled route. */
  out: Point[];
  /** The side each end uses, as a heading out of its box; -1 for an exact
   *  port or no route yet. */
  sides: [number, number];
  /** Where each end sits along its side after spreading; undefined at the
   *  middle (or where the route was first found). */
  t: [number | undefined, number | undefined];
  /** Whether each end's place along its side was given by spreading since
   *  the edge was last searched; a straight edge's other end follows it. */
  placed: [boolean, boolean];
  runs: [number, number];
  failed: boolean;
  /** How many other edges the route crossed when it was found. */
  crossed: number;
  /** What the search that found the route paid for it, its crossings
   *  among the rest; infinite for a route not found. */
  cost: number;
  boxes: Box[];
  slots?: RoutedEdge['slots'];
}

/** A router that keeps its work between calls. */
export interface Router {
  /** Every edge's current route, in input order. */
  routes(): RoutedEdge[];
  /**
   * New boxes for some obstacles or frames, by id. An outline given
   * replaces the old one; with none, the old outline moves with the box,
   * or is dropped when the box changes size. Marks the edges this affects
   * for rerouting; nothing is rerouted until `step`.
   */
  move(changes: (Obstacle | Frame)[]): void;
  /**
   * Reroutes marked edges until `timeUp` says the frame's time is up (at
   * least one edge per call), then spreads their ports and settles the
   * corridors they touch. Returns true when no marked edge is left.
   */
  step(timeUp?: () => boolean): boolean;
  /** Reroutes every marked edge exactly and settles the edges changed
   *  since the last `commit`, round the edges that stay. Gives the same
   *  routes again when nothing changed since the last call. */
  settle(): RoutedEdge[];
  /** The edges marked and not yet rerouted, whose routes are their old
   *  ones carried along with the moved boxes. */
  waiting(): string[];
  /** Marks edges whose requests changed (their waypoints) for rerouting;
   *  nothing is rerouted until `step`. */
  reroute(ids: readonly string[]): void;
  /** Ends an edit: the edges it changed stay as they are, as every other
   *  edge does, until something marks them again. */
  commit(): void;
}

const PADS = [80, 320];
/** Bits of a segment's number in the segment index that hold its place
 *  in the route; the rest hold the edge's number. */
const SEG_BITS = 8;
/** How far either side of a segment its corridor is looked for. */
const REACH = 56;
/** Edges a timed frame slides along their sides besides those it
 *  reroutes; the rest follow in the next frames. */
const SLIDES = 12;
/** The weight on the distance estimate while dragging. */
const DRAG_GREED = 1.1;
/** On a fresh route, the most edges left squeezed beside another that are
 *  searched again. More than that is a diagram too crowded for searching
 *  again to mend, where each search, kept out of the stretches beside it,
 *  can take the whole diagram: a few hundred of them take seconds. */
const FRESH_REPAIRS = 32;

/** The most rounds of mending squeezed lines. Each round that keeps a
 *  route leaves the diagram strictly better, so the rounds end by
 *  themselves; this only bounds the time a diagram can take. Over the
 *  random diagrams of the tests, no diagram needs more than six
 *  rounds, the last keeping nothing. */
const REPAIR_ROUNDS = 12;

/** How a diagram stands for the repair of squeezed lines, worst first:
 *  pairs of lines a sixteenth of the spacing apart or closer, a quarter
 *  or closer, a half or closer, then pairs of lines closer than the
 *  spacing with pairs of ends closer than it on one side of a box, then
 *  crossings, then total length. Pairs of lines are counted once, at
 *  their closest. */
type Standing = [number, number, number, number, number, number];

/** Whether `a` stands better than `b`: lower at the first place they
 *  differ. */
function better(a: Standing, b: Standing): boolean {
  for (let i = 0; i < a.length; i++)
    if (a[i] !== b[i]) return (a[i] as number) < (b[i] as number);
  return false;
}

/** A settled stretch of an edge, as the repair looks through them. */
interface Stretch {
  /** The edge's place among those looked through, and its number. */
  at: number;
  n: number;
  /** Whether the edge is one of those that may change. */
  mine: boolean;
  /** The stretch's place in its route. */
  k: number;
  /** The kin the stretch moves with, if any. */
  kin: string | undefined;
  h: boolean;
  c: number;
  lo: number;
  hi: number;
}

/** On a fresh route, the most lines searched again because a line that
 *  crosses them could not go round. */
const CROSS_PAIRS = 32;

/** How far apart two places worked out from the same drawing may be and
 *  still be one place: every drawer rounds what it draws to hundredths, so
 *  a place worked out again from rounded boxes (the middle of a side, a
 *  straight edge's line) can differ from the drawn one by up to that. */
const ROUNDING = 0.01;

function contains(f: Box, b: Box): boolean {
  return (
    b.x >= f.x && b.y >= f.y && b.x + b.w <= f.x + f.w && b.y + b.h <= f.y + f.h
  );
}

/** Heading of the step from a to b. */
function heading(a: Point, b: Point): number {
  if (b.x > a.x) return 0;
  if (b.y > a.y) return 1;
  if (b.x < a.x) return 2;
  return 3;
}

/**
 * The terminals of an end whose nearest bend set by hand is `w`: one whose
 * port is in line with `w`, with `w` nearer its side than the end's run,
 * has its run end at `w`, so the line runs straight from the bend into the
 * port. Otherwise the search would reach the run's length past the bend
 * and turn back, a step just before the node, or leave the end out of
 * line with its bend.
 */
function ontoBend(ts: Terminal[], w: Point | undefined): Terminal[] {
  if (!w) return ts;
  return ts.map(t => {
    if (t.d < 0) return t;
    const dx = DX[t.d] as number;
    const dy = DY[t.d] as number;
    const along = (w.x - t.port.x) * dx + (w.y - t.port.y) * dy;
    const across = (w.x - t.port.x) * dy - (w.y - t.port.y) * dx;
    const run = (t.stub.x - t.port.x) * dx + (t.stub.y - t.port.y) * dy;
    return across === 0 && along > 0 && along < run ? { ...t, stub: w } : t;
  });
}

class Engine implements Router {
  private items: Item[] = [];
  private byId = new Map<string, number>();
  private frames: number[] = [];
  /** Read by `squeezedOf` too, as are `o`, `free`, `retry`, `beside`,
   *  `tight` and `still`. */
  edges: Ed[] = [];
  private endsAt = new Map<number, number[]>();
  private index = new Buckets();
  private segs = new Buckets();
  /** The ends on each side of each box: item * 4 + side, to edge * 2 + end. */
  private groups = new Map<number, number[]>();
  private queue: number[] = [];
  /** Edges rerouted quickly during a drag, to route exactly on settle. */
  private rough = new Set<number>();
  private queued = new Set<number>();
  /** Edges whose ports moved along their sides in a frame that ran out of
   *  time; their routes follow in the next. */
  private later = new Set<number>();
  private searcher: Searcher;
  private ctx: SettleContext;
  o: Required<RouterOptions>;
  /** Whether the diagram runs in rows (its edges mostly join boxes side by
   *  side) rather than in columns. */
  private rows = true;
  /** Edges changed since the last `commit`: they may be rerouted, slid
   *  and settled. The ends of every other edge hold their places. */
  free = new Set<number>();
  /** Something changed since the last `settle`. */
  private unsettled = false;
  /** Items moved since the last `commit`. */
  private shifted = new Set<number>();
  /** How edges that changed only because a moved box came near them
   *  were before, to go back to once it has gone. */
  private saved = new Map<number, Ed>();
  /** Stretches a search keeps out of, besides the boxes. */
  private avoid: Box[] = [];
  /** While one edge is searched, the clearance kept from obstacles a
   *  fixed end's short run comes near (see `cutRun`). */
  private squeeze = new Map<number, number>();
  /** For each end of the edge being searched, whether a run on a side it
   *  asks for was offered cut short before a neighbour. */
  private cutSide: [boolean, boolean] = [false, false];
  /** How many ends name each bus. */
  private riders = new Map<string, number>();

  constructor(input: RouteInput, options: RouterOptions = {}) {
    this.o = { ...ROUTER_DEFAULTS, ...options };
    const costs: Costs = {
      margin: this.o.margin,
      bend: this.o.bendCost,
      crossing: this.o.crossingCost,
      frame: this.o.frameCost,
      border: this.o.borderCost,
      hysteresis: 0,
      runs: false,
      greed: 1,
    };
    this.searcher = new Searcher(costs);
    for (const o of input.obstacles) this.addItem(o, false);
    for (const f of input.frames ?? []) this.addItem(f, true);
    for (const t of input.targets ?? []) this.addItem(t, true, false);
    this.ctx = {
      boxes: this.items,
      frames: this.frames.map(i => this.items[i] as Item),
      index: this.index,
      margin: this.o.margin,
      spacing: this.o.spacing,
      radius: this.o.cornerRadius,
    };
    for (const req of input.edges) {
      const a = this.byId.get(req.from.id);
      const b = this.byId.get(req.to.id);
      if (a === undefined || b === undefined) continue;
      const n = this.edges.length;
      this.edges.push({
        req,
        n,
        ends: [a, b],
        base: [],
        raw: [],
        out: [],
        sides: [-1, -1],
        t: [undefined, undefined],
        placed: [false, false],
        runs: [0, 0],
        failed: false,
        crossed: 0,
        cost: Number.POSITIVE_INFINITY,
        boxes: [],
      });
      for (const i of a === b ? [a] : [a, b]) {
        const list = this.endsAt.get(i);
        if (list) list.push(n);
        else this.endsAt.set(i, [n]);
      }
    }
    for (const e of this.edges)
      for (const r of [e.req.from, e.req.to])
        if (r.bus !== undefined)
          this.riders.set(r.bus, (this.riders.get(r.bus) ?? 0) + 1);
    let across = 0;
    for (const e of this.edges) {
      const [gx, gy] = apart(
        this.items[e.ends[0]] as Item,
        this.items[e.ends[1]] as Item
      );
      if (gx > 0 !== gy > 0) across += gx > 0 ? 1 : -1;
    }
    this.rows = across >= 0;
    // Edges drawn already keep their routes; the rest are routed round
    // them.
    const todo = this.edges.filter(e => !this.hold(e));
    for (const e of todo) {
      this.free.add(e.n);
      this.routeBase(e, e.req.previous);
    }
    // Each edge saw only the edges before it. Edges that cross others
    // are searched again now that every route is known.
    for (const e of todo) if (e.crossed) this.routeBase(e, e.req.previous);
    this.uncross(todo);
    // Twice, so a straight edge's two ends can agree on their line.
    const keys = [...this.groups.keys()].sort((x, y) => x - y);
    for (const key of [...keys, ...keys]) this.spread(key);
    const list = this.edges.filter(e => this.free.has(e.n));
    for (const e of list) this.applySlides(e);
    this.settleFree(list);
  }

  /** A line still crossing others after its second search may cross a
   *  line routed before it, which never saw it: that line's own search
   *  may have had a way round as cheap but for a small toll. Each line it
   *  crosses is searched again with the crossing line held as drawn, and
   *  its new route kept only when it no longer crosses that line, crosses
   *  fewer lines in all, keeps the sides it leaves and enters by and has
   *  no more bends, and the two lines together cost less than before;
   *  otherwise it is put back exactly as it was. A route that moves only
   *  a stretch over leaves the spreading and settling that follow as they
   *  were; one that moves more could undo there what it gained. A line is
   *  searched again so at most once, and at most `CROSS_PAIRS` are. */
  private uncross(todo: Ed[]): void {
    const open = new Set(todo.map(e => e.n));
    const toll = this.o.crossingCost;
    let pairs = 0;
    for (const e of todo) {
      if (!e.crossed || e.failed) continue;
      for (const n of this.near(e)) {
        if (!e.crossed) break;
        if (pairs >= CROSS_PAIRS) return;
        const f = this.edges[n] as Ed;
        if (f === e || !open.has(n) || f.failed) continue;
        const k = crossCount(e.raw, f.raw);
        if (!k) continue;
        open.delete(n);
        pairs++;
        const before = this.crossings(f);
        const was = this.copy(f);
        const lists = new Map<number, number[]>();
        for (const end of [0, 1]) {
          const side = f.sides[end] as number;
          if (side < 0) continue;
          const key = (f.ends[end] as number) * 4 + side;
          lists.set(key, [...(this.groups.get(key) ?? [])]);
        }
        // The search pays for what the ends' straight runs cross too, so
        // that a route that goes round only at its end is not taken.
        this.searcher.costs.runs = true;
        this.routeBase(f, f.req.previous);
        this.searcher.costs.runs = false;
        if (
          !f.failed &&
          crossCount(e.raw, f.raw) === 0 &&
          f.cost < was.cost + k * toll &&
          this.crossings(f) < before &&
          f.sides[0] === was.sides[0] &&
          f.sides[1] === was.sides[1] &&
          f.base.length <= was.base.length
        ) {
          e.cost -= k * toll;
          e.crossed = Math.max(0, e.crossed - k);
          continue;
        }
        // Put back as it was, with its sides' ends in their old order.
        this.leaveGroups(f);
        for (const [key, list] of lists) this.groups.set(key, list);
        Object.assign(f, { ...was, boxes: f.boxes });
        this.setRaw(f, was.raw);
      }
    }
  }

  /** The other edges with a segment near one of `e`'s, in order. */
  private near(e: Ed): number[] {
    const out = new Set<number>();
    for (const b of e.boxes)
      for (const id of this.segs.query(b))
        if (id >> SEG_BITS !== e.n) out.add(id >> SEG_BITS);
    return [...out].sort((x, y) => x - y);
  }

  /** How many times `e`'s route crosses the others'. */
  private crossings(e: Ed): number {
    let n = 0;
    for (const m of this.near(e))
      n += crossCount(e.raw, (this.edges[m] as Ed).raw);
    return n;
  }

  /** Settles the edges this edit changed round the edges that stay, then
   *  mends lines left squeezed. Each line of `list` closer than the
   *  spacing beside another is searched again (`retry`), and the new
   *  route is kept only when it leaves the diagram better (`better`);
   *  where no line alone does, all of them are searched again together,
   *  kept on the same terms. Rounds go on until one keeps nothing,
   *  `REPAIR_ROUNDS` at most. Routing afresh does none of it when more
   *  than `FRESH_REPAIRS` lines are squeezed. */
  private settleFree(list: Ed[]): void {
    const fresh = list.length === this.edges.length;
    this.settleEdges(list, this.kept(list));
    for (let round = 0; round < REPAIR_ROUNDS; round++) {
      const tight = this.tight(list);
      if (!tight.size || (fresh && tight.size > FRESH_REPAIRS)) return;
      let kept = false;
      // A line with no way round now may find one once another has moved,
      // so each round tries every squeezed line.
      for (const [e, boxes] of tight)
        if (this.retry(e, boxes, list, true)) kept = true;
      // Where no line alone does better, all of them together may.
      if (!kept && tight.size > 1 && this.attempt(tight, list, true))
        kept = true;
      if (!kept) return;
    }
  }

  /** `e` searched again keeping out of `boxes`, the stretches beside it,
   *  and where that does no better, searched again as it was first, now
   *  that every other line is known (see `attempt`). */
  retry(e: Ed, boxes: Box[], list: Ed[], keep: boolean): boolean | undefined {
    const kept = this.attempt(new Map([[e, boxes]]), list, keep);
    if (kept) return true;
    const plain = this.attempt(new Map([[e, []]]), list, keep);
    return plain || (kept === undefined ? plain : false);
  }

  /** The edges that stay, for settling `list` round them: none when every
   *  edge is in it. */
  private kept(list: Ed[]): Ed[] {
    return list.length === this.edges.length ? [] : this.still(list);
  }

  /** Every edge as it is now, and the ends on each side: a function that
   *  puts them back so. */
  private snapshot(): () => void {
    const saved = this.edges.map(x => ({ ...this.copy(x), boxes: x.boxes }));
    const groups = [...this.groups].map(([k, v]) => [k, [...v]] as const);
    return () => {
      for (const x of this.edges) {
        const c = saved[x.n] as Ed;
        if (x.raw !== c.raw) this.setRaw(x, c.raw);
        Object.assign(x, { ...c, boxes: x.boxes });
        if (!c.slots) delete x.slots;
      }
      this.groups.clear();
      for (const [k, v] of groups) this.groups.set(k, [...v]);
    };
  }

  /** Searches each of `lines`, edges of `list`, again in turn, each
   *  keeping out of its boxes, spreads the sides they leave and enter by,
   *  and settles again the edges of `list` that share a corridor with
   *  what changed or with the old routes, those that share one with them
   *  in turn, and so on, round every other edge. Whether that left the
   *  edges it moved standing better than before (`better` over
   *  `standing`): when it did and `keep` is set the result stays, and
   *  otherwise every edge is put back as it was. Undefined when a search
   *  found no route. */
  private attempt(
    lines: ReadonlyMap<Ed, Box[]>,
    list: Ed[],
    keep: boolean
  ): boolean | undefined {
    const back = this.snapshot();
    const keys = new Set<number>();
    const sides = (): void => {
      for (const e of lines.keys())
        for (const end of [0, 1])
          if ((e.sides[end] as number) >= 0)
            keys.add((e.ends[end] as number) * 4 + (e.sides[end] as number));
    };
    sides();
    const before = new Map(list.map(x => [x.n, x.out]));
    const ids = new Set([...lines.keys()].map(e => e.n));
    const beside = this.around(ids).map(x => x.n);
    for (const [e, boxes] of lines) {
      this.avoid = boxes;
      this.routeBase(e, undefined);
      if (e.failed) {
        this.avoid = [];
        back();
        return undefined;
      }
    }
    sides();
    const slid = new Set(ids);
    const sorted = [...keys].sort((x, y) => x - y);
    for (const k of [...sorted, ...sorted])
      for (const n of this.spread(k)) slid.add(n);
    for (const n of [...slid].sort((x, y) => x - y))
      this.applySlides(this.edges[n] as Ed);
    this.avoid = [];
    const free = new Set(list.map(x => x.n));
    const reach = new Set([...slid, ...beside].filter(n => free.has(n)));
    for (let ring = new Set(reach); ring.size; ) {
      const next = new Set<number>();
      for (const x of this.around(ring))
        if (free.has(x.n) && !reach.has(x.n)) next.add(x.n);
      for (const n of next) reach.add(n);
      ring = next;
    }
    const part = list.filter(x => reach.has(x.n));
    this.settleEdges(
      part,
      part.length === this.edges.length
        ? []
        : this.edges.filter(x => !reach.has(x.n))
    );
    // Only the edges whose settled route changed can stand differently.
    const moved = list.filter(
      x => slid.has(x.n) || !samePoints(x.out, before.get(x.n) as Point[])
    );
    const got = this.standing(moved, keys);
    const ahead = this.snapshot();
    back();
    const was = this.standing(moved, keys);
    if (!better(got, was)) return false;
    if (keep) ahead();
    return true;
  }

  /** How `list` stands among every edge (see `Standing`): its pairs with
   *  any edge, its crossings, the ends on its sides and on the sides
   *  `keys` names, and its length. Comparing two states of `list` with
   *  every other edge the same compares the whole diagram. */
  private standing(list: Ed[], keys: Set<number>): Standing {
    const sep = this.o.spacing;
    const m = this.edges.length;
    const mine = new Set(list.map(e => e.n));
    const closest = new Map<number, number>();
    const others = this.edges.filter(x => !mine.has(x.n));
    for (const [s, t] of this.beside(list, others)) {
      const key = Math.min(s.n, t.n) * m + Math.max(s.n, t.n);
      const gap = t.c - s.c;
      const was = closest.get(key);
      if (was === undefined || gap < was) closest.set(key, gap);
    }
    const out: Standing = [0, 0, 0, 0, 0, 0];
    for (const gap of closest.values()) {
      if (gap <= sep / 16) out[0]++;
      if (gap <= sep / 4) out[1]++;
      if (gap <= sep / 2) out[2]++;
    }
    out[3] = closest.size + this.crowded(list, keys);
    const live = this.edges.filter(e => !e.failed && e.out.length > 1);
    const box = new Map(live.map(e => [e.n, boxOf(e.out)]));
    for (const e of list) {
      if (e.failed || e.out.length < 2) continue;
      const be = box.get(e.n) as Box;
      for (const f of live)
        if (
          f !== e &&
          !(mine.has(f.n) && f.n < e.n) &&
          overlaps(be, box.get(f.n) as Box)
        )
          out[4] += crossCount(e.out, f.out);
      out[5] += lengthOf(e.out);
    }
    return out;
  }

  /** Pairs of settled stretches closer than the spacing, running the same
   *  way beside each other and overlapping along it, one of an edge of
   *  `list` and the other of an edge of `list` or `others`, the stretch
   *  further up or left first. Kin on their shared run are one line, not
   *  two squeezed together. Stretches are compared in order across their
   *  lines, so that a whole diagram is looked through quickly. */
  beside(list: Ed[], others: Ed[]): [Stretch, Stretch][] {
    const gap = this.o.spacing - 0.5;
    const all = [...list, ...others];
    const segs: Stretch[] = [];
    all.forEach((e, at) => {
      if (e.failed) return;
      const kin = this.kinOf(e, e.out);
      for (let k = 1; k < e.out.length; k++) {
        const a = e.out[k - 1] as Point;
        const b = e.out[k] as Point;
        const h = a.y === b.y;
        if (h ? a.x === b.x : a.y === b.y) continue;
        segs.push({
          at,
          n: e.n,
          mine: at < list.length,
          k,
          kin: kin?.[k - 1],
          h,
          c: h ? a.y : a.x,
          lo: h ? Math.min(a.x, b.x) : Math.min(a.y, b.y),
          hi: h ? Math.max(a.x, b.x) : Math.max(a.y, b.y),
        });
      }
    });
    segs.sort(
      (s, t) =>
        Number(s.h) - Number(t.h) || s.c - t.c || s.at - t.at || s.k - t.k
    );
    const out: [Stretch, Stretch][] = [];
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i] as Stretch;
      for (let j = i + 1; j < segs.length; j++) {
        const t = segs[j] as Stretch;
        if (t.h !== s.h || t.c - s.c >= gap) break;
        if (s.at === t.at || !(s.mine || t.mine)) continue;
        if (Math.min(s.hi, t.hi) - Math.max(s.lo, t.lo) <= 1) continue;
        if (s.kin !== undefined && s.kin === t.kin) continue;
        out.push([s, t]);
      }
    }
    return out;
  }

  /** Edges of `list` with a stretch closer than the spacing to a stretch
   *  of another edge, running the same way beside it, with the boxes round
   *  those other stretches; both lines of a pair when both are in `list`.
   *  The edges and boxes come out in the order of the edges and stretches
   *  they were found from. */
  tight(list: Ed[]): Map<Ed, Box[]> {
    const gap = this.o.spacing - 0.5;
    const found: [Stretch, Stretch][] = [];
    for (const [s, t] of this.beside(list, this.still(list)))
      for (const [f, e] of [
        [s, t],
        [t, s],
      ] as const)
        if (e.mine) found.push([f, e]);
    found.sort(
      ([f, e], [g, d]) => f.at - g.at || f.k - g.k || e.at - d.at || e.k - d.k
    );
    const out = new Map<Ed, Box[]>();
    for (const [f, e] of found) {
      const box = f.h
        ? { x: f.lo, y: f.c - gap, w: f.hi - f.lo, h: 2 * gap }
        : { x: f.c - gap, y: f.lo, w: 2 * gap, h: f.hi - f.lo };
      const edge = this.edges[e.n] as Ed;
      const boxes = out.get(edge);
      if (boxes) boxes.push(box);
      else out.set(edge, [box]);
    }
    return out;
  }

  /** How many ends of two different edges lie closer than the spacing on
   *  a side that an edge of `list` leaves or enters by, or one `also`
   *  names, each pair of
   *  neighbours along the side once: not two ends of one bus, which share
   *  a place, nor two exact ports, which are drawn where they are given. */
  private crowded(list: Ed[], also: Set<number>): number {
    const near = this.o.spacing - 0.5;
    const keys = new Set<number>(also);
    for (const e of list)
      for (const end of [0, 1])
        if ((e.sides[end] as number) >= 0 && !e.failed)
          keys.add((e.ends[end] as number) * 4 + (e.sides[end] as number));
    let n = 0;
    for (const key of keys) {
      const side = key & 3;
      const at: [number, Ed, number][] = [];
      for (const ref of this.groups.get(key) ?? []) {
        const e = this.edges[ref >> 1] as Ed;
        const end = ref & 1;
        if (e.failed || e.out.length < 2) continue;
        const p = (end ? e.out[e.out.length - 1] : e.out[0]) as Point;
        at.push([lat(p, side), e, end]);
      }
      at.sort((a, b) => a[0] - b[0] || a[1].n - b[1].n || a[2] - b[2]);
      for (let i = 1; i < at.length; i++) {
        const [t0, e0, end0] = at[i - 1] as [number, Ed, number];
        const [t1, e1, end1] = at[i] as [number, Ed, number];
        if (t1 - t0 >= near || e0 === e1) continue;
        const bus = this.busOf(e0, end0);
        if (bus !== undefined && bus === this.busOf(e1, end1)) continue;
        if (this.exact(e0, end0) && this.exact(e1, end1)) continue;
        n++;
      }
    }
    return n;
  }

  /** Takes the route an edge is drawn with as its own, when it gives one:
   *  its sides are read from its first and last stretches. */
  private hold(e: Ed): boolean {
    const given = e.req.route;
    if (!given || given.length < 2) return false;
    const out = given.map(p => ({ x: p.x, y: p.y }));
    const pts = simplify(out);
    const n = pts.length;
    if (n < 2) return false;
    e.base = pts;
    e.out = out;
    const want = [e.req.from.run ?? this.o.margin, e.req.to.run ?? this.o.run];
    for (const end of [0, 1]) {
      const p0 = pts[end ? n - 1 : 0] as Point;
      const p1 = pts[end ? n - 2 : 1] as Point;
      e.runs[end] = Math.min(
        want[end] as number,
        Math.abs(p1.x - p0.x) + Math.abs(p1.y - p0.y)
      );
      const exact = !!(end ? e.req.to : e.req.from).port;
      if (!exact && p0.x !== p1.x && p0.y !== p1.y) continue;
      const d = heading(p0, p1);
      const side = exact
        ? this.portSide(e, end)
        : this.inward(e, end)
          ? (d + 2) & 3
          : d;
      e.sides[end] = side;
      const key = (e.ends[end] as number) * 4 + side;
      const list = this.groups.get(key);
      if (list) list.push(e.n * 2 + end);
      else this.groups.set(key, [e.n * 2 + end]);
    }
    this.setRaw(e, pts);
    if (e.req.label) e.slots = slotsOf(this.ctx, pts, e.req.label, e.runs);
    return true;
  }

  /** The edges that run beside `list` and have not changed, to settle it
   *  round. */
  still(list: Ed[]): Ed[] {
    return this.around(new Set(list.map(e => e.n))).filter(
      e => !this.free.has(e.n)
    );
  }

  /** Adds a box: an obstacle, or a frame (`frame`), whose border routes
   *  pay to cross unless it is only an end (`border` false). */
  private addItem(b: Obstacle | Frame, frame: boolean, border = true): void {
    if (this.byId.has(b.id)) return;
    const n = this.items.length;
    const item: Item = { id: b.id, x: b.x, y: b.y, w: b.w, h: b.h, frame };
    const outline = (b as Obstacle).outline;
    if (outline) item.outline = outline;
    this.items.push(item);
    this.byId.set(b.id, n);
    if (frame) {
      if (border) this.frames.push(n);
    } else this.index.add(n, item);
  }

  waiting(): string[] {
    return [...this.queue, ...this.later].map(
      n => (this.edges[n] as Ed).req.id
    );
  }

  routes(): RoutedEdge[] {
    return this.edges.map(e => {
      const r: RoutedEdge = { id: e.req.id, points: e.out };
      if (e.slots) r.slots = e.slots;
      if (e.failed) r.failed = true;
      return r;
    });
  }

  /* ---- Searching one edge ---- */

  /** Whether the stretch at the far end of b, seen from a, is inside it:
   *  a frame end whose other end is one of its members. */
  private inward(e: Ed, end: number): boolean {
    const x = this.items[e.ends[end] as number] as Item;
    const y = this.items[e.ends[1 - end] as number] as Item;
    return x.frame && x !== y && contains(x, y);
  }

  private terminal(
    e: Ed,
    end: number,
    s: number,
    t: number,
    L: number,
    exact?: Point
  ): Terminal {
    const x = this.items[e.ends[end] as number] as Item;
    // Within the reach of the shape, so the port lands on its outline.
    const [lo, hi] = reach(x, s, false) as [number, number];
    t = Math.min(hi, Math.max(lo, t));
    let f = exact ?? face(x, s, t);
    const d = this.inward(e, end) ? (s + 2) & 3 : s;
    // The run of an exact port inside the box, as on a shape's outline,
    // is measured from the box's side, as every other end's is.
    if (exact) {
      const out = face(x, s, lat(exact, s));
      if (
        (out.x - exact.x) * (DX[d] as number) +
          (out.y - exact.y) * (DY[d] as number) >
        0
      )
        f = out;
    }
    const stub = {
      x: f.x + (DX[d] as number) * L,
      y: f.y + (DY[d] as number) * L,
    };
    const port =
      exact ?? ((!x.frame && x.outline && outlineHit(x.outline, s, t)) || f);
    return { port, stub, d, extra: 0 };
  }

  /** The terminals one end may use. `fix` pins the side the end uses now,
   *  and its position along it where one is given. */
  private terminals(
    e: Ed,
    end: number,
    L: (side: number) => number,
    prev: Point[] | undefined,
    fix?: [number | undefined, number | undefined]
  ): Terminal[] {
    const r = end ? e.req.to : e.req.from;
    const x = this.items[e.ends[end] as number] as Item;
    if (r.port) {
      const s = this.portSide(e, end);
      const full = this.terminal(e, end, s, 0, L(s), r.port);
      // A run that would reach into a neighbour is cut short, as the runs
      // across a narrow gap between the two ends are, so a fixed end
      // still finds its way out.
      const short = this.cutRun(e, end, L(s));
      if (short === undefined) return [full];
      const cut = this.terminal(e, end, s, 0, short, r.port);
      cut.extra += this.o.bendCost;
      return [full, cut];
    }
    const loop = e.ends[0] === e.ends[1];
    let sides = loop
      ? [headingOf(e.req.loopSide ?? 'right')]
      : r.sides?.length
        ? r.sides.map(headingOf)
        : [0, 1, 2, 3];
    if (fix && (e.sides[end] as number) >= 0) sides = [e.sides[end] as number];
    else if (!loop && !r.sides?.length && !x.frame) {
      // A node with twice as many edges as its sides have room for sends
      // each edge out of the side that faces its other end, so its fans
      // keep to one direction each and do not cross.
      const busy = (this.endsAt.get(e.ends[end] as number) ?? []).length;
      if (busy > (4 * (x.w + x.h)) / this.o.spacing) {
        const y = this.items[e.ends[1 - end] as number] as Item;
        sides = [facing(x, y, this.rows)];
      }
    }
    if (!fix && this.inward(e, end)) {
      // A frame's edge to what it holds leaves from a side with room for
      // both ends' runs between the border and the member; from a side
      // nearer than that, the runs would overlap.
      const y = this.items[e.ends[1 - end] as number] as Item;
      const other = end
        ? (e.req.from.run ?? this.o.margin)
        : (e.req.to.run ?? this.o.run);
      const room = [
        x.x + x.w - (y.x + y.w),
        x.y + x.h - (y.y + y.h),
        y.x - x.x,
        y.y - x.y,
      ];
      const roomy = sides.filter(
        side => (room[side] as number) >= L(side) + other + 2
      );
      if (roomy.length > 0) sides = roomy;
    }
    // The side the previous route used, for hysteresis.
    let was = -1;
    if (prev && prev.length > 1) {
      const p0 = (end ? prev[prev.length - 1] : prev[0]) as Point;
      const p1 = (end ? prev[prev.length - 2] : prev[1]) as Point;
      was = heading(p0, p1);
      if (this.inward(e, end)) was = (was + 2) & 3;
    }
    const out: Terminal[] = [];
    const y = this.items[e.ends[1 - end] as number] as Item;
    for (const s of sides) {
      const [lo, hi] = reach(x, s, false) as [number, number];
      const ts = [
        fix?.[end] ?? (loop ? lo + ((hi - lo) * (end + 1)) / 3 : (lo + hi) / 2),
      ];
      // Where this side faces the other end's opposite side across a gap,
      // a port in the middle of their common stretch joins them with one
      // straight line.
      // An end that wishes the middle of its side starts there only.
      const middle = r.middle === true && !loop;
      const common =
        fix || loop || middle || x.frame || y.frame
          ? undefined
          : aligned(x, y, s, this.o.spacing);
      if (common !== undefined && Math.abs(common - (ts[0] as number)) > 0.5)
        ts.push(common);
      // In line with the nearest waypoint, so a route bent by hand leaves
      // straight towards its first bend; a self loop's two ends too, so
      // it runs through its bends whichever way round it was bent.
      const w = e.req.waypoints?.at(-end);
      const t = w && !fix && !middle ? lat(w, s) : lo;
      if (t > lo && t < hi) ts.push(t);
      for (const t of ts) {
        const term = this.terminal(e, end, s, t, L(s));
        if (was >= 0 && s !== was) term.extra += this.o.bendCost;
        if (this.stubFree(term.stub, e)) out.push(term);
        // On a side the edge asks for, a run that would reach into a
        // neighbour's clearance is cut short too, as a fixed end's is, so
        // the end still finds its way out.
        if (!r.sides?.length || loop || x.frame) continue;
        const from = face(x, s, Math.min(hi, Math.max(lo, t)));
        const short = this.cutAt(e, s, from, L(s));
        if (short === undefined) continue;
        const cut = this.terminal(e, end, s, t, short);
        cut.extra = term.extra + this.o.bendCost;
        if (this.stubFree(cut.stub, e)) {
          out.push(cut);
          this.cutSide[end] = true;
        }
      }
    }
    return out;
  }

  /** How wide what the ends `refs` (edge * 2 + end) draw is, across the
   *  line: the widest, as the ends of one bus draw on top of each other. */
  private rowWidth(refs: readonly number[]): number {
    let w = 0;
    for (const ref of refs) {
      const e = this.edges[ref >> 1] as Ed;
      w = Math.max(w, (ref & 1 ? e.req.to : e.req.from).width ?? 0);
    }
    return w;
  }

  /** Whether an end is at an exact port: a fixed end. */
  private exact(e: Ed, end: number): boolean {
    return !!(end ? e.req.to : e.req.from).port;
  }

  /** The side an exact port leaves by: the first side given, else the
   *  box side nearest the port. */
  private portSide(e: Ed, end: number): number {
    const r = end ? e.req.to : e.req.from;
    const p = r.port as Point;
    if (r.sides?.[0]) return headingOf(r.sides[0]);
    const x = this.items[e.ends[end] as number] as Item;
    const ds = [x.x + x.w - p.x, x.y + x.h - p.y, p.x - x.x, p.y - x.y];
    let s = 0;
    for (let i = 1; i < 4; i++)
      if ((ds[i] as number) < (ds[s] as number)) s = i;
    return s;
  }

  /** For an exact port whose run of `L` would come within the clearance
   *  of another obstacle, the shorter run that keeps clear of it, and the
   *  clearance that obstacle keeps from this edge while it is searched;
   *  undefined when the run has room. */
  private cutRun(e: Ed, end: number, L: number): number | undefined {
    const r = end ? e.req.to : e.req.from;
    if (!r.port) return undefined;
    return this.cutAt(e, this.portSide(e, end), r.port, L);
  }

  /** For a run of `L` out of side `s` from `p`, the shorter run that keeps
   *  clear of the nearest other obstacle, as `cutRun` gives it; undefined
   *  when the run has room. */
  private cutAt(e: Ed, s: number, p: Point, L: number): number | undefined {
    const m = this.o.margin;
    const { room, item } = this.roomOut(e, s, p);
    if (item < 0 || room >= L + m) return undefined;
    const short = Math.max(1, Math.min(L, room - m));
    // Closer than a run and its clearance: the neighbour keeps what is
    // left, as two ends across a narrow gap do.
    if (room - short < m) this.squeeze.set(item, Math.max(0, room - short - 1));
    return short;
  }

  /** How far out of side `s` from `p` the nearest other obstacle is, in
   *  the strip a run from `p` would take with its clearance, and which it
   *  is (-1 for none). */
  private roomOut(e: Ed, s: number, p: Point): { room: number; item: number } {
    const m = this.o.margin;
    const far = 4 * (m + this.o.run);
    const dx = DX[s] as number;
    const dy = DY[s] as number;
    const reachBox = grow(
      segBox(p, { x: p.x + dx * far, y: p.y + dy * far }),
      m
    );
    let room = Number.POSITIVE_INFINITY;
    let item = -1;
    for (const i of [...this.index.query(reachBox)].sort((a, b) => a - b)) {
      if (i === e.ends[0] || i === e.ends[1]) continue;
      const o = this.items[i] as Item;
      if (!overlaps(o, reachBox)) continue;
      const gap =
        s === 0
          ? o.x - p.x
          : s === 1
            ? o.y - p.y
            : s === 2
              ? p.x - (o.x + o.w)
              : p.y - (o.y + o.h);
      if (gap >= 0 && gap < room) {
        room = gap;
        item = i;
      }
    }
    return { room, item };
  }

  /** Whether p is outside every obstacle other than the edge's ends. */
  private stubFree(p: Point, e: Ed): boolean {
    for (const i of this.index.query({ x: p.x, y: p.y, w: 0, h: 0 })) {
      if (i === e.ends[0] || i === e.ends[1]) continue;
      const o = this.items[i] as Item;
      if (p.x > o.x && p.x < o.x + o.w && p.y > o.y && p.y < o.y + o.h)
        return false;
    }
    return true;
  }

  /** Searches a route for e, optionally with both ports pinned. A
   *  self-loop leaves and comes back at the same distance from its side,
   *  shorter if a neighbour is close. */
  private search(
    e: Ed,
    prev: Point[] | undefined,
    fix?: [number | undefined, number | undefined],
    loopRun?: number
  ): {
    points: Point[];
    runs: [number, number];
    crossings: number;
    cost: number;
  } | null {
    const { margin: m, run } = this.o;
    const A = this.items[e.ends[0]] as Item;
    const B = this.items[e.ends[1]] as Item;
    if (A === B && loopRun === undefined) {
      const L = Math.max(e.req.from.run ?? m, e.req.to.run ?? run);
      for (const l of [L, m, m / 2]) {
        const found = this.search(e, prev, fix, l);
        if (found) return found;
      }
      return null;
    }
    const LA = Math.max(1, loopRun ?? e.req.from.run ?? m);
    const LB = Math.max(1, loopRun ?? e.req.to.run ?? run);
    let sA = LA;
    let sB = LB;
    // The side of each end that faces the other across a gap, if any.
    let fA = -1;
    let fB = -1;
    if (A !== B && !A.frame && !B.frame) {
      // Ends closer than their two runs: across that gap the runs are
      // shortened, the start's first, and each end's clearance kept inside
      // its own run, so neighbours connect straight across a narrow gap.
      const gx = Math.max(A.x, B.x) - Math.min(A.x + A.w, B.x + B.w);
      const gy = Math.max(A.y, B.y) - Math.min(A.y + A.h, B.y + B.h);
      const g = Math.max(gx, gy);
      if (g > 0 && g < LA + LB + 2) {
        sB = Math.min(LB, Math.max(1, g - 2));
        sA = Math.max(1, Math.min(LA, g - sB - 1));
        const before = gx >= gy ? A.x < B.x : A.y < B.y;
        fA = (gx >= gy ? 0 : 1) + (before ? 0 : 2);
        fB = (fA + 2) & 3;
      }
    }
    this.squeeze.clear();
    this.cutSide = [false, false];
    // A fixed end whose run is cut short keeps its clearance inside it.
    const cA = this.cutRun(e, 0, LA);
    const cB = this.cutRun(e, 1, LB);
    const mA = Math.min(m, sA, cA ?? m);
    const mB = A === B ? mA : Math.min(m, sB, cB ?? m);
    const starts = this.terminals(e, 0, s => (s === fA ? sA : LA), prev, fix);
    const goals = this.terminals(e, 1, s => (s === fB ? sB : LB), prev, fix);
    if (!starts.length || !goals.length) {
      this.squeeze.clear();
      return null;
    }
    const wps = e.req.waypoints ?? [];
    const stops: (Terminal[] | Point)[] = [
      ontoBend(starts, wps[0]),
      ...wps,
      ontoBend(goals, wps.at(-1)),
    ];
    this.searcher.costs.hysteresis = prev ? this.o.hysteresis : 0;
    const asTerm = (p: Terminal[] | Point): Terminal[] =>
      Array.isArray(p) ? p : [{ port: p, stub: p, d: -1, extra: 0 }];
    // A window round each leg, larger if no route fits, and last the whole
    // diagram. With both ports pinned (after spreading) a nearby route or
    // none: an unreachable port would otherwise flood the whole window.
    for (const pad of fix ? PADS : [...PADS, -1]) {
      const pts: Point[] = [];
      let crossings = 0;
      let cost = 0;
      let ok = true;
      for (let k = 0; k + 1 < stops.length && ok; k++) {
        const st = asTerm(stops[k] as Terminal[] | Point);
        const go = asTerm(stops[k + 1] as Terminal[] | Point);
        const lw = grow(
          boxOf(
            pad < 0
              ? [...wps, ...this.items.flatMap(corners)]
              : [...st, ...go].flatMap(t => [t.port, t.stub])
          ),
          pad < 0 ? 2 * m : pad
        );
        const spec: SearchSpec = {
          win: lw,
          blocks: this.blocks(lw, e, mA, mB),
          frames: this.framesIn(lw),
          others: this.othersIn(lw, e.n),
          starts: st,
          goals: go,
          xs: this.extraLines(st, go, A, B, true),
          ys: this.extraLines(st, go, A, B, false),
          free: wps,
          ...(prev && { prev }),
          ...(fix && { limit: 60_000 }),
        };
        // Across a dense diagram the tolls for crossing other edges can
        // make the search run out of steps; a route that crosses is still
        // better than none.
        const found =
          this.searcher.find(spec) ??
          (spec.others.length
            ? this.searcher.find({ ...spec, others: [] })
            : null);
        if (!found) ok = false;
        else {
          pts.push(...found.points);
          crossings += found.crossings;
          cost += found.cost;
        }
      }
      if (!ok) continue;
      this.squeeze.clear();
      const out = simplify(pts);
      const n = out.length;
      const d0 = n > 1 ? heading(out[0] as Point, out[1] as Point) : -1;
      const d1 = n > 1 ? heading(out[n - 1] as Point, out[n - 2] as Point) : -1;
      const runs: [number, number] = [d0 === fA ? sA : LA, d1 === fB ? sB : LB];
      // A run cut short is as long as the route made it.
      const first = (i: number, j: number): number => {
        const a = out[i] as Point;
        const b = out[j] as Point;
        return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
      };
      // So is one that ends at a bend set nearer the side than the run.
      if ((cA !== undefined || this.cutSide[0] || wps.length > 0) && n > 1)
        runs[0] = Math.min(runs[0], first(0, 1));
      if ((cB !== undefined || this.cutSide[1] || wps.length > 0) && n > 1)
        runs[1] = Math.min(runs[1], first(n - 1, n - 2));
      return { points: out, runs, crossings, cost };
    }
    this.squeeze.clear();
    return null;
  }

  private extraLines(
    st: Terminal[],
    go: Terminal[],
    A: Box,
    B: Box,
    xAxis: boolean
  ): number[] {
    const v: number[] = [];
    for (const t of [...st, ...go])
      v.push(xAxis ? t.port.x : t.port.y, xAxis ? t.stub.x : t.stub.y);
    const [a0, a1, b0, b1] = xAxis
      ? [A.x, A.x + A.w, B.x, B.x + B.w]
      : [A.y, A.y + A.h, B.y, B.y + B.h];
    // The middle of the gap between the ends, where a clean route runs.
    if (b0 > a1 || a0 > b1) v.push((Math.max(a0, b0) + Math.min(a1, b1)) / 2);
    return v;
  }

  private blocks(win: Box, e: Ed, mA: number, mB: number): Block[] {
    const out: Block[] = this.avoid
      .filter(b => overlaps(b, win))
      .map(b => ({ ...b, m: 0 }));
    for (const i of this.index.query(grow(win, this.o.margin))) {
      const o = this.items[i] as Item;
      const mo =
        i === e.ends[0]
          ? mA
          : i === e.ends[1]
            ? mB
            : (this.squeeze.get(i) ?? this.o.margin);
      if (overlaps(o, win, mo))
        out.push({ x: o.x, y: o.y, w: o.w, h: o.h, m: mo });
    }
    return out;
  }

  private framesIn(win: Box): Box[] {
    return this.frames
      .map(i => this.items[i] as Item)
      .filter(f => overlaps(f, win))
      .sort((a, b) => a.w * a.h - b.w * b.h)
      .slice(0, 32);
  }

  private othersIn(win: Box, self: number): number[] {
    const out: number[] = [];
    for (const id of this.segs.query(win)) {
      if (id >> SEG_BITS === self) continue;
      const [a, b] = this.segment(id);
      if (overlaps(segBox(a, b), win, 1)) out.push(a.x, a.y, b.x, b.y);
    }
    return out;
  }

  /** The ends of a raw segment, by its number in the segment index: the
   *  edge's number, shifted, and the segment's place in the route. */
  private segment(id: number): [Point, Point] {
    const pts = (this.edges[id >> SEG_BITS] as Ed).raw;
    const k = id & ((1 << SEG_BITS) - 1);
    return [pts[k] as Point, pts[k + 1] as Point];
  }

  /** Routes e with its ports at the middle of their sides. */
  private routeBase(e: Ed, prev: Point[] | undefined): void {
    this.leaveGroups(e);
    const found = this.search(e, prev);
    e.t = [undefined, undefined];
    e.placed = [false, false];
    if (!found) {
      const A = this.items[e.ends[0]] as Item;
      const B = this.items[e.ends[1]] as Item;
      // A plain elbow between the centres, or from a fixed end's point,
      // which stays where it is given even then.
      const a = e.req.from.port ?? { x: A.x + A.w / 2, y: A.y + A.h / 2 };
      const b = e.req.to.port ?? { x: B.x + B.w / 2, y: B.y + B.h / 2 };
      e.base = simplify([
        { x: a.x, y: a.y },
        { x: b.x, y: a.y },
        { x: b.x, y: b.y },
      ]);
      e.sides = [
        e.req.from.port ? this.portSide(e, 0) : -1,
        e.req.to.port ? this.portSide(e, 1) : -1,
      ];
      e.failed = true;
      e.cost = Number.POSITIVE_INFINITY;
      e.runs = [0, 0];
    } else {
      const fixed = this.fixedIndices(e, found.points);
      e.base = unstair(this.ctx, found.points, fixed);
      e.runs = found.runs;
      e.crossed = found.crossings;
      e.cost = found.cost;
      e.failed = false;
      const n = e.base.length;
      for (const end of [0, 1]) {
        // A fixed end is spread with the others on its side, as one that
        // never moves.
        if ((end ? e.req.to : e.req.from).port) {
          e.sides[end] = this.portSide(e, end);
          continue;
        }
        if (n < 2) {
          e.sides[end] = -1;
          continue;
        }
        const p0 = (end ? e.base[n - 1] : e.base[0]) as Point;
        const p1 = (end ? e.base[n - 2] : e.base[1]) as Point;
        const d = heading(p0, p1);
        e.sides[end] = this.inward(e, end) ? (d + 2) & 3 : d;
      }
    }
    for (const end of [0, 1]) {
      const s = e.sides[end] as number;
      if (s < 0) continue;
      const key = (e.ends[end] as number) * 4 + s;
      const list = this.groups.get(key);
      if (list) list.push(e.n * 2 + end);
      else this.groups.set(key, [e.n * 2 + end]);
    }
    this.setRaw(e, e.base);
  }

  private fixedIndices(e: Ed, pts: Point[]): number[] {
    const out: number[] = [];
    for (const w of e.req.waypoints ?? []) {
      const i = pts.findIndex(p => p.x === w.x && p.y === w.y);
      if (i >= 0) out.push(i);
    }
    return out;
  }

  private leaveGroups(e: Ed): number[] {
    const keys: number[] = [];
    for (const end of [0, 1]) {
      const s = e.sides[end] as number;
      if (s < 0) continue;
      const key = (e.ends[end] as number) * 4 + s;
      const list = this.groups.get(key);
      if (!list) continue;
      const at = list.indexOf(e.n * 2 + end);
      if (at >= 0) list.splice(at, 1);
      keys.push(key);
    }
    return keys;
  }

  private setRaw(e: Ed, pts: Point[]): void {
    e.boxes.forEach((b, k) => {
      this.segs.remove((e.n << SEG_BITS) + k, b);
    });
    e.raw = pts;
    e.boxes = [];
    for (let k = 1; k < pts.length; k++) {
      const b = grow(segBox(pts[k - 1] as Point, pts[k] as Point), 1);
      // Segments beyond the index's room are left out of it.
      if (k > 1 << SEG_BITS) break;
      e.boxes.push(b);
      this.segs.add((e.n << SEG_BITS) + k - 1, b);
    }
  }

  /* ---- Spreading ports along a side ---- */

  /** Orders the ends on one side and gives each its place along it.
   *  Returns the edges whose place changed. A fixed end (an exact port)
   *  is in the side's group as a class of its own: it keeps its place and
   *  never lets go, and the others fit round it. */
  private spread(key: number): number[] {
    const refs = this.groups.get(key) ?? [];
    const item = this.items[key >> 2] as Item;
    const s = key & 3;
    const [lo0, hi0] = span(item, s);
    const each = refs.map(ref => {
      const e = this.edges[ref >> 1] as Ed;
      const end = ref & 1;
      const r = end ? e.req.to : e.req.from;
      const pts = end ? [...e.base].reverse() : e.base;
      const p0 = pts[0] as Point;
      const l0 = lat(p0, s);
      // Which way the route turns first, and how far out.
      let turn = 0;
      let depth = 0;
      for (let k = 1; k < pts.length; k++) {
        const q = pts[k] as Point;
        if (lat(q, s) !== l0) {
          turn = lat(q, s) < l0 ? -1 : 1;
          const p = pts[k - 1] as Point;
          depth = Math.abs(p.x - p0.x) + Math.abs(p.y - p0.y);
          break;
        }
      }
      // A straight edge whose other end has its place sits in the order of
      // that place, so that it can stay straight.
      const there = pts.length === 2 && !e.failed && e.placed[1 - end];
      const far = there
        ? (e.t[1 - end] ?? lat(pts[1] as Point, s))
        : lat(pts[pts.length - 1] as Point, s);
      const fixed = r.port ? lat(r.port, s) : undefined;
      return {
        ref,
        refs: [ref],
        turn,
        depth,
        far,
        fixed,
        middle: r.middle === true,
        bus: r.bus,
      };
    });
    // The ends of one bus on this side are one end: one row, as wide as
    // the widest of them, at one place.
    const all: typeof each = [];
    const turns = new Map<string, [number, number]>();
    for (const row of each)
      if (row.bus !== undefined) {
        const t = turns.get(row.bus) ?? [0, 0];
        turns.set(row.bus, [t[0] + 1, t[1] + row.turn]);
      }
    const buses = new Map<string, (typeof each)[number]>();
    for (const row of each) {
      const count = row.bus === undefined ? undefined : turns.get(row.bus);
      if (!count || count[0] < 2) {
        all.push(row);
        continue;
      }
      const name = row.bus as string;
      const one = buses.get(name);
      if (one) {
        one.refs.push(row.ref);
        continue;
      }
      const merged = {
        ...row,
        refs: [row.ref],
        turn: Math.sign(count[1]),
        depth: 0,
        far: (lo0 + hi0) / 2,
      };
      buses.set(name, merged);
      all.push(merged);
    }
    let rows = all.filter(row => row.fixed === undefined);
    rows.sort(
      (a, b) =>
        a.turn - b.turn ||
        (a.turn < 0 ? a.depth - b.depth : b.depth - a.depth) ||
        a.far - b.far ||
        a.ref - b.ref
    );
    // Along the flat part of the side where there is one, so a spread end
    // sits as deep in the shape as the middle one.
    const [lo, hi] =
      reach(item, s, true) ?? (reach(item, s, false) as [number, number]);
    const mid = (lo + hi) / 2;
    const changed: number[] = [];
    // The first wish of each end is to stay in line with its other end,
    // for a straight edge: where that end already sits, else where the
    // search put it. The second is an even spread. An end on a side the
    // document names, with no place on it, wishes the middle instead, and
    // such ends share it evenly about the middle. Then the ends keep
    // their order and some room between them, as near their wishes as
    // that allows. A straight edge's end is first held to where it stays
    // straight (`line`): on the stretch the two facing sides share while
    // its other end has no place yet, so the side spread second can
    // follow, and at that place once it has one. Only when that leaves no
    // room at even the router's spacing does it bend.
    const wishOf = (
      row: (typeof all)[number],
      k: number,
      n: number
    ): { wish: number; weight: number; line?: [number, number] } => {
      if (row.fixed !== undefined) return { wish: row.fixed, weight: 1 };
      if (row.middle)
        return {
          wish:
            n === 1 && row.refs.length === 1 ? this.meet(row.ref, mid) : mid,
          weight: MIDDLE_WEIGHT,
        };
      const e = this.edges[row.ref >> 1] as Ed;
      const end = row.ref & 1;
      const straight = e.base.length === 2 && !e.failed;
      // An end of an edge bent by hand stays where the search put it, in
      // line with its waypoint.
      const held = e.req.waypoints?.length;
      const weight = straight || held ? 20 : 1;
      if (straight) {
        const line = this.line(e, end, s);
        const wish = e.t[1 - end] ?? lat(e.base[end ? 1 : 0] as Point, s);
        return line ? { wish, weight, line } : { wish, weight };
      }
      return {
        wish: held
          ? lat(e.base[end ? e.base.length - 1 : 0] as Point, s)
          : lo + ((k + 1) * (hi - lo)) / (n + 1),
        weight,
      };
    };
    // Where an end stands that goes by its place: a fixed end's, or that
    // of an end of an edge bent by hand that the search set in line with
    // its nearest bend.
    // The turn of such an end says nothing of its order: a step of a few
    // units towards a neighbour would put it on the wrong side of one that
    // stands where the spread would put it, and push it out of line.
    const placeOf = (row: (typeof all)[number]): number | undefined => {
      if (row.fixed !== undefined) return row.fixed;
      if (row.middle || row.refs.length > 1) return undefined;
      const e = this.edges[row.ref >> 1] as Ed;
      const end = row.ref & 1;
      const w = e.req.waypoints?.at(-end);
      if (!w || e.base.length < 3 || e.failed) return undefined;
      const t = lat(e.base[end ? e.base.length - 1 : 0] as Point, s);
      return t === lat(w, s) ? t : undefined;
    };
    // Those ends go among the others by their place, the others by where
    // they would go without them.
    const placedRows = all
      .map(row => ({ row, at: placeOf(row) }))
      .filter(
        (p): p is { row: (typeof all)[number]; at: number } =>
          p.at !== undefined
      )
      .sort((a, b) => a.at - b.at || a.row.ref - b.row.ref);
    if (placedRows.length > 0) {
      rows = rows.filter(row => placeOf(row) === undefined);
      const own = rows.map((row, k) => wishOf(row, k, rows.length).wish);
      const merged: typeof rows = [];
      let j = 0;
      rows.forEach((row, k) => {
        while (
          j < placedRows.length &&
          (placedRows[j] as { at: number }).at < (own[k] as number)
        )
          merged.push((placedRows[j++] as { row: (typeof all)[number] }).row);
        merged.push(row);
      });
      while (j < placedRows.length)
        merged.push((placedRows[j++] as { row: (typeof all)[number] }).row);
      rows = merged;
    }
    const n = rows.length;
    const weight: number[] = [];
    // Where each straight edge's end may sit and keep it straight.
    const lines: ([number, number] | undefined)[] = [];
    const wish = rows.map((row, k) => {
      const w = wishOf(row, k, n);
      weight.push(w.weight);
      lines.push(w.line);
      return w.wish;
    });
    const gap = Math.min(2 * this.o.spacing, (hi - lo) / (n + 1));
    // The ends of edges that have not changed hold their places, and the
    // others go round them; where there is no room, the held end nearest
    // the trouble lets go, one at a time. A fixed end always holds.
    const fixed = rows.map(row => row.fixed !== undefined);
    // A bus holds only when every end on it holds, at one place, and lets
    // go only whole.
    const held = rows.map(row => {
      if (row.fixed !== undefined) return row.fixed;
      let at: number | undefined;
      for (const ref of row.refs) {
        const e = this.edges[ref >> 1] as Ed;
        if (this.free.has(e.n)) return undefined;
        const v = lat(e.out[ref & 1 ? e.out.length - 1 : 0] as Point, s);
        if (at !== undefined && Math.abs(v - at) > 1e-9) return undefined;
        at = v;
      }
      return at;
    });
    // A straight edge's end whose line this side cannot reach will bend
    // whatever happens: it is spread as any other end, not held beside
    // that line, where it would leave a step of a few units.
    const bent = (k: number): boolean =>
      lines[k] !== undefined && !within(lines[k], lo + gap / 2, hi - gap / 2);
    // On a side shared about its middle, or with a fixed end, neighbours
    // keep what they draw apart (`apartOffsets`); where the side has no
    // room for it, the ends keep the plain gap.
    let off =
      n > 1 && rows.some(r => r.fixed !== undefined || r.middle)
        ? apartOffsets(
            rows.map(row => this.rowWidth(row.refs)),
            gap,
            this.o.spacing,
            hi - lo
          )
        : rows.map(() => 0);
    const shift = (v: number, k: number): number => v - (off[k] as number);
    let at: number[] | undefined;
    // The place of each end of an edge bent by hand that stands in line
    // with its bend. Such an end goes by its weight first, which keeps
    // straight edges beside it straight; when that moves it more than the
    // drawers' rounding, it holds its place as an end that has not changed
    // does, and lets go only when the others find no room round it.
    const bends = rows.map(row => placeOf(row));
    let pinned = false;
    // The room kept between ends round held ones. When only fixed ends
    // are left holding and still the others find no room, they are put
    // closer together, at last on top of one another: only the ends that
    // may move are squeezed.
    let room = gap;
    while (!at) {
      // Where the ends stand, less what each is placed along from it.
      const top = hi - (off[n - 1] ?? 0);
      const w0 = wish.map(shift);
      const l0 = lines.map((l, k): [number, number] | undefined =>
        l ? [shift(l[0], k), shift(l[1], k)] : undefined
      );
      // A bent end holds beside the ends that hold already only with room
      // between them; closer, it lets go.
      const hold = held.slice();
      if (pinned)
        bends.forEach((b, k) => {
          if (b === undefined || hold[k] !== undefined) return;
          if (hold.some(h => h !== undefined && Math.abs(h - b) < room - 1e-9))
            bends[k] = undefined;
          else hold[k] = b;
        });
      if (hold.every(h => h === undefined))
        at =
          n < 2
            ? w0.map((w, k) => {
                const [l, h] = within(l0[k], lo, top) ?? [lo, top];
                return Math.min(h, Math.max(l, w));
              })
            : (straightened(w0, l0, weight, lo, top, gap, this.o.spacing) ??
              (place(
                w0.map((w, k) =>
                  bent(k) ? shift(lo + ((k + 1) * (hi - lo)) / (n + 1), k) : w
                ),
                w0.map(() => lo + gap / 2),
                w0.map(() => top - gap / 2),
                gap,
                true,
                weight.map((w, k) => (bent(k) ? 1 : w))
              ) as number[]));
      else {
        const fit = fitAround(
          w0,
          hold.map((h, k) => (h === undefined ? undefined : shift(h, k))),
          lo + room / 2,
          top - room / 2,
          room,
          weight,
          fixed
        );
        if (typeof fit !== 'number') at = fit;
        else if (fit >= 0) {
          bends[fit] = undefined;
          if (held[fit] !== undefined) {
            held[fit] = undefined;
            for (const ref of (rows[fit] as (typeof rows)[number]).refs)
              this.free.add(ref >> 1);
          }
        } else if (off.some(o => o > 0)) off = rows.map(() => 0);
        else room = room > gap / 16 ? room / 2 : 0;
      }
      // Moved off its bend by more than rounding, a bent end holds its
      // place instead, and the ends are placed again round it.
      const got = at;
      if (
        got &&
        !pinned &&
        bends.some(
          (b, k) =>
            b !== undefined &&
            held[k] === undefined &&
            Math.abs((got[k] as number) + (off[k] as number) - b) > ROUNDING
        )
      ) {
        at = undefined;
        pinned = true;
      }
    }
    at = at.map((v, k) => {
      const placed = v + (off[k] as number);
      const b = bends[k];
      // Off its bend by no more than rounding, it stays in line.
      return b !== undefined && Math.abs(placed - b) <= ROUNDING ? b : placed;
    });
    rows.forEach((row, k) => {
      for (const ref of row.refs) {
        const e = this.edges[ref >> 1] as Ed;
        const end = ref & 1;
        if (row.fixed !== undefined) {
          e.placed[end] = true;
          continue;
        }
        if (held[k] !== undefined) continue;
        const base = lat(e.base[end ? e.base.length - 1 : 0] as Point, s);
        const t = Math.abs((at[k] as number) - base) < 1e-9 ? undefined : at[k];
        e.placed[end] = true;
        if (e.t[end] !== t) {
          e.t[end] = t;
          changed.push(e.n);
        }
      }
    });
    return changed;
  }

  /** Where an end alone on its side, wishing its middle `mid`, sits: the
   *  middle, unless the edge's other end is alone too on the facing side
   *  wishing its middle, and the two middles are out of line by less than
   *  the smallest step the corners can draw (twice the corner radius);
   *  then both give way by half and the edge is drawn straight. Facing a
   *  bus that is all there is on its side, which keeps its middle, this
   *  end gives way the whole step and the bus's lead goes on to it. */
  private meet(ref: number, mid: number): number {
    const e = this.edges[ref >> 1] as Ed;
    const end = ref & 1;
    const o = 1 - end;
    const s = e.sides[end] as number;
    const os = e.sides[o] as number;
    const r = o ? e.req.to : e.req.from;
    // Only a route that runs from one side to the other with one jog.
    if (
      os < 0 ||
      os !== ((s + 2) & 3) ||
      r.middle !== true ||
      e.failed ||
      e.base.length !== 4
    )
      return mid;
    const x = this.items[e.ends[o] as number] as Item;
    const theirs = this.groups.get((e.ends[o] as number) * 4 + os) ?? [];
    // The other end alone, or riding a bus that is all there is on its
    // side: a bus holds its middle, so this end alone gives way all of it.
    const bus = this.busOf(e, o);
    const onBus =
      bus !== undefined &&
      theirs.length > 1 &&
      theirs.every(t => {
        const f = this.edges[t >> 1] as Ed;
        return (t & 1 ? f.req.to : f.req.from).bus === bus;
      });
    if (theirs.length !== 1 && !onBus) return mid;
    const [lo, hi] =
      reach(x, os, true) ?? (reach(x, os, false) as [number, number]);
    const there = (lo + hi) / 2;
    const d = there - mid;
    if (d === 0 || Math.abs(d) >= 2 * this.o.cornerRadius) return mid;
    return onBus ? there : mid + d / 2;
  }

  /** Where along side `s` the end `end` of a straight edge may sit and
   *  leave it straight: the place its other end was given, when spreading
   *  gave it one, else the stretch the other end's side shares with this
   *  one (`within` cuts it to this side), half a spacing in from the
   *  other side's corners. */
  private line(e: Ed, end: number, s: number): [number, number] | undefined {
    const o = 1 - end;
    const os = e.sides[o] as number;
    if (e.placed[o] || os < 0 || this.exact(e, o)) {
      const p = e.t[o] ?? lat(e.base[o ? 1 : 0] as Point, s);
      return [p, p];
    }
    if ((os & 1) !== (s & 1)) return undefined;
    const x = this.items[e.ends[o] as number] as Item;
    const [fl, fh] =
      reach(x, os, true) ?? (reach(x, os, false) as [number, number]);
    const half = this.o.spacing / 2;
    if (fh - fl < 2 * half) return [(fl + fh) / 2, (fl + fh) / 2];
    return [fl + half, fh - half];
  }

  /** Builds the raw route from the base route and the spread positions. */
  private applySlides(e: Ed): void {
    if (e.failed || (e.t[0] === undefined && e.t[1] === undefined)) {
      this.setRaw(e, e.base);
      return;
    }
    let pts = e.base.map(p => ({ x: p.x, y: p.y }));
    const n = pts.length;
    const [s0, s1] = e.sides;
    // A straight route stays straight when its ends agree; otherwise it is
    // searched again between its two ports.
    let ok = true;
    if (n === 2) {
      const a = pts[0] as Point;
      const b = pts[1] as Point;
      const ta = e.t[0] ?? lat(a, s0 as number);
      let tb = e.t[1] ?? lat(b, s1 as number);
      // An end that took the other's place may differ from it by rounding.
      if (Math.abs(ta - tb) < 1e-9) tb = ta;
      ok = ta === tb;
      pts = [withLat(a, s0 as number, ta), withLat(b, s1 as number, tb)];
    } else {
      for (const end of [0, 1]) {
        const t = e.t[end];
        if (t === undefined) continue;
        const s = e.sides[end] as number;
        const i0 = end ? n - 1 : 0;
        const i1 = end ? n - 2 : 1;
        pts[i0] = withLat(pts[i0] as Point, s, t);
        pts[i1] = withLat(pts[i1] as Point, s, t);
      }
    }
    // Ports back onto the outline.
    for (const end of [0, 1]) {
      const t = e.t[end];
      if (t === undefined) continue;
      const x = this.items[e.ends[end] as number] as Item;
      if (x.frame || !x.outline) continue;
      const i0 = end ? pts.length - 1 : 0;
      const hit = outlineHit(x.outline, e.sides[end] as number, t);
      if (hit) pts[i0] = hit;
    }
    if (ok && this.slidOk(e, pts)) {
      this.setRaw(e, simplify(pts));
      return;
    }
    const found = this.search(e, e.base, e.t);
    this.setRaw(
      e,
      found
        ? unstair(this.ctx, found.points, this.fixedIndices(e, found.points))
        : e.base
    );
  }

  private slidOk(e: Ed, raw: Point[]): boolean {
    const pts = simplify(raw);
    const n = pts.length;
    if (n < 2 || backs(pts) > backs(e.base)) return false;
    const m = this.o.margin - 0.5;
    const len = (i: number): number => {
      const a = pts[i] as Point;
      const b = pts[i + 1] as Point;
      return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    };
    if (len(0) < e.runs[0] - 1e-9 || len(n - 2) < e.runs[1] - 1e-9)
      return false;
    for (let i = 0; i + 1 < n; i++) {
      const a = pts[i] as Point;
      const b = pts[i + 1] as Point;
      if (a.x !== b.x && a.y !== b.y) return false;
      const ends = i === 0 || i === n - 2;
      if (!clear(this.ctx, a, b, m, e.ends)) return false;
      // Away from its own ends, a route keeps out of them too.
      if (!ends && !clear(this.ctx, a, b, 0, [])) return false;
      // Nor into a stretch it is kept out of.
      for (const o of this.avoid) if (overlaps(segBox(a, b), o)) return false;
    }
    return true;
  }

  /* ---- Settling ---- */

  /** `kin` for a settling of `pts`, when any segment has kin. */
  private kinned(e: Ed, pts: Point[]): { kin?: (string | undefined)[] } {
    const kin = this.kinOf(e, pts);
    return kin ? { kin } : {};
  }

  /** The bus an end of `e` rides as it is routed now: its name when
   *  another end names it too and the end has its side. */
  private busOf(e: Ed, end: number): string | undefined {
    const name = (end ? e.req.to : e.req.from).bus;
    if (name === undefined || e.failed || (e.sides[end] as number) < 0)
      return undefined;
    return (this.riders.get(name) ?? 0) > 1 ? name : undefined;
  }

  /** For each segment of `pts`, a route of `e`, the kin it moves with
   *  when settled: the lead of a bus at either end (the segment at the
   *  end), else its bar (the next one). A route bent by hand shares only
   *  the lead: its bends stay where they were put, so it has no bar. */
  private kinOf(e: Ed, pts: Point[]): (string | undefined)[] | undefined {
    const names = [this.busOf(e, 0), this.busOf(e, 1)];
    if (names[0] === undefined && names[1] === undefined) return undefined;
    const n = pts.length;
    const out: (string | undefined)[] = [];
    for (let k = 0; k + 1 < n; k++) out.push(undefined);
    for (const end of [0, 1]) {
      const name = names[end];
      if (name !== undefined && n > 1) out[end ? n - 2 : 0] = `${name}\nlead`;
    }
    const bent = (e.req.waypoints?.length ?? 0) > 0;
    for (const end of [0, 1]) {
      const name = names[end];
      const k = end ? n - 3 : 1;
      if (bent || name === undefined || n < 3 || out[k] !== undefined) continue;
      // The bar names which end its lead is at: before it for the `from`
      // end, after it for the `to` end.
      out[k] = `${name}\nbar${end ? '>' : '<'}`;
    }
    return out;
  }

  /** Settles `list`, fitting it around `around`, which stays as it is. */
  private settleEdges(list: Ed[], around: Ed[] = []): void {
    // Of the edges that stay, only the segments that can share a corridor
    // with those that move matter, each on its own and pinned.
    const near = new Buckets();
    list.forEach((e, i) => {
      for (const b of e.boxes) near.add(i, grow(b, CHANNEL));
    });
    const still: Settling[] = [];
    for (const e of around)
      for (let k = 1; k < e.out.length && !e.failed; k++) {
        const a = e.out[k - 1] as Point;
        const b = e.out[k] as Point;
        if (near.query(segBox(a, b)).length) {
          // The piece keeps its kin, so a moving member of its bus is put
          // on its line rather than spread from it.
          const kin = this.kinOf(e, e.out)?.[k - 1];
          still.push({
            pts: [{ ...a }, { ...b }],
            runs: [0, 0],
            fixed: [0, 1],
            slide: [null, null],
            ends: [],
            ...(kin !== undefined && { kin: [kin] }),
          });
        }
      }
    const work: Settling[] = list.map(e => ({
      pts: e.raw.map(p => ({ x: p.x, y: p.y })),
      runs: e.runs,
      fixed: this.fixedIndices(e, e.raw),
      // An end may still slide along its side, to keep it off an edge
      // that ends on the facing side at the same place.
      slide: [0, 1].map(end => {
        const s = e.sides[end] as number;
        // A fixed end never slides, and an end that wishes the middle of
        // its side keeps the share of it spreading gave it.
        if (
          s < 0 ||
          this.exact(e, end) ||
          (end ? e.req.to : e.req.from).middle ||
          this.inward(e, end)
        )
          return null;
        const flat = reach(this.items[e.ends[end] as number] as Item, s, true);
        if (!flat) return null;
        const [lo, hi] = flat;
        const inset = Math.min(this.o.spacing, (hi - lo) / 4);
        return [lo + inset, hi - inset];
      }) as Settling['slide'],
      ends: e.ends,
      ...this.kinned(e, e.raw),
    }));
    nudge(this.ctx, [
      ...work.filter((_, i) => !(list[i] as Ed).failed),
      ...still,
    ]);
    list.forEach((e, i) => {
      let pts = (work[i] as Settling).pts;
      // Never let settling turn a route back on itself.
      if (backs(pts) > backs(e.raw)) pts = e.raw.map(p => ({ ...p }));
      // Ends that slid go back onto their outline.
      for (const end of [0, 1]) {
        const x = this.items[e.ends[end] as number] as Item;
        const s = e.sides[end] as number;
        if (!x.outline || x.frame || s < 0 || this.exact(e, end)) continue;
        const at = end ? pts.length - 1 : 0;
        const hit = outlineHit(x.outline, s, lat(pts[at] as Point, s));
        if (hit) pts[at] = hit;
      }
      e.out = pts;
      const label = e.req.label;
      if (label) e.slots = slotsOf(this.ctx, e.out, label, e.runs);
    });
  }

  /** The seeds and the edges with a segment that runs alongside one of
   *  theirs, close enough to share its corridor, in edge order. */
  private around(seeds: Set<number>): Ed[] {
    const all = new Set(seeds);
    for (const n of seeds) {
      const pts = (this.edges[n] as Ed).raw;
      for (let k = 1; k < pts.length; k++) {
        const a = pts[k - 1] as Point;
        const b = pts[k] as Point;
        const horiz = a.y === b.y;
        const s = segBox(a, b);
        const q = horiz
          ? { x: s.x, y: s.y - REACH, w: s.w, h: 2 * REACH }
          : { x: s.x - REACH, y: s.y, w: 2 * REACH, h: s.h };
        for (const id of this.segs.query(q)) {
          const m = id >> SEG_BITS;
          if (all.has(m)) continue;
          const [c, d] = this.segment(id);
          if ((c.y === d.y) === horiz && overlaps(segBox(c, d), q)) all.add(m);
        }
      }
    }
    return [...all].sort((a, b) => a - b).map(n => this.edges[n] as Ed);
  }

  /** Settles the `seeds` in their corridors, around the edges beside
   *  them, which stay. Where an edge that stayed is left lying on a
   *  settled one, it is settled too, up to `rounds` times; what is still
   *  left over waits for the full settle when the drag ends. */
  private settleNear(seeds: Set<number>, rounds: number): void {
    const waiting = (e: Ed): boolean => this.queued.has(e.n);
    let inner = seeds;
    for (let round = 0; round < rounds; round++) {
      // The seeds move; the edges in their corridors stay put.
      const near = this.around(inner);
      const moved = near.filter(e => inner.has(e.n) && !waiting(e));
      const still = near.filter(e => !moved.includes(e));
      this.settleEdges(moved, still);
      const lines = new Map<string, [number, number, string | undefined][]>();
      const each = (
        e: Ed,
        f: (key: string, lo: number, hi: number, kin?: string) => void
      ) => {
        const kin = this.kinOf(e, e.out);
        for (let k = 1; k < e.out.length; k++) {
          const a = e.out[k - 1] as Point;
          const b = e.out[k] as Point;
          const h = a.y === b.y;
          f(
            `${h ? 'h' : 'v'}${h ? a.y : a.x}`,
            Math.min(h ? a.x : a.y, h ? b.x : b.y),
            Math.max(h ? a.x : a.y, h ? b.x : b.y),
            kin?.[k - 1]
          );
        }
      };
      for (const e of moved)
        each(e, (key, lo, hi, kin) => {
          const list = lines.get(key);
          if (list) list.push([lo, hi, kin]);
          else lines.set(key, [[lo, hi, kin]]);
        });
      // The edges that stayed, changed earlier in this edit, and now share
      // a stretch of line with one that moved; kin on their shared run are
      // meant to.
      const hit = still.filter(f => {
        if (!this.free.has(f.n)) return false;
        let on = false;
        each(f, (key, lo, hi, kin) => {
          for (const [l, h, k] of lines.get(key) ?? [])
            if (
              Math.min(h, hi) - Math.max(l, lo) > 0.5 &&
              (kin === undefined || kin !== k)
            )
              on = true;
        });
        return on;
      });
      if (!hit.length) return;
      inner = new Set([...inner, ...hit.map(e => e.n)]);
    }
  }

  /* ---- Moving things ---- */

  move(changes: (Obstacle | Frame)[]): void {
    const fresh: { n: number; d: number }[] = [];
    for (const c of changes) {
      const i = this.byId.get(c.id);
      if (i === undefined) continue;
      const it = this.items[i] as Item;
      const old: Box = { x: it.x, y: it.y, w: it.w, h: it.h };
      this.shifted.add(i);
      if (!it.frame) this.index.remove(i, it);
      it.x = c.x;
      it.y = c.y;
      it.w = c.w;
      it.h = c.h;
      const dx = c.x - old.x;
      const dy = c.y - old.y;
      const outline = (c as Obstacle).outline;
      if (outline) it.outline = outline;
      else if (it.outline && c.w === old.w && c.h === old.h)
        it.outline = it.outline.map(poly =>
          poly.map(p => ({ x: p.x + dx, y: p.y + dy }))
        );
      else delete it.outline;
      if (!it.frame) this.index.add(i, it);
      const cx = c.x + c.w / 2;
      const cy = c.y + c.h / 2;
      for (const n of this.endsAt.get(i) ?? []) {
        const e = this.edges[n] as Ed;
        this.carry(e, i, dx, dy);
        const other = this.items[e.ends[e.ends[0] === i ? 1 : 0]] as Item;
        fresh.push({
          n,
          d:
            Math.abs(other.x + other.w / 2 - cx) +
            Math.abs(other.y + other.h / 2 - cy),
        });
      }
      if (it.frame) continue;
      // Edges the box now comes too close to are rerouted at once. Those
      // that went round where it was keep their routes.
      // Settling may have moved a drawn line up to a corridor away from
      // the raw route the index holds. The line as drawn decides, and for
      // an edge this edit changed, which is settled from its raw route
      // again, that route too.
      const near = new Set<number>();
      for (const id of this.segs.query(grow(it, this.o.margin + REACH)))
        near.add(id >> SEG_BITS);
      for (const n of [...near].sort((a, b) => a - b)) {
        const e = this.edges[n] as Ed;
        if (
          !this.passes(e.out, it) &&
          !(this.free.has(n) && this.passes(e.raw, it))
        )
          continue;
        if (!this.free.has(n) && !this.saved.has(n))
          this.saved.set(n, this.copy(e));
        fresh.push({ n, d: Number.POSITIVE_INFINITY });
      }
    }
    if (changes.length) this.unsettled = true;
    // Nearest first; those already waiting keep their place.
    fresh.sort((a, b) => a.d - b.d || a.n - b.n);
    for (const { n } of fresh)
      if (!this.queued.has(n)) {
        this.queued.add(n);
        this.queue.push(n);
      }
  }

  /** Carries the end of a waiting edge along with its moved box, so it
   *  stays attached until it is rerouted. */
  private carry(e: Ed, item: number, dx: number, dy: number): void {
    const pts = e.out.map(p => ({ x: p.x, y: p.y }));
    for (const end of [0, 1]) {
      if (e.ends[end] !== item || pts.length < 2) continue;
      const i0 = end ? pts.length - 1 : 0;
      const i1 = end ? pts.length - 2 : 1;
      const p0 = pts[i0] as Point;
      const p1 = pts[i1] as Point;
      const level = p0.y === p1.y;
      pts[i0] = { x: p0.x + dx, y: p0.y + dy };
      if (pts.length === 2) {
        const q = pts[i0] as Point;
        pts.splice(1, 0, level ? { x: p1.x, y: q.y } : { x: q.x, y: p1.y });
        continue;
      }
      if (pts.length > 3) {
        // The end's first corner moves with it, so its run keeps its
        // length; the next corner follows across.
        const i2 = end ? pts.length - 3 : 2;
        const p2 = pts[i2] as Point;
        pts[i1] = { x: p1.x + dx, y: p1.y + dy };
        pts[i2] = level ? { x: p2.x + dx, y: p2.y } : { x: p2.x, y: p2.y + dy };
      } else
        pts[i1] = level ? { x: p1.x, y: p1.y + dy } : { x: p1.x + dx, y: p1.y };
    }
    e.out = simplify(pts);
    // Its label slots belong to the route before.
    delete e.slots;
    this.free.add(e.n);
  }

  step(timeUp?: () => boolean): boolean {
    this.restore();
    return this.advance(timeUp, false);
  }

  /** Whether a line passes through, or closer than the clearance to, a
   *  box. */
  private passes(pts: Point[], b: Box): boolean {
    for (let k = 1; k < pts.length; k++)
      if (
        overlaps(
          segBox(pts[k - 1] as Point, pts[k] as Point),
          b,
          this.o.margin - 0.5
        )
      )
        return true;
    return false;
  }

  /** The edge as it is, to put back later. */
  private copy(e: Ed): Ed {
    return {
      ...e,
      sides: [...e.sides],
      t: [...e.t],
      placed: [...e.placed],
      runs: [...e.runs],
      boxes: [],
    };
  }

  /** Puts an edge back as `was` copied it, on the sides it used then. */
  private putBack(e: Ed, was: Ed): void {
    this.leaveGroups(e);
    Object.assign(e, { ...was, boxes: e.boxes });
    if (!was.slots) delete e.slots;
    for (const end of [0, 1]) {
      const side = e.sides[end] as number;
      if (side < 0) continue;
      const key = (e.ends[end] as number) * 4 + side;
      const list = this.groups.get(key);
      if (list) list.push(e.n * 2 + end);
      else this.groups.set(key, [e.n * 2 + end]);
    }
    this.setRaw(e, was.raw);
  }

  /** Puts back the routes of edges a moved box came near, once every box
   *  moved in this edit is clear of where they were. */
  private restore(): void {
    for (const [n, was] of this.saved) {
      let clearOf = true;
      for (const i of this.shifted) {
        const it = this.items[i] as Item;
        if (!it.frame && this.passes(was.out, it)) clearOf = false;
      }
      if (!clearOf) continue;
      this.putBack(this.edges[n] as Ed, was);
      this.saved.delete(n);
      this.free.delete(n);
      this.rough.delete(n);
      this.later.delete(n);
      if (this.queued.delete(n)) this.queue.splice(this.queue.indexOf(n), 1);
    }
  }

  reroute(ids: readonly string[]): void {
    for (const e of this.edges)
      if (ids.includes(e.req.id) && !this.queued.has(e.n)) {
        this.queued.add(e.n);
        this.queue.push(e.n);
        this.unsettled = true;
      }
  }

  commit(): void {
    this.free.clear();
    this.shifted.clear();
    this.saved.clear();
  }

  /** Reroutes marked edges; while dragging (`exact` false) with a search
   *  that is quicker and a little less thorough. */
  private advance(
    timeUp: (() => boolean) | undefined,
    exact: boolean
  ): boolean {
    if (!this.queue.length && !this.later.size) return true;
    // While dragging, crossing tolls are left out: they make the search
    // look much further for little gain in a route that lasts one frame.
    this.searcher.costs.greed = exact ? 1 : DRAG_GREED;
    this.searcher.costs.crossing = exact ? this.o.crossingCost : 0;
    const touched = new Set<number>(this.later);
    this.later.clear();
    const routed = new Set<number>();
    const keys = new Set<number>();
    while (this.queue.length && !(routed.size && timeUp?.())) {
      const n = this.queue.shift() as number;
      this.queued.delete(n);
      const e = this.edges[n] as Ed;
      // The sides the edge leaves, before and after, are spread again.
      const sides = (): void => {
        for (const end of [0, 1])
          if ((e.sides[end] as number) >= 0)
            keys.add((e.ends[end] as number) * 4 + (e.sides[end] as number));
      };
      sides();
      this.free.add(n);
      this.routeBase(e, e.base.length ? e.base : e.req.previous);
      if (exact) this.rough.delete(n);
      else this.rough.add(n);
      sides();
      routed.add(n);
      touched.add(n);
    }
    // On drop twice, so a straight edge's two ends agree on their line.
    const sorted = [...keys].sort((a, b) => a - b);
    for (const k of exact ? [...sorted, ...sorted] : sorted)
      for (const n of this.spread(k)) touched.add(n);
    // Edges still waiting keep the route carried along with their end;
    // their base belongs to where the box was. In a timed frame, edges
    // whose ports only moved along their side follow a few at a time, and
    // all of them wait when the frame's time is up.
    const late = timeUp?.();
    let slid = 0;
    for (const n of [...touched].sort((a, b) => a - b))
      if (this.queued.has(n)) touched.delete(n);
      else if (timeUp && !routed.has(n) && (late || ++slid > SLIDES)) {
        touched.delete(n);
        this.later.add(n);
      }
    for (const n of [...touched].sort((a, b) => a - b))
      this.applySlides(this.edges[n] as Ed);
    // While edges still wait, frames stay short: one round of settling,
    // and the rest once the queue is empty.
    const rest = this.queue.length + this.later.size;
    this.settleNear(touched, exact && !rest ? 3 : 2);
    return rest === 0;
  }

  settle(): RoutedEdge[] {
    if (!this.unsettled) return this.routes();
    this.restore();
    // Everything rerouted quickly while dragging is routed again exactly.
    for (const n of [...this.rough].sort((a, b) => a - b))
      if (!this.queued.has(n)) {
        this.queued.add(n);
        this.queue.push(n);
      }
    this.rough.clear();
    while (!this.advance(undefined, true)) {
      // Every marked edge, without a time limit.
    }
    // The routes that ride a bus with a changed one settle with it, so a
    // stagger left by a drag does not outlast the drop.
    const kin = new Set<string>();
    for (const n of this.free)
      for (const end of [0, 1]) {
        const name = this.busOf(this.edges[n] as Ed, end);
        if (name !== undefined) kin.add(name);
      }
    if (kin.size)
      for (const e of this.edges)
        for (const end of [0, 1]) {
          const name = this.busOf(e, end);
          if (name !== undefined && kin.has(name)) this.free.add(e.n);
        }
    this.settleFree(this.edges.filter(e => this.free.has(e.n)));
    this.unsettled = false;
    return this.routes();
  }
}

/** Whether two routes are the same points. */
function samePoints(a: Point[], b: Point[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const p = a[i] as Point;
    const q = b[i] as Point;
    if (p.x !== q.x || p.y !== q.y) return false;
  }
  return true;
}

/** Where side `s` of the item is straight and on its box: all of it for a
 *  box, the flat part of an outline that touches the side, or undefined
 *  when the outline only touches it at a point. An end can slide along
 *  this part and stay on the outline at the same depth. */
/** How two boxes lie apart: the gap between them across x and across y
 *  (negative where they overlap), and the offset of their centres. */
function apart(a: Box, b: Box): [number, number, number, number] {
  return [
    Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w),
    Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h),
    b.x + b.w / 2 - (a.x + a.w / 2),
    b.y + b.h / 2 - (a.y + a.h / 2),
  ];
}

/** The side of `a` that faces `b`: across the gap between them, and when
 *  they are apart on both axes, across the axis the diagram runs along
 *  (`rows`: left to right). */
function facing(a: Box, b: Box, rows: boolean): number {
  const [gx, gy, dx, dy] = apart(a, b);
  const across =
    gx > 0 && gy > 0
      ? rows
      : gx > 0 || (gy <= 0 && Math.abs(dx) >= Math.abs(dy));
  return across ? (dx >= 0 ? 0 : 2) : dy >= 0 ? 1 : 3;
}

function corners(b: Box): Point[] {
  return [
    { x: b.x, y: b.y },
    { x: b.x + b.w, y: b.y + b.h },
  ];
}

function boxOf(pts: Point[]): Box {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const p of pts) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function grow(b: Box, d: number): Box {
  return { x: b.x - d, y: b.y - d, w: b.w + 2 * d, h: b.h + 2 * d };
}

/** A pair of lines a fresh route leaves a quarter of the spacing apart or
 *  closer, at its closest, and what the repair found for it: `better`
 *  when searching one of them again, every other line as it is, would
 *  leave the diagram better, which the repair should have done; `no
 *  better` when a route was found for one and none was better; `no route`
 *  when neither line found one, or neither may move; `too many` when the
 *  diagram had too many squeezed lines to repair. For tests. */
export interface SqueezedPair {
  a: string;
  b: string;
  gap: number;
  why: 'better' | 'no better' | 'no route' | 'too many';
}

/** Routes `input` afresh and gives the pairs it leaves squeezed, as
 *  `SqueezedPair` says. For tests. */
export function squeezedPairs(
  input: RouteInput,
  options?: RouterOptions
): SqueezedPair[] {
  return squeezedOf(new Engine(input, options));
}

/** The pairs of free lines `r` leaves a quarter of the spacing apart or
 *  closer, each with what searching either line again as the repair does,
 *  every other line as it is, would give (see `SqueezedPair`). Outside
 *  the router's class, so that no page ships it. */
function squeezedOf(r: Engine): SqueezedPair[] {
  const list = r.edges.filter(e => r.free.has(e.n));
  const sep = r.o.spacing;
  const tight = r.tight(list);
  const capped = list.length === r.edges.length && tight.size > FRESH_REPAIRS;
  const closest = new Map<string, [Ed, Ed, number]>();
  for (const [s, t] of r.beside(list, r.still(list))) {
    const gap = t.c - s.c;
    if (gap > sep / 4) continue;
    const [a, b] = [r.edges[s.n] as Ed, r.edges[t.n] as Ed].sort(
      (x, y) => x.n - y.n
    ) as [Ed, Ed];
    const key = `${a.n} ${b.n}`;
    const was = closest.get(key);
    if (!was || gap < was[2]) closest.set(key, [a, b, gap]);
  }
  const out: SqueezedPair[] = [];
  for (const [a, b, gap] of closest.values()) {
    let why: SqueezedPair['why'] = capped ? 'too many' : 'no route';
    for (const e of capped ? [] : [a, b]) {
      const boxes = tight.get(e);
      if (!boxes) continue;
      const got = r.retry(e, boxes, list, false);
      if (got) why = 'better';
      else if (got === false && why === 'no route') why = 'no better';
    }
    out.push({ a: a.req.id, b: b.req.id, gap, why });
  }
  return out;
}

/** A router over `input` that has routed and settled every edge. */
export function createRouter(
  input: RouteInput,
  options?: RouterOptions
): Router {
  return new Engine(input, options);
}

/** Routes every edge of `input` once and settles them. */
export function routeEdges(
  input: RouteInput,
  options?: RouterOptions
): RoutedEdge[] {
  return new Engine(input, options).routes();
}
