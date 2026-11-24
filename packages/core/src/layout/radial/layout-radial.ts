/* The radial layout: a mind map drawn the way people draw one by hand.

   The root sits in the middle. Its children, the first-level branches, are
   split into a right half and a left half, and each branch grows outwards
   from there, its children stacked top to bottom, their children further
   out again. Text stays horizontal, so branches on the right read towards
   the right and those on the left towards the left.

   Each subtree gets a band of its own: a horizontal strip as tall as the
   larger of its node and its children's bands stacked, with room for the
   frame of a group that holds exactly that subtree and for the label of the
   edge into it. Bands of siblings never share a strip, and a child always
   starts beyond the right (or left) edge of its parent, so no two nodes can
   overlap whatever their sizes, and long labels only make bands taller or
   gaps wider.

   The branches go round the root clockwise in document order: the first
   ones down the right side from the top, the rest up the left side from
   the bottom. Where the split falls is chosen to make the two sides as
   near the same height as a contiguous split allows. Branches whose band
   is clear of the root's height are pulled in towards the vertical line
   through the root, more the further out they are, so the map rounds off
   like an ellipse instead of standing as two rectangles. `direction: 'RL'`
   mirrors the whole map: the first branch starts on the left.

   Only addition, subtraction, multiplication and division are used, so the
   numbers are the same in every engine before `finish` rounds them. */

import type {
  EdgePath,
  Geometry,
  GroupBox,
  NodeBox,
  Rect,
  Size,
} from '../../geometry/types';
import { radialShape } from '../../model/tree-doc';
import type { DiagramDoc, DiagramEdge, Id, Point } from '../../model/types';
import type { LayoutEngine } from '../../parts/layouts';
import { clipEnds, outlinesFor } from '../../routing/clip-ends';
import { insideOutline, type OutlinePolygon } from '../../shapes/outline';
import type { ShapeRegistry } from '../../shapes/registry';
import {
  FRAME_PADDING,
  frameInsets,
  frameMinWidth,
  type Prepared,
  prepare,
} from '../graph';
import { type LayoutNote, layoutNote } from '../notes';
import { fitFrames } from '../positioned';
import { placeKept } from './kept';
import {
  BRANCH_GAP,
  CENTER_GAP,
  LABEL_PAD,
  LEVEL_GAP,
  LOOP_REACH,
  ROOT_CLEARANCE,
  ROOT_GAP,
  SIBLING_GAP,
  TREE_GAP,
} from './metrics';
import { type Forest, readForest } from './tree';

/** Room around a subtree for the frames of the groups that hold exactly
 *  that subtree: `[top, right, bottom, left]`. */
type Pads = [number, number, number, number];

/** What the placement of one tree needs to know. */
interface Ctx {
  p: Prepared;
  forest: Forest;
  size: (id: Id) => Size;
  pads: Map<Id, Pads>;
  /** The band of each node's subtree, measured once. */
  band: Map<Id, number>;
  /** Each node's depth in its tree. */
  depth: Map<Id, number>;
  /** Every first-level branch on one side (`DiagramDoc.oneSided`). */
  oneSided: boolean;
}

/** A placed tree, in its own coordinates with the root's centre at 0, 0. */
interface Placed {
  boxes: Map<Id, Rect>;
  /** Each tree edge's points (unclipped) and label box, by child id. */
  edges: Map<Id, { points: Point[]; label?: Rect }>;
}

const NO_PADS: Pads = [0, 0, 0, 0];

/**
 * The radial layout as a layout engine, on the terms a host's own has: it
 * reads the document, the sizes and the drawing before, and returns a
 * place for every node, a route for every line it draws and its notes.
 * The caller fits the frames round where their members fell, so the
 * bounds a group carries from an earlier drawing are taken off.
 * @internal
 */
