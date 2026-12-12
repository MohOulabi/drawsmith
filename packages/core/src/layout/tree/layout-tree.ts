/* The tree layout: a tidy tree in rows, its connectors sharing a trunk.

   Everything is worked out facing down, as for `direction: 'TB'`, with
   "across" along a row and "down" from one row to the next, and turned to
   the document's direction at the end: `BT` mirrors it top to bottom, `LR`
   turns rows into columns, and `RL` is the mirror of `LR`, so a
   right-to-left document reads from its root on the right.

   Rows are by depth: every node of a depth stands on one row, as tall as
   its tallest node, with its top on the row's top. Between two rows runs
   each parent's bus: a line from the middle of the parent's lower side
   down to halfway, along to above each child, and down to the middle of
   the child's upper side, so the lines to all the children of one parent
   lie on one another where they are shared. A row's gap grows to hold
   what sits on its lines (labels, the tops of frames) and the straight run
   an arrowhead needs.

   Across, each subtree is packed against its neighbours' contours (see
   contour.ts), and a parent is centred over the first and last of its
   children. Siblings stand in the order of the edges from their parent,
   and the trees of a forest side by side in the order of their roots.

   A group that holds exactly one subtree gets a frame of its own: the
   subtree's contour becomes the frame's rectangle, so nothing else comes
   into it, and the rows leave room for its title. With `stackLeavesOver`, the
   leaf children of a parent that has more of them than that stand in a
   column, set in from a trunk that runs down from the parent, which keeps
   wide org charts and work breakdowns narrow.

   Only addition, subtraction, multiplication and division are used. */

import { type Rotated, rotatedBounds } from '../../geometry/angle';
import type {
  EdgePath,
  Geometry,
  GroupBox,
  NodeBox,
  Rect,
  Size,
  Sizes,
} from '../../geometry/types';
import type {
  DiagramDoc,
  DiagramEdge,
  Direction,
  Id,
  Point,
} from '../../model/types';
import { clipEnds, outlinesFor } from '../../routing/clip-ends';
import { headRun } from '../../routing/ends';
import { FRAME_PADDING } from '../../routing/frames';
import { routingOf } from '../../routing/routing-of';
import { DEFAULT_STROKE, headsOf } from '../../shapes/heads';
import type { ShapeRegistry } from '../../shapes/registry';
import {
  frameLeast,
  frameRoom,
  type Prepared,
  turned as withAngle,
} from '../graph';
import { withinLoadLimit } from '../load-limit';
import { type LayoutNote, layoutNote } from '../notes';
import { fitFrames } from '../positioned';
import type { Forest } from '../radial/tree';
import {
  type Contour,
  fill,
  merge,
  packFresh,
  packKept,
  reach,
  single,
} from './contour';
import { readTree } from './forest';
import {
  CLEAR,
  LABEL_PAD,
  SIBLING_GAP,
  STACK_GAP,
  STACK_INDENT,
  STEM,
  SUBTREE_GAP,
  TREE_GAP,
} from './metrics';

/** Shapes whose outline passes through the middle of every side of
 *  their box. */
const ON_SIDES: ReadonlySet<string> = new Set([
  'rect',
  'round',
  'stadium',
  'diamond',
  'ellipse',
  'circle',
]);

/** How far a loop the router could not draw bows out from its node. */
const LOOP = 20;

/** What the tree layout reads besides the document. */
export interface TreeOptions {
  /** The drawing on screen, for a diagram that grows. */
  previous?: Geometry | undefined;
  /** Stack the leaf children of a parent that has more than this many. */
  stackLeavesOver?: number | undefined;
}

/** A child of a parent as it is packed: one node, or a stack of leaves. */
interface Unit {
  ids: Id[];
  stack: boolean;
}

/** A box facing down: `u` across, `v` down, `a` its width across and `d`
 *  its height down. */
interface Flat {
  u: number;
  v: number;
  a: number;
  d: number;
}

/** A group framing one subtree, its insets facing down. */
interface Frame {
  id: Id;
  top: Id;
  size: number;
  /** Room before the top row, after the bottom, to the left and right. */
  near: number;
  far: number;
  left: number;
  right: number;
  minW: number;
}

/** The parts of a stack of leaves, relative to the top of its row and to
 *  its trunk. */
interface Stack {
  indent: number;
  width: number;
  height: number;
  /** Each leaf's top and the middle of its slot, down from the row's top. */
  tops: number[];
  mids: number[];
}