export const radialLayout: LayoutEngine = {
  name: 'radial',
  async run(doc, o) {
    const notes: LayoutNote[] = [];
    // What sizing left out is the caller's to note, not this layout's.
    const p = prepare(doc, o.sizes, o.shapes, []);
    const laid = layoutRadial(doc, p, o.shapes, notes, o.previous);
    const at = new Map(laid.nodes.map(b => [b.id, b]));
    return {
      doc: {
        ...doc,
        nodes: doc.nodes.map(n => {
          const b = at.get(n.id);
          return b ? { ...n, x: b.x, y: b.y } : n;
        }),
        ...(doc.groups
          ? {
              groups: doc.groups.map(
                ({ x: _x, y: _y, w: _w, h: _h, ...g }) => g
              ),
            }
          : {}),
      },
      edges: laid.edges,
      // The caller fits the frames again round the places given, and
      // notes those it cannot draw.
      notes: notes.filter(n => n.code !== 'empty-group'),
    };
  },
};

/** Geometry for a radial document, before rounding. With `previous`, the
 *  drawing on screen, a tree whose root is drawn there grows from it and
 *  any other tree stands to its right.
 *  @internal */
export function layoutRadial(
  doc: DiagramDoc,
  p: Prepared,
  shapes: ShapeRegistry,
  notes: LayoutNote[],
  previous?: Geometry
): { nodes: NodeBox[]; groups: GroupBox[]; edges: EdgePath[] } {
  const forest = readForest(p);
  const size = (id: Id) => p.nodeSize.get(id) as Size;
  const pads = subtreeGroups(p, forest, notes);
  const ctx: Ctx = {
    p,
    forest,
    size,
    pads,
    band: new Map(),
    depth: new Map(),
    oneSided: doc.oneSided === true,
  };
  for (const root of forest.roots) measureBands(ctx, root);

  const mirror = doc.direction === 'RL';
  const boxes = new Map<Id, Rect>();
  const treePoints = new Map<Id, { points: Point[]; label?: Rect }>();
  /* Trees stand side by side in root order, read from the side the first
     branch starts on, their roots' centres on one horizontal line. */
  const order = mirror ? [...forest.roots].reverse() : forest.roots;
  const was = previous && new Map(previous.nodes.map(n => [n.id, n]));
  const keptRoots = order.filter(root => was?.has(root));
  let left = 0;
  let level = 0;
  for (const root of keptRoots) {
    const r = (was as Map<Id, Rect>).get(root) as Rect;
    const t = placeGrown(ctx, root, mirror, was as Map<Id, Rect>);
    const ext = extent(ctx, t, root);
    const dx = r.x + r.w / 2;
    const dy = r.y + r.h / 2;
    if (root === keptRoots[0]) level = dy;
    moveTree(t, dx, dy, boxes, treePoints);
    left = Math.max(left, dx + ext.x + ext.w + TREE_GAP);
  }
  for (const root of order) {
    if (was?.has(root)) continue;
    const t = placeTree(ctx, root, mirror);
    const ext = extent(ctx, t, root);
    moveTree(t, left - ext.x, level, boxes, treePoints);
    left += ext.w + TREE_GAP;
  }

  const nodes: NodeBox[] = p.nodes.map(n => ({
    id: n.id,
    ...(boxes.get(n.id) as Rect),
  }));
  // Frames are fitted around where their members ended up; bounds a group
  // carries are from an earlier drawing and are not kept.
  const unbound = p.groups.map(({ x: _x, y: _y, w: _w, h: _h, ...g }) => g);
  const groups = fitFrames({ ...p, groups: unbound }, boxes, notes);

  // A topic that names no shape is drawn rounded (a mind map's look), and
  // its lines end on that outline; a leaf drawn on a line takes its
  // branch at the line's near end.
  const nodeById = new Map(
    p.nodes.map(n => [n.id, p.underline.has(n.id) ? n : radialShape(n)])
  );
  const outlineOf = outlinesFor(nodeById, shapes);
  const edges: EdgePath[] = [];
  let extras = 0;
  for (const e of p.edges) {
    if (e.hidden) continue;
    const tree =
      forest.treeEdge.get(e.to) === e ? treePoints.get(e.to) : undefined;
    let points: Point[] | undefined;
    let label: Rect | undefined;
    if (tree) {
      points = tree.points;
      label = tree.label;
    } else {
      points = extraPoints(e, boxes);
      if (points) extras++;
    }
    if (!points) continue;
    const from = boxes.get(e.from);
    const to = boxes.get(e.to);
    if (!from || !to) continue;
    const fromOutline = outlineOf(e.from, from);
    const toOutline = outlineOf(e.to, to);
    const clipped = clipEnds(
      trimInside(points, fromOutline, toOutline),
      fromOutline,
      toOutline
    );
    if (!nodeById.has(e.from)) clipToBox(clipped, true, from);
    if (!nodeById.has(e.to)) clipToBox(clipped, false, to);
    // A branch into a leaf drawn on a line ends where the line starts,
    // which is on the box already.
    if (tree && p.underline.has(e.to) && clipped.length > 1)
      clipped[clipped.length - 1] = points[points.length - 1] as Point;
    const path: EdgePath = { id: e.id, points: clipped };
    const sizes = p.labels.get(e.id);
    if (sizes?.label)
      path.label = label ?? centerdOn(chordMiddle(clipped), sizes.label);
    if (sizes?.fromLabel)
      path.fromLabel = besideEnd(clipped, true, sizes.fromLabel);
    if (sizes?.toLabel) path.toLabel = besideEnd(clipped, false, sizes.toLabel);
    edges.push(path);
  }
  if (extras > 0)
    notes.push(
      layoutNote(
        'radial-not-a-tree',
        `${extras} edge${extras === 1 ? ' does' : 's do'} not join a parent to its child (a second parent, a cycle, a loop, or a group end); ${extras === 1 ? 'it was' : 'they were'} drawn as plain curves over the tree.`
      )
    );
  return { nodes, groups, edges };
}