/** A tree laid out, before the edges that are not the tree's are routed. */
export interface PlacedTree {
  nodes: NodeBox[];
  groups: GroupBox[];
  /** The tree's own edges, in document order. */
  edges: EdgePath[];
  /** Every other drawn edge, in document order, still to be routed. */
  extras: DiagramEdge[];
  /** The box of every node and group; for a turned node, the box round it
   *  as drawn. */
  boxes: Map<Id, Rect>;
}

/** Geometry for a tree document, before rounding: the tree placed and its
 *  own edges drawn, then every other edge routed round it by the edge
 *  router, loaded on demand.
 *  @internal */
export async function layoutTree(
  doc: DiagramDoc,
  p: Prepared,
  sizes: Sizes,
  shapes: ShapeRegistry,
  notes: LayoutNote[],
  o: TreeOptions = {}
): Promise<{ nodes: NodeBox[]; groups: GroupBox[]; edges: EdgePath[] }> {
  const { nodes, groups, edges, extras, boxes } = placeTree(
    doc,
    p,
    shapes,
    notes,
    o
  );
  if (extras.length > 0) {
    const ends: GroupBox[] = [];
    for (const g of p.groups) {
      const b = boxes.get(g.id);
      if (b) ends.push({ id: g.id, ...b });
    }
    const { routeDoc } = await withinLoadLimit(
      import('../../routing'),
      'the edge router'
    );
    const routed = routeDoc(
      { ...doc, edges: extras.map(({ waypoints: _w, ...e }) => e) },
      { nodes, groups: ends },
      sizes,
      { shapes }
    );
    const byId = new Map(routed.map(e => [e.id, e]));
    const all: EdgePath[] = [];
    let i = 0;
    for (const e of p.edges) {
      if (e.hidden) continue;
      const tree = edges[i];
      if (tree && tree.id === e.id) {
        all.push(tree);
        i++;
      } else {
        const r = byId.get(e.id);
        if (r && r.points.length > 1) all.push(r);
        else {
          // The router found no way: a loop off the node's corner, or a
          // straight line, so the edge is still drawn.
          const a = boxes.get(e.from);
          const b = boxes.get(e.to);
          if (a && b)
            all.push({
              id: e.id,
              points: plainLine(a, b, [...boxes.values()]),
            });
        }
      }
    }
    const count = extras.length;
    notes.push(
      layoutNote(
        'tree-not-a-tree',
        `${count} edge${count === 1 ? ' does' : 's do'} not join a parent to its child (a second parent, a cycle, a loop, or a group end); ${count === 1 ? 'it was' : 'they were'} routed round the tree.`
      )
    );
    return { nodes, groups, edges: all };
  }
  return { nodes, groups, edges };
}

/** The tree placed and its own edges drawn, with no edge routed, so it
 *  runs synchronously; `layoutTree` routes the rest.
 *  @internal */
export function placeTree(
  doc: DiagramDoc,
  p: Prepared,
  shapes: ShapeRegistry,
  notes: LayoutNote[],
  o: TreeOptions = {}
): PlacedTree {
  const forest = readTree(p);
  const dir: Direction = doc.direction ?? 'TB';
  const turned = dir === 'LR' || dir === 'RL';
  // A turned node takes the room of the box round it as drawn.
  const size = (id: Id): Size => {
    const s = p.nodeSize.get(id) as Size;
    const angle = p.angles.get(id);
    if (angle === undefined) return s;
    const b = rotatedBounds({ x: 0, y: 0, w: s.w, h: s.h, angle });
    return { w: b.w, h: b.h };
  };
  const across = (s: Size) => (turned ? s.h : s.w);
  const down = (s: Size) => (turned ? s.w : s.h);
  const labelInto = (id: Id): Size | undefined => {
    const e = forest.treeEdge.get(id);
    return e && !e.hidden ? p.labels.get(e.id)?.label : undefined;
  };

  /* Depths, parents before children. */
  const depth = new Map<Id, number>();
  const order: Id[] = [];
  for (const r of forest.roots) {
    depth.set(r, 0);
    order.push(r);
  }
  for (let i = 0; i < order.length; i++) {
    const at = order[i] as Id;
    for (const c of forest.children.get(at) ?? []) {
      depth.set(c, (depth.get(at) as number) + 1);
      order.push(c);
    }
  }

  const frames = subtreeFrames(p, forest, dir, notes);
  const framesAt = new Map<Id, Frame[]>();
  for (const f of frames) {
    const list = framesAt.get(f.top);
    if (list) list.push(f);
    else framesAt.set(f.top, [f]);
  }

  /* The units under each parent: its children, with the leaves stacked
     when there are more of them than `stackLeavesOver`. */
  const n = o.stackLeavesOver;
  const units = new Map<Id, Unit[]>();
  const stacked = new Set<Id>();
  for (const id of order) {
    const kids = forest.children.get(id) ?? [];
    const leaves = kids.filter(
      c => (forest.children.get(c) ?? []).length === 0 && !framesAt.has(c)
    );
    const stack =
      n !== undefined && n >= 0 && leaves.length > n && leaves.length > 0;
    const list: Unit[] = [];
    for (const c of kids) {
      if (!stack || !leaves.includes(c)) list.push({ ids: [c], stack: false });
      else if (c === leaves[0]) list.push({ ids: leaves, stack: true });
    }
    if (stack) for (const c of leaves) stacked.add(c);
    units.set(id, list);
  }
  const stacks = new Map<Id, Stack>();
  for (const list of units.values())
    for (const u of list)
      if (u.stack) stacks.set(u.ids[0] as Id, stackOf(u.ids));

  function stackOf(ids: Id[]): Stack {
    let indent = STACK_INDENT;
    let width = 0;
    let height = 0;
    const tops: number[] = [];
    const mids: number[] = [];
    for (const id of ids) {
      const s = size(id);
      const l = labelInto(id);
      const e = forest.treeEdge.get(id) as DiagramEdge;
      const run =
        headRun(headsOf(e).to, e.style?.strokeWidth ?? DEFAULT_STROKE) ?? 0;
      indent = Math.max(indent, run, l ? across(l) + 2 * LABEL_PAD : 0);
      width = Math.max(width, across(s));
      const slot = Math.max(down(s), l ? down(l) : 0);
      if (height > 0) height += STACK_GAP;
      tops.push(height + (slot - down(s)) / 2);
      mids.push(height + slot / 2);
      height += slot;
    }
    return { indent, width: indent + width, height, tops, mids };
  }

  /* Rows. */
  let deepest = 0;
  for (const id of order) deepest = Math.max(deepest, depth.get(id) as number);
  const rowSize: number[] = new Array(deepest + 1).fill(0);
  for (const id of order)
    if (!stacked.has(id)) {
      const d = depth.get(id) as number;
      rowSize[d] = Math.max(rowSize[d] as number, down(size(id)));
    }

  /* Where each tree was drawn, facing down, when it grows. */
  const was = new Map<Id, Flat>();
  for (const b of o.previous?.nodes ?? [])
    if (p.nodeSize.has(b.id))
      was.set(b.id, flat(b.angle ? rotatedBounds(b as Rotated) : b, dir));
  const kept = was.size > 0;
  const prevTop: (number | undefined)[] = new Array(deepest + 1).fill(
    undefined
  );
  for (const id of order) {
    const w = was.get(id);
    if (!w || stacked.has(id)) continue;
    const d = depth.get(id) as number;
    const t = prevTop[d];
    if (t === undefined || w.v < t) prevTop[d] = w.v;
  }

  const runOf = (e: DiagramEdge, end: 'from' | 'to') =>
    headRun(headsOf(e)[end], e.style?.strokeWidth ?? DEFAULT_STROKE) ?? 0;
  /* The part of a child's line its arrowhead takes, below its label. */
  const headRoom = (e: DiagramEdge) =>
    p.labels.get(e.id)?.label ? runOf(e, 'to') : 0;
  const near = new Map<Id, number>();
  for (const f of frames) near.set(f.top, (near.get(f.top) ?? 0) + f.near);
  const stem: number[] = new Array(deepest + 1).fill(STEM);
  const baseDrop: number[] = new Array(deepest + 1).fill(STEM);
  for (const id of order) {
    const e = forest.treeEdge.get(id);
    if (!e) continue;
    const d = depth.get(id) as number;
    stem[d] = Math.max(stem[d] as number, runOf(e, 'from'));
    if (stacked.has(id)) continue;
    const l = labelInto(id);
    const need = Math.max(
      (near.get(id) ?? 0) +
        Math.max(STEM, l ? down(l) + 2 * LABEL_PAD + headRoom(e) : 0),
      runOf(e, 'to')
    );
    baseDrop[d] = Math.max(baseDrop[d] as number, need);
  }

  const rowTop: number[] = new Array(deepest + 1).fill(0);
  const busAt: number[] = new Array(deepest + 1).fill(0);
  const placeRows = (extra: Map<Id, number>) => {
    const drop = [...baseDrop];
    for (const [id, x] of extra) {
      const d = depth.get(id) as number;
      if (d > 0) drop[d] = Math.max(drop[d] as number, x);
    }
    for (let d = 0; d <= deepest; d++) {
      let top =
        d === 0
          ? 0
          : (rowTop[d - 1] as number) +
            (rowSize[d - 1] as number) +
            (stem[d] as number) +
            (drop[d] as number);
      const t = prevTop[d];
      if (t !== undefined && (d === 0 || t > top - 0.02)) top = t;
      rowTop[d] = top;
      busAt[d] = top - (drop[d] as number);
    }
  };
  placeRows(new Map());

  /* How far down each subtree reaches, and the frames' ends down. */
  const bottom = new Map<Id, number>();
  const topOf = (id: Id) => rowTop[depth.get(id) as number] as number;
  const frameEnds = new Map<Id, [number, number]>();
  const measureFrames = () => {
    for (let i = order.length - 1; i >= 0; i--) {
      const id = order[i] as Id;
      if (stacked.has(id)) continue;
      let b = topOf(id) + down(size(id));
      for (const u of units.get(id) ?? []) {
        const first = u.ids[0] as Id;
        b = Math.max(
          b,
          u.stack
            ? topOf(first) + (stacks.get(first) as Stack).height
            : (bottom.get(first) as number)
        );
      }
      bottom.set(id, b);
    }
    frameEnds.clear();
    for (const f of frames) {
      let t = topOf(f.top);
      let b = bottom.get(f.top) as number;
      for (const g of frames) {
        const e = frameEnds.get(g.id);
        if (!e || !inside(g, f)) continue;
        if (g.top === f.top) t = Math.min(t, e[0]);
        b = Math.max(b, e[1]);
      }
      t -= f.near;
      b += f.far;
      // A frame is as wide as its title; turned, that is down the page.
      if (dir === 'LR') b = Math.max(b, t + f.minW);
      if (dir === 'RL') t = Math.min(t, b - f.minW);
      frameEnds.set(f.id, [t, b]);
    }
  };
  /* Frames inside others first, so an outer frame holds what its inner
     ones reach. */
  const sizeOf = new Map<Id, Set<Id>>();
  function inside(inner: Frame, outer: Frame): boolean {
    if (inner === outer) return false;
    const a = sizeOf.get(inner.id) as Set<Id>;
    const b = sizeOf.get(outer.id) as Set<Id>;
    if (a.size > b.size || !b.has(inner.top)) return false;
    return a.size < b.size || outerOf(p, outer.id, inner.id);
  }
  for (const f of frames) sizeOf.set(f.id, subtreeIds(forest, f.top));
  const innerFirst = (a: Frame, b: Frame) =>
    a.size - b.size ||
    (outerOf(p, b.id, a.id) ? -1 : outerOf(p, a.id, b.id) ? 1 : 0);
  frames.sort(innerFirst);
  measureFrames();
  if (dir === 'RL' && frames.length > 0) {
    // A title wider than its subtree is deep makes the frame reach back
    // towards the parent: the row before it makes room.
    const extra = new Map<Id, number>();
    for (const f of frames) {
      const [t] = frameEnds.get(f.id) as [number, number];
      const reachBack = topOf(f.top) - t;
      if (reachBack > (near.get(f.top) ?? 0))
        extra.set(f.top, Math.max(extra.get(f.top) ?? 0, reachBack + STEM));
    }
    if (extra.size > 0) {
      placeRows(extra);
      measureFrames();
    }
  }

  /* The rows from `d` down that a part reaching down to `b` covers: a row
     is covered when the part comes within CLEAR of its bus. */
  const rowsTo = (d: number, b: number) => {
    let j = d + 1;
    while (j <= deepest && (busAt[j] as number) - CLEAR < b) j++;
    return j - d;
  };

  /* Contours, children before parents, and where each unit hangs. */
  const contour = new Map<Id, Contour>();
  const offsets = new Map<Id, number[]>();
  const want = new Map<Id, number>();
  const gap = (t: number) => (t === 0 ? SIBLING_GAP : SUBTREE_GAP);
  const unitWant = (u: Unit): number | undefined => {
    const first = u.ids[0] as Id;
    if (!u.stack) return want.get(first);
    const s = stacks.get(first) as Stack;
    let at: number | undefined;
    for (const id of u.ids) {
      const w = was.get(id);
      if (w && (at === undefined || w.u - s.indent < at)) at = w.u - s.indent;
    }
    return at;
  };
  for (let i = order.length - 1; i >= 0; i--) {
    const id = order[i] as Id;
    if (stacked.has(id)) continue;
    const list = units.get(id) ?? [];
    const cs: Contour[] = [];
    const wants: (number | undefined)[] = [];
    for (const u of list) {
      const first = u.ids[0] as Id;
      wants.push(unitWant(u));
      if (!u.stack) cs.push(contour.get(first) as Contour);
      else {
        const s = stacks.get(first) as Stack;
        const d = depth.get(first) as number;
        const c = single(0, s.width);
        fill(c, 0, s.width, rowsTo(d, topOf(first) + s.height));
        cs.push(c);
      }
    }
    // A node drawn before keeps its place; a new one with drawn children
    // is centred over them.
    const w = was.get(id);
    let mine = w ? w.u + w.a / 2 : undefined;
    if (mine === undefined) {
      const drawn = wants.filter((x): x is number => x !== undefined);
      if (drawn.length > 0)
        mine = ((drawn[0] as number) + (drawn[drawn.length - 1] as number)) / 2;
    }
    if (mine !== undefined) want.set(id, mine);
    const pos =
      mine === undefined
        ? packFresh(cs, gap)
        : packKept(
            cs,
            gap,
            wants.map(x => (x === undefined ? x : x - (mine as number)))
          );
    offsets.set(id, pos);
    const s = size(id);
    const half = across(s) / 2;
    const l = labelInto(id);
    const reachL = l ? Math.max(half, across(l) / 2) : half;
    const c = merge(cs, pos, -reachL, reachL);
    const fs = (framesAt.get(id) ?? []).sort(innerFirst);
    for (const f of fs) {
      let [x0, x1] = reach(c);
      x0 -= f.left;
      x1 += f.right;
      if (!turned) x1 = Math.max(x1, x0 + f.minW);
      const [, fb] = frameEnds.get(f.id) as [number, number];
      fill(c, x0, x1, rowsTo(depth.get(id) as number, fb));
    }
    contour.set(id, c);
  }

  /* The trees side by side, then every node's place across. */
  const rootCs = forest.roots.map(r => contour.get(r) as Contour);
  const rootPos =
    kept && forest.roots.some(r => want.has(r))
      ? packKept(
          rootCs,
          () => TREE_GAP,
          forest.roots.map(r => want.get(r))
        )
      : packFresh(rootCs, () => TREE_GAP);
  const attach = new Map<Id, number>();
  const trunk = new Map<Id, number>();
  forest.roots.forEach((r, i) => {
    attach.set(r, rootPos[i] as number);
  });
  const flats = new Map<Id, Flat>();
  for (const id of order) {
    if (stacked.has(id)) continue;
    const x = attach.get(id) as number;
    const s = size(id);
    flats.set(id, {
      u: x - across(s) / 2,
      v: topOf(id),
      a: across(s),
      d: down(s),
    });
    const pos = offsets.get(id) as number[];
    (units.get(id) ?? []).forEach((u, k) => {
      const ux = x + (pos[k] as number);
      const first = u.ids[0] as Id;
      if (!u.stack) {
        attach.set(first, ux);
        return;
      }
      trunk.set(first, ux);
      const st = stacks.get(first) as Stack;
      const top = topOf(first);
      u.ids.forEach((leaf, j) => {
        const ls = size(leaf);
        trunk.set(leaf, ux);
        flats.set(leaf, {
          u: ux + st.indent,
          v: top + (st.tops[j] as number),
          a: across(ls),
          d: down(ls),
        });
      });
    });
  }

  const boxes = new Map<Id, Rect>();
  for (const [id, f] of flats) boxes.set(id, unflat(f, dir));
  // A turned node's own box stands in the middle of the room it took.
  const own = new Map<Id, NodeBox>();
  const nodes: NodeBox[] = p.nodes.map(nd => {
    const room = boxes.get(nd.id) as Rect;
    const s = p.nodeSize.get(nd.id) as Size;
    const box = p.angles.has(nd.id)
      ? withAngle(p, {
          id: nd.id,
          x: room.x + (room.w - s.w) / 2,
          y: room.y + (room.h - s.h) / 2,
          w: s.w,
          h: s.h,
        })
      : withAngle(p, { id: nd.id, ...room });
    own.set(nd.id, box);
    return box;
  });
  const unbound = p.groups.map(({ x: _x, y: _y, w: _w, h: _h, ...g }) => g);
  const groups = fitFrames({ ...p, groups: unbound }, boxes, notes);

  /* The tree's edges. */
  const nodeById = new Map(p.nodes.map(nd => [nd.id, nd]));
  const outlines = outlinesFor(nodeById, shapes);
  // Every line ends in the middle of a side of its node's box, which is on
  // the outline already for these shapes: they need no clipping, which
  // would flatten each node's outline for nothing. A turned node's lines
  // end on its turned outline.
  const outlineOf = (id: Id) => {
    const box = own.get(id) as NodeBox;
    return box.angle === undefined &&
      ON_SIDES.has(nodeById.get(id)?.shape ?? 'rect')
      ? undefined
      : outlines(id, box);
  };
  const edges: EdgePath[] = [];
  const extras: DiagramEdge[] = [];
  for (const e of p.edges) {
    if (e.hidden) continue;
    if (forest.treeEdge.get(e.to) !== e) {
      extras.push(e);
      continue;
    }
    const pf = flats.get(e.from) as Flat;
    const cf = flats.get(e.to) as Flat;
    const px = attach.get(e.from) as number;
    const py = pf.v + pf.d;
    const isStacked = stacked.has(e.to);
    const bus = busAt[depth.get(e.to) as number] as number;
    const routing = routingOf(doc, e);
    const flatPts: Point[] = [];
    let own: [Point, Point];
    if (!isStacked) {
      const cx = cf.u + cf.a / 2;
      own = [
        { x: cx, y: bus },
        { x: cx, y: cf.v },
      ];
      // A line that is not square leaves its parent's row straight down,
      // so it cannot cross a taller neighbour there.
      const d = depth.get(e.from) as number;
      const below = {
        x: px,
        y: (rowTop[d] as number) + (rowSize[d] as number),
      };
      if (Math.abs(cx - px) <= 0.01)
        flatPts.push({ x: px, y: py }, { x: cx, y: cf.v });
      else if (routing === 'straight')
        flatPts.push({ x: px, y: py }, below, { x: cx, y: cf.v });
      else if (routing === 'curved') {
        flatPts.push({ x: px, y: py });
        cubic(
          flatPts,
          below,
          { x: px, y: bus },
          { x: cx, y: bus },
          { x: cx, y: cf.v }
        );
      } else
        flatPts.push(
          { x: px, y: py },
          { x: px, y: bus },
          { x: cx, y: bus },
          { x: cx, y: cf.v }
        );
    } else {
      const tx = trunk.get(e.to) as number;
      const my = cf.v + cf.d / 2;
      own = [
        { x: tx, y: my },
        { x: cf.u, y: my },
      ];
      const top = topOf(e.to);
      if (routing === 'straight') flatPts.push({ x: px, y: py }, own[1]);
      else if (routing === 'curved') {
        let from = { x: px, y: py };
        if (Math.abs(tx - px) > 0.01) {
          from = { x: tx, y: top };
          cubic(
            flatPts,
            { x: px, y: py },
            { x: px, y: bus },
            { x: tx, y: bus },
            from
          );
        }
        cubic(flatPts, from, { x: tx, y: my }, { x: tx, y: my }, own[1]);
      } else {
        flatPts.push({ x: px, y: py });
        if (Math.abs(tx - px) > 0.01)
          flatPts.push({ x: px, y: bus }, { x: tx, y: bus });
        flatPts.push(own[0], own[1]);
      }
    }
    const pts = tidyPoints(flatPts).map(q => unflatPoint(q, dir));
    const path: EdgePath = {
      id: e.id,
      points: clipEnds(pts, outlineOf(e.from), outlineOf(e.to)),
    };
    const ls = p.labels.get(e.id);
    if (ls?.label) {
      const l = ls.label;
      const la = across(l);
      const ld = down(l);
      let mid: Point;
      if (isStacked) mid = { x: (own[0].x + own[1].x) / 2, y: own[0].y };
      else {
        const end = cf.v - (near.get(e.to) ?? 0) - headRoom(e);
        const y = (bus + end) / 2;
        // A line from a parent off to the side that is not square crosses
        // the band aslant: the label goes where it crosses.
        mid = { x: own[0].x, y };
        if (routing !== 'orthogonal') mid.x = crossing(flatPts, y);
      }
      path.label = unflat(
        { u: mid.x - la / 2, v: mid.y - ld / 2, a: la, d: ld },
        dir
      );
    }
    if (ls?.fromLabel)
      path.fromLabel = beside(own, true, ls.fromLabel, dir, isStacked);
    if (ls?.toLabel)
      path.toLabel = beside(own, false, ls.toLabel, dir, isStacked);
    edges.push(path);
  }

  /* A frame holds the lines between its members too: a stack's trunk
     stands out to the side of its leaves. Inner frames first, so an outer
     one holds them. */
  const byGroup = new Map(groups.map(x => [x.id, x]));
  const byEdge = new Map(edges.map(x => [x.id, x]));
  const done: Frame[] = [];
  for (const f of frames) {
    const box = byGroup.get(f.id);
    if (!box) continue;
    const set = sizeOf.get(f.id) as Set<Id>;
    let [x0, y0, x1, y1] = [box.x, box.y, box.x + box.w, box.y + box.h];
    for (const id of set) {
      const e = forest.treeEdge.get(id);
      const path = e && set.has(e.from) ? byEdge.get(e.id) : undefined;
      for (const q of path?.points ?? []) {
        x0 = Math.min(x0, q.x - FRAME_PADDING);
        x1 = Math.max(x1, q.x + FRAME_PADDING);
        y0 = Math.min(y0, q.y - FRAME_PADDING);
        y1 = Math.max(y1, q.y + FRAME_PADDING);
      }
    }
    const [t, r, b, l] = frameRoom(p.titles.get(f.id), p.padding.get(f.id));
    for (const g of done) {
      const inner = byGroup.get(g.id);
      if (!inner || !inside(g, f)) continue;
      x0 = Math.min(x0, inner.x - l);
      y0 = Math.min(y0, inner.y - t);
      x1 = Math.max(x1, inner.x + inner.w + r);
      y1 = Math.max(y1, inner.y + inner.h + b);
    }
    Object.assign(box, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    boxes.set(f.id, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    done.push(f);
  }

  return { nodes, groups, edges, extras, boxes };
}

/** A line from the middle of `a` to the middle of `b` between their
 *  boxes, or a small loop off the top right corner when they are one. */
function plainLine(a: Rect, b: Rect, others: Rect[]): Point[] {
  if (a === b) {
    // A loop off whichever corner of the node is clear.
    const y = a.y + a.h / 2;
    for (const [sx, sy] of [
      [1, -1],
      [1, 1],
      [-1, -1],
      [-1, 1],
    ] as const) {
      const x = a.x + a.w / 2 + (sx * a.w) / 4;
      const side = sx > 0 ? a.x + a.w : a.x;
      const out = side + sx * LOOP;
      const edge = sy < 0 ? a.y : a.y + a.h;
      const far = edge + sy * LOOP;
      const room = {
        x: Math.min(x, out),
        y: Math.min(edge, far),
        w: Math.abs(out - x),
        h: Math.abs(far - edge),
      };
      const sideRoom = {
        x: Math.min(side, out),
        y: Math.min(far, y),
        w: LOOP,
        h: Math.abs(far - y),
      };
      const clear = others.every(
        o => o === a || (!touches(o, room) && !touches(o, sideRoom))
      );
      if (clear || (sy > 0 && sx < 0))
        return [
          { x, y: edge },
          { x, y: far },
          { x: out, y: far },
          { x: out, y },
          { x: side, y },
        ];
    }
  }
  const p = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const q = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  return [edgeOf(a, q, p), edgeOf(b, p, q)];
}

function touches(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  );
}

/** Where the line from `from` to the middle `to` of `r` meets its box. */
function edgeOf(r: Rect, from: Point, to: Point): Point {
  const dx = from.x - to.x;
  const dy = from.y - to.y;
  const sx = dx === 0 ? Number.POSITIVE_INFINITY : r.w / 2 / Math.abs(dx);
  const sy = dy === 0 ? Number.POSITIVE_INFINITY : r.h / 2 / Math.abs(dy);
  const t = Math.min(sx, sy, 1);
  return { x: to.x + dx * t, y: to.y + dy * t };
}

/** Where along a curve its points are taken: closer together at the
 *  ends, so the line the scene draws through them leaves and arrives along
 *  the curve's own direction there. */
const SAMPLES = [0, 0.08, 0.25, 0.5, 0.75, 0.92, 1];

/** Adds points on the cubic Bézier curve from `a` to `d` with control
 *  points `b` and `c`, leaving out `a` when `out` ends there already. */
function cubic(out: Point[], a: Point, b: Point, c: Point, d: Point): void {
  for (const t of SAMPLES) {
    const last = out[out.length - 1];
    if (t === 0 && last && last.x === a.x && last.y === a.y) continue;
    const u = 1 - t;
    const k0 = u * u * u;
    const k1 = 3 * u * u * t;
    const k2 = 3 * u * t * t;
    const k3 = t * t * t;
    out.push({
      x: k0 * a.x + k1 * b.x + k2 * c.x + k3 * d.x,
      y: k0 * a.y + k1 * b.y + k2 * c.y + k3 * d.y,
    });
  }
}

/** Across, where the line through `points` (which runs down) is at `y`. */
function crossing(points: Point[], y: number): number {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    if ((a.y - y) * (b.y - y) <= 0 && a.y !== b.y)
      return a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
  }
  return (points[points.length - 1] as Point).x;
}