/**
 * The drawn groups that hold exactly one subtree, and the room their frames
 * need around it, by the subtree's root. A drawn group whose members are
 * not one subtree gets a note: its frame is fitted around its members where
 * they fall, and may cover other branches.
 */
function subtreeGroups(
  p: Prepared,
  forest: Forest,
  notes: LayoutNote[]
): Map<Id, Pads> {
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
  const pads = new Map<Id, Pads>();
  for (const g of p.groups) {
    if (!p.drawn.has(g.id)) continue;
    const set = members.get(g.id);
    if (!set) continue;
    const tops = [...set].filter(id => {
      const up = forest.parent.get(id);
      return up === undefined || !set.has(up);
    });
    const top = tops.length === 1 ? (tops[0] as Id) : undefined;
    if (top === undefined || subtreeSize(forest, top) !== set.size) {
      notes.push(
        layoutNote(
          'radial-group-not-subtree',
          `Group ${JSON.stringify(g.id)} does not hold one whole branch, so its frame was fitted around its members where the branches put them and may cover other nodes.`,
          g.id
        )
      );
      continue;
    }
    const [t, r, b, l] = frameInsets(p.titles.get(g.id));
    const now = pads.get(top) ?? NO_PADS;
    pads.set(top, [now[0] + t, now[1] + r, now[2] + b, now[3] + l]);
  }
  return pads;
}

function subtreeSize(forest: Forest, root: Id): number {
  let count = 0;
  const stack = [root];
  while (stack.length > 0) {
    const at = stack.pop() as Id;
    count++;
    for (const c of forest.children.get(at) ?? []) stack.push(c);
  }
  return count;
}

/** The label size of the edge into `id` from its parent, if it has one. */
function labelInto(ctx: Ctx, id: Id): Size | undefined {
  const e = ctx.forest.treeEdge.get(id);
  return e && !e.hidden ? ctx.p.labels.get(e.id)?.label : undefined;
}

/** The horizontal room between a node and its child `id`: the usual gap
 *  for the curve, and on top of it the child's frames and the label of
 *  the edge into it, which sit on a straight run just before the child. */
function gapBefore(ctx: Ctx, id: Id, fromRoot: boolean): number {
  const base = fromRoot ? ROOT_GAP : LEVEL_GAP;
  const frames = (ctx.pads.get(id) ?? NO_PADS)[3];
  const label = labelInto(ctx, id);
  return base + frames + (label ? label.w + 2 * LABEL_PAD : 0);
}

/** Vertical room between two siblings at `depth`. */
function siblingGap(depth: number): number {
  return depth === 1 ? BRANCH_GAP : SIBLING_GAP;
}

/** Measures the band of every subtree from `root` down, without recursion,
 *  so a very deep map cannot overflow the stack. */
function measureBands(ctx: Ctx, root: Id): void {
  const order: Id[] = [root];
  ctx.depth.set(root, 0);
  for (let i = 0; i < order.length; i++) {
    const at = order[i] as Id;
    const d = ctx.depth.get(at) as number;
    for (const c of ctx.forest.children.get(at) ?? []) {
      ctx.depth.set(c, d + 1);
      order.push(c);
    }
  }
  for (let i = order.length - 1; i >= 0; i--) {
    const at = order[i] as Id;
    const kids = ctx.forest.children.get(at) ?? [];
    let span = 0;
    for (const c of kids) span += ctx.band.get(c) as number;
    if (kids.length > 1)
      span += siblingGap((ctx.depth.get(at) as number) + 1) * (kids.length - 1);
    const label = labelInto(ctx, at);
    const inner = Math.max(ctx.size(at).h, label ? label.h : 0, span);
    const [t, , b] = ctx.pads.get(at) ?? NO_PADS;
    ctx.band.set(at, inner + t + b);
  }
}

/** Splits the first-level branches into the right side (the first `k`) and
 *  the left side (the rest), with the heights of the two sides as near
 *  equal as a contiguous split allows; on a tie, more go to the right. */
function split(ctx: Ctx, kids: Id[]): number {
  const total = stackHeight(ctx, kids);
  let best = kids.length;
  let bestDiff = total;
  for (let k = kids.length; k >= 0; k--) {
    const right = stackHeight(ctx, kids.slice(0, k));
    const diff = Math.abs(right - stackHeight(ctx, kids.slice(k)));
    if (diff < bestDiff) {
      best = k;
      bestDiff = diff;
    }
  }
  return best;
}

function stackHeight(ctx: Ctx, ids: Id[]): number {
  let h = 0;
  for (const id of ids) h += ctx.band.get(id) as number;
  return ids.length > 1 ? h + BRANCH_GAP * (ids.length - 1) : h;
}

/** Lays out one tree with its root's centre at 0, 0. */
function placeTree(ctx: Ctx, root: Id, mirror: boolean): Placed {
  const out: Placed = { boxes: new Map(), edges: new Map() };
  const rs = ctx.size(root);
  const rootBox = { x: -rs.w / 2, y: -rs.h / 2, w: rs.w, h: rs.h };
  out.boxes.set(root, rootBox);
  const kids = ctx.forest.children.get(root) ?? [];
  const k = ctx.oneSided ? kids.length : split(ctx, kids);
  // The left side goes up from the bottom, so it is stacked reversed.
  const sides: [Id[], boolean][] = [
    [kids.slice(0, k), false],
    [kids.slice(k).reverse(), true],
  ];
  for (const [side, onLeft] of sides) {
    if (side.length === 0) continue;
    // The root's box is symmetric about 0, so mirroring leaves it as it is.
    const local: Placed = {
      boxes: new Map([[root, rootBox]]),
      edges: new Map(),
    };
    placeSide(ctx, root, side, local);
    // Everything was placed facing right; the left side is its mirror.
    flipInto(local, out, onLeft !== mirror);
  }
  return out;
}

/** Moves a placed tree by `dx`, `dy` into `boxes` and `points`. */
function moveTree(
  t: Placed,
  dx: number,
  dy: number,
  boxes: Map<Id, Rect>,
  points: Map<Id, { points: Point[]; label?: Rect }>
): void {
  for (const [id, b] of t.boxes)
    boxes.set(id, { ...b, x: b.x + dx, y: b.y + dy });
  for (const [id, e] of t.edges)
    points.set(id, {
      points: e.points.map(q => ({ x: q.x + dx, y: q.y + dy })),
      ...(e.label
        ? { label: { ...e.label, x: e.label.x + dx, y: e.label.y + dy } }
        : {}),
    });
}

/** Lays out one tree grown from the boxes on screen, with its root's
 *  centre at 0, 0. */