/** `points` without repeats and without points in the middle of a
 *  straight run. */
function tidyPoints(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const q of points) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - q.x) + Math.abs(last.y - q.y) < 0.01)
      continue;
    const before = out[out.length - 2];
    if (
      before &&
      last &&
      ((before.x === last.x && last.x === q.x) ||
        (before.y === last.y && last.y === q.y))
    )
      out[out.length - 1] = q;
    else out.push(q);
  }
  return out;
}

/** A box facing down from a box as drawn. */
function flat(r: Rect, dir: Direction): Flat {
  if (dir === 'BT') return { u: r.x, v: -(r.y + r.h), a: r.w, d: r.h };
  if (dir === 'LR') return { u: r.y, v: r.x, a: r.h, d: r.w };
  if (dir === 'RL') return { u: r.y, v: -(r.x + r.w), a: r.h, d: r.w };
  return { u: r.x, v: r.y, a: r.w, d: r.h };
}

/** The box as drawn of a box facing down. */
function unflat(f: Flat, dir: Direction): Rect {
  if (dir === 'BT') return { x: f.u, y: -(f.v + f.d), w: f.a, h: f.d };
  if (dir === 'LR') return { x: f.v, y: f.u, w: f.d, h: f.a };
  if (dir === 'RL') return { x: -(f.v + f.d), y: f.u, w: f.d, h: f.a };
  return { x: f.u, y: f.v, w: f.a, h: f.d };
}