function placeGrown(
  ctx: Ctx,
  root: Id,
  mirror: boolean,
  was: Map<Id, Rect>
): Placed {
  const kept = placeKept(
    {
      forest: ctx.forest,
      size: ctx.size,
      band: ctx.band,
      depth: ctx.depth,
      pads: id => {
        const [t, , b] = ctx.pads.get(id) ?? NO_PADS;
        return [t, b];
      },
      half: id => Math.max(ctx.size(id).h, labelInto(ctx, id)?.h ?? 0) / 2,
      gapBefore: (id, fromRoot) => gapBefore(ctx, id, fromRoot),
      siblingGap,
      oneSided: ctx.oneSided,
    },
    root,
    was,
    mirror
  );
  const out: Placed = { boxes: new Map(), edges: new Map() };
  for (const side of [kept.first, kept.second]) {
    const local: Placed = { boxes: side.boxes, edges: new Map() };
    for (const id of side.ids) {
      const up = ctx.forest.parent.get(id);
      if (up !== undefined)
        local.edges.set(
          id,
          edgeInto(ctx, id, side.boxes.get(id) as Rect, up, local)
        );
    }
    flipInto(local, out, (side === kept.first) === mirror);
  }
  return out;
}

/** Copies one side placed facing right into `out`, mirrored when `flip`. */
function flipInto(local: Placed, out: Placed, flip: boolean): void {
  for (const [id, b] of local.boxes)
    out.boxes.set(id, flip ? { ...b, x: -b.x - b.w } : b);
  for (const [id, e] of local.edges)
    out.edges.set(
      id,
      flip
        ? {
            points: e.points.map(q => ({ x: -q.x, y: q.y })),
            ...(e.label
              ? { label: { ...e.label, x: -e.label.x - e.label.w } }
              : {}),
          }
        : e
    );
}

/** Places the branches of one side, facing right, top to bottom. */
function placeSide(ctx: Ctx, root: Id, side: Id[], out: Placed): void {
  const rs = ctx.size(root);
  const height = stackHeight(ctx, side);
  const tops: number[] = [];
  let top = -height / 2;
  for (const id of side) {
    tops.push(top);
    top += (ctx.band.get(id) as number) + BRANCH_GAP;
  }
  /* How far each branch's band is clear of the root's height, beyond the
     clearance it must keep. Only those clear of it are pulled in. */
  const clear = side.map((id, i) => {
    const t = tops[i] as number;
    const b = t + (ctx.band.get(id) as number);
    const d = b <= 0 ? -b : Math.max(t, 0);
    return Math.max(0, d - rs.h / 2 - ROOT_CLEARANCE);
  });
  // A logic chart keeps its branches in one column: none is pulled in.
  const most = ctx.oneSided ? 0 : Math.max(0, ...clear);
  side.forEach((id, i) => {
    const gap = gapBefore(ctx, id, true);
    const home = rs.w / 2 + gap;
    let x = home;
    const c = clear[i] as number;
    if (most > 0 && c > 0 && !labelInto(ctx, id)) {
      const room = home - CENTER_GAP - (ctx.pads.get(id) ?? NO_PADS)[3];
      const t = c / most;
      if (room > 0) x = home - room * t * t;
    }
    placeSubtree(ctx, id, x, tops[i] as number, root, out);
  });
}

/** Places the subtree of `id` with its node's left edge at `x` and its band
 *  from `top` down, facing right, and the edge into it from `parent`. */
function placeSubtree(
  ctx: Ctx,
  id: Id,
  x: number,
  top: number,
  parent: Id,
  out: Placed
): void {
  const stack: [Id, number, number, Id][] = [[id, x, top, parent]];
  while (stack.length > 0) {
    const [at, ax, at0, up] = stack.pop() as [Id, number, number, Id];
    const s = ctx.size(at);
    const [pt, , pb] = ctx.pads.get(at) ?? NO_PADS;
    const inner = (ctx.band.get(at) as number) - pt - pb;
    const cy = at0 + pt + inner / 2;
    const box = { x: ax, y: cy - s.h / 2, w: s.w, h: s.h };
    out.boxes.set(at, box);
    out.edges.set(at, edgeInto(ctx, at, box, up, out));

    const kids = ctx.forest.children.get(at) ?? [];
    const gap = siblingGap((ctx.depth.get(at) as number) + 1);
    let span = 0;
    for (const c of kids) span += ctx.band.get(c) as number;
    if (kids.length > 1) span += gap * (kids.length - 1);
    let t = cy - span / 2;
    const placed: [Id, number, number, Id][] = [];
    for (const c of kids) {
      placed.push([c, ax + s.w + gapBefore(ctx, c, false), t, at]);
      t += (ctx.band.get(c) as number) + gap;
    }
    // Pushed in reverse so they are taken in order; the order only matters
    // for reading, the result is the same.
    for (let i = placed.length - 1; i >= 0; i--)
      stack.push(placed[i] as [Id, number, number, Id]);
  }
}