function unflatPoint(q: Point, dir: Direction): Point {
  if (dir === 'BT') return { x: q.x, y: -q.y };
  if (dir === 'LR') return { x: q.y, y: q.x };
  if (dir === 'RL') return { x: -q.y, y: q.x };
  return q;
}

/** An end label's box: beside the part of the line that is the child's
 *  own, at its parent's end or its child's. */
function beside(
  own: [Point, Point],
  atStart: boolean,
  s: Size,
  dir: Direction,
  stacked: boolean
): Rect {
  const turned = dir === 'LR' || dir === 'RL';
  const a = turned ? s.h : s.w;
  const d = turned ? s.w : s.h;
  const [p, q] = own;
  const f: Flat = stacked
    ? {
        u: atStart ? p.x + 4 : q.x - 4 - a,
        v: p.y - d - 2,
        a,
        d,
      }
    : { u: p.x + 4, v: atStart ? p.y + 2 : q.y - d - 2, a, d };
  return unflat(f, dir);
}

/** The ids of the subtree of `root`. */
function subtreeIds(forest: Forest, root: Id): Set<Id> {
  const out = new Set<Id>();
  const stack = [root];
  while (stack.length > 0) {
    const at = stack.pop() as Id;
    out.add(at);
    for (const c of forest.children.get(at) ?? []) stack.push(c);
  }
  return out;
}