/** Where along a branch's curve its points are taken: closer together
 *  at the ends, so the line the scene draws through them leaves and
 *  arrives along the curve's own direction there. */
const SAMPLES = [0, 0.08, 0.25, 0.5, 0.75, 0.92, 1];

/** Points on the cubic Bézier curve from `a` to `d` with control points
 *  `b` and `c`. */
function sampleCubic(a: Point, b: Point, c: Point, d: Point): Point[] {
  return SAMPLES.map(t => {
    const u = 1 - t;
    const k0 = u * u * u;
    const k1 = 3 * u * u * t;
    const k2 = 3 * u * t * t;
    const k3 = t * t * t;
    return {
      x: k0 * a.x + k1 * b.x + k2 * c.x + k3 * d.x,
      y: k0 * a.y + k1 * b.y + k2 * c.y + k3 * d.y,
    };
  });
}

/**
 * The points of the edge into `id` (box `box`) from `parent`, facing right,
 * and its label's box. The points lie on a curve that leaves the parent on
 * the side facing the child, horizontally, and arrives level with the
 * child's middle on its near side, horizontally too. From the root the
 * curve leaves along the line from the root's centre towards the child, so
 * the first-level branches spread out of the root like spokes. A labelled
 * edge runs straight through its label, which sits just before the child.
 * Ends are moved onto the outlines afterwards.
 */
function edgeInto(
  ctx: Ctx,
  id: Id,
  box: Rect,
  parent: Id,
  out: Placed
): { points: Point[]; label?: Rect } {
  const pb = out.boxes.get(parent) as Rect;
  const end = {
    x: box.x,
    y: ctx.p.underline.has(id) ? box.y + box.h : box.y + box.h / 2,
  };
  const label = labelInto(ctx, id);
  const frames = (ctx.pads.get(id) ?? NO_PADS)[3];
  const lb = label
    ? {
        x: end.x - frames - LABEL_PAD - label.w,
        y: end.y - label.h / 2,
        w: label.w,
        h: label.h,
      }
    : undefined;
  // A logic chart's branches all leave the root's facing side, as deeper
  // ones leave their parent's.
  const fromRoot = ctx.depth.get(parent) === 0 && !ctx.oneSided;
  const start = fromRoot
    ? { x: pb.x + pb.w / 2, y: pb.y + pb.h / 2 }
    : { x: pb.x + pb.w, y: pb.y + pb.h / 2 };
  // Where the curve is level with the child, before the straight run in.
  const run = lb ? end.x - lb.x + LABEL_PAD / 2 : 0;
  const level = { x: end.x - run, y: end.y };
  const dx = level.x - start.x;
  const c1 = fromRoot
    ? { x: start.x + dx / 2, y: start.y + (level.y - start.y) / 2 }
    : { x: start.x + dx / 2, y: start.y };
  const c2 = { x: level.x - dx / 2, y: level.y };
  const points = sampleCubic(start, c1, c2, level);
  if (run > 0) points.push(end);
  return lb ? { points, label: lb } : { points };
}

/** The box around a placed tree: its nodes, its labels and the frames
 *  that hold its subtrees. */
function extent(ctx: Ctx, t: Placed, root: Id): Rect {
  let x0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  const take = (r: Rect) => {
    x0 = Math.min(x0, r.x);
    x1 = Math.max(x1, r.x + r.w);
  };
  for (const b of t.boxes.values()) take(b);
  for (const e of t.edges.values()) if (e.label) take(e.label);
  for (const [id, pads] of ctx.pads) {
    const b = t.boxes.get(id);
    if (!b) continue;
    const sub = subtreeBox(ctx, t, id);
    const w = Math.max(
      sub.w + pads[1] + pads[3],
      frameMinWidth(ctx.p.titles.get(id))
    );
    take({ x: sub.x - pads[3], y: 0, w, h: 0 });
    take({ x: sub.x + sub.w + pads[1] - w, y: 0, w, h: 0 });
  }
  if (x0 === Number.POSITIVE_INFINITY) {
    const s = ctx.size(root);
    return { x: -s.w / 2, y: 0, w: s.w, h: 0 };
  }
  return { x: x0, y: 0, w: x1 - x0, h: 0 };
}