/** Whether group `outer` holds group `inner`. */
function outerOf(p: Prepared, outer: Id, inner: Id): boolean {
  let at = p.groupParent.get(inner);
  for (let n = 0; at !== undefined && n < 1_000; n++) {
    if (at === outer) return true;
    at = p.groupParent.get(at);
  }
  return false;
}

/**
 * The drawn groups that hold exactly one subtree, with the room their
 * frames need, facing down. A drawn group whose members are not one
 * subtree gets a note: its frame is fitted round its members where they
 * fall, and may cover other nodes.
 */
function subtreeFrames(
  p: Prepared,
  forest: Forest,
  dir: Direction,
  notes: LayoutNote[]
): Frame[] {
  const members = new Map<Id, Set<Id>>();
  for (const [node, group] of p.nodeGroup) {
    let at: Id | undefined = group;
    for (let n = 0; at !== undefined && n < 1_000; n++) {
      const set = members.get(at);
      if (set) set.add(node);
      else members.set(at, new Set([node]));
      at = p.groupParent.get(at);
    }
  }
  const out: Frame[] = [];
  for (const g of p.groups) {
    if (!p.drawn.has(g.id)) continue;
    const set = members.get(g.id);
    if (!set) continue;
    const tops = [...set].filter(id => {
      const up = forest.parent.get(id);
      return up === undefined || !set.has(up);
    });
    const top = tops.length === 1 ? (tops[0] as Id) : undefined;
    if (top === undefined || subtreeIds(forest, top).size !== set.size) {
      notes.push(
        layoutNote(
          'tree-group-not-subtree',
          `Group ${JSON.stringify(g.id)} does not hold one whole subtree, so its frame was fitted round its members where the tree put them and may cover other nodes.`,
          g.id
        )
      );
      continue;
    }
    const title = p.titles.get(g.id);
    const pad = p.padding.get(g.id);
    const [t, r, b, l] = frameRoom(title, pad);
    const minW = frameLeast(title, pad);
    const f = { id: g.id, top, size: set.size, minW };
    if (dir === 'BT') out.push({ ...f, near: b, far: t, left: l, right: r });
    else if (dir === 'LR')
      out.push({ ...f, near: l, far: r, left: t, right: b });
    else if (dir === 'RL')
      out.push({ ...f, near: r, far: l, left: t, right: b });
    else out.push({ ...f, near: t, far: b, left: l, right: r });
  }
  return out;
}