function subtreeBox(ctx: Ctx, t: Placed, root: Id): Rect {
  let x0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  const stack = [root];
  while (stack.length > 0) {
    const at = stack.pop() as Id;
    const b = t.boxes.get(at);
    if (b) {
      x0 = Math.min(x0, b.x);
      x1 = Math.max(x1, b.x + b.w);
    }
    for (const c of ctx.forest.children.get(at) ?? []) stack.push(c);
  }
  return { x: x0, y: 0, w: x1 - x0, h: 0 };
}

/** The points of an edge that is not part of the tree: centre to centre,
 *  or a small loop off the top right corner of a node joined to itself. */
function extraPoints(
  e: DiagramEdge,
  boxes: Map<Id, Rect>
): Point[] | undefined {
  const a = boxes.get(e.from);
  const b = boxes.get(e.to);
  if (!a || !b) return undefined;
  if (e.from === e.to) {
    const x = a.x + a.w * 0.75;
    const top = a.y - LOOP_REACH;
    const right = a.x + a.w + LOOP_REACH;
    const y = a.y + a.h * 0.25;
    return [
      { x, y: a.y + a.h / 2 },
      { x, y: top },
      { x: right, y: top },
      { x: right, y },
      { x: a.x + a.w / 2, y },
    ];
  }
  return [
    { x: a.x + a.w / 2, y: a.y + a.h / 2 },
    { x: b.x + b.w / 2, y: b.y + b.h / 2 },
  ];
}

/**
 * `points` without the points next to each end that fall inside that end's
 * outline, so the end is moved onto the outline along the part of the line
 * that crosses it. The ends themselves stay, and so do at least two points.
 */
function trimInside(
  points: Point[],
  from: OutlinePolygon[] | undefined,
  to: OutlinePolygon[] | undefined
): Point[] {
  let a = 0;
  let b = points.length - 1;
  if (from)
    while (a + 1 < b && insideOutline(from, points[a + 1] as Point)) a++;
  if (to) while (b - 1 > a && insideOutline(to, points[b - 1] as Point)) b--;
  if (a === 0 && b === points.length - 1) return points;
  return [
    points[0] as Point,
    ...points.slice(a + 1, b),
    points[points.length - 1] as Point,
  ];
}

/** Moves one end of `points` back along its segment onto the edge of a
 *  group's frame `r`, for an edge that starts or ends on a group. */
function clipToBox(points: Point[], atStart: boolean, r: Rect): void {
  const n = points.length;
  const p = points[atStart ? 0 : n - 1] as Point;
  const q = points[atStart ? 1 : n - 2] as Point;
  const dx = p.x - q.x;
  const dy = p.y - q.y;
  let t = 1;
  // The first crossing of the box's edge on the way from q to p.
  if (dx !== 0)
    for (const x of [r.x, r.x + r.w]) {
      const s = (x - q.x) / dx;
      const y = q.y + dy * s;
      if (s > 0 && s < t && y >= r.y && y <= r.y + r.h) t = s;
    }
  if (dy !== 0)
    for (const y of [r.y, r.y + r.h]) {
      const s = (y - q.y) / dy;
      const x = q.x + dx * s;
      if (s > 0 && s < t && x >= r.x && x <= r.x + r.w) t = s;
    }
  points[atStart ? 0 : n - 1] = { x: q.x + dx * t, y: q.y + dy * t };
}

function chordMiddle(points: Point[]): Point {
  const a = points[0] as Point;
  const b = points[points.length - 1] as Point;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function centerdOn(at: Point, s: Size): Rect {
  return { x: at.x - s.w / 2, y: at.y - s.h / 2, w: s.w, h: s.h };
}

/** An end label's box: just past the end along the line, above it. */
function besideEnd(points: Point[], atStart: boolean, s: Size): Rect {
  const n = points.length;
  const p = points[atStart ? 0 : n - 1] as Point;
  const q = points[atStart ? 1 : n - 2] as Point;
  const x =
    q.x >= p.x ? p.x + FRAME_PADDING / 2 : p.x - FRAME_PADDING / 2 - s.w;
  return { x, y: p.y - s.h - 2, w: s.w, h: s.h };
}
