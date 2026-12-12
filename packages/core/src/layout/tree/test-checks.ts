/* Checks every tree layout must pass, for tests, on top of the ones every
   layout must pass (`../test-checks.ts`). Each returns a list of problems,
   empty when all is well. */

import type { EdgePath, Geometry, Rect, Sizes } from '../../geometry/types';
import type { DiagramDoc, Direction, Id, Point } from '../../model/types';
import { routingOf } from '../../routing/routing-of';
import { shapeRegistry } from '../../shapes/registry';
import { prepare } from '../graph';
import { curvePoints } from '../radial/test-checks';
import { readTree } from './forest';

/** Rounding to 0.01 can move a point by up to half of that. */
const SLACK = 0.02;

/** A box facing down, as the layout works: `u` across, `v` down. */
interface Flat {
  u: number;
  v: number;
  a: number;
  d: number;
}

function flat(r: Rect, dir: Direction): Flat {
  if (dir === 'BT') return { u: r.x, v: -(r.y + r.h), a: r.w, d: r.h };
  if (dir === 'LR') return { u: r.y, v: r.x, a: r.h, d: r.w };
  if (dir === 'RL') return { u: r.y, v: -(r.x + r.w), a: r.h, d: r.w };
  return { u: r.x, v: r.y, a: r.w, d: r.h };
}

function flatPoint(q: Point, dir: Direction): Point {
  if (dir === 'BT') return { x: q.x, y: -q.y };
  if (dir === 'LR') return { x: q.y, y: q.x };
  if (dir === 'RL') return { x: q.y, y: -q.x };
  return q;
}

function overlap(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w - SLACK &&
    b.x < a.x + a.w - SLACK &&
    a.y < b.y + b.h - SLACK &&
    b.y < a.y + a.h - SLACK
  );
}

function strictlyInside(r: Rect, p: Point, margin: number): boolean {
  return (
    p.x > r.x + margin &&
    p.x < r.x + r.w - margin &&
    p.y > r.y + margin &&
    p.y < r.y + r.h - margin
  );
}

/** Points along the line the scene draws for `path`. */
export function drawnLine(doc: DiagramDoc, path: EdgePath): Point[] {
  const e = doc.edges.find(x => x.id === path.id);
  if (e && routingOf(doc, e) === 'curved') return curvePoints(path.points);
  const out: Point[] = [];
  for (let i = 1; i < path.points.length; i++) {
    const a = path.points[i - 1] as Point;
    const b = path.points[i] as Point;
    const n = Math.max(
      1,
      Math.ceil((Math.abs(b.x - a.x) + Math.abs(b.y - a.y)) / 4)
    );
    for (let k = 0; k < n; k++)
      out.push({
        x: a.x + ((b.x - a.x) * k) / n,
        y: a.y + ((b.y - a.y) * k) / n,
      });
  }
  out.push(path.points[path.points.length - 1] as Point);
  return out;
}

/** How many times the polyline `points` crosses the border of `r`. */
function borderCrossings(points: Point[], r: Rect): number {
  let n = 0;
  const inside = (p: Point) =>
    p.x > r.x + SLACK &&
    p.x < r.x + r.w - SLACK &&
    p.y > r.y + SLACK &&
    p.y < r.y + r.h - SLACK;
  for (let i = 1; i < points.length; i++)
    if (inside(points[i - 1] as Point) !== inside(points[i] as Point)) n++;
  return n;
}

/** Which children of each parent stand in a stack: as the layout decides,
 *  the leaves of a parent that has more than `stackLeavesOver` of them. */
function stackedLeaves(
  children: Map<Id, Id[]>,
  frameTops: Set<Id>,
  stackLeavesOver: number | undefined
): Set<Id> {
  const out = new Set<Id>();
  if (stackLeavesOver === undefined || stackLeavesOver < 0) return out;
  for (const kids of children.values()) {
    const leaves = kids.filter(
      c => (children.get(c) ?? []).length === 0 && !frameTops.has(c)
    );
    if (leaves.length > stackLeavesOver) for (const l of leaves) out.add(l);
  }
  return out;
}

/**
 * What must hold for a tree layout of `doc`:
 *
 * - no two nodes overlap;
 * - every node of a depth stands on one row, its near side on the row's
 *   near side, and every child beyond its parent's far side;
 * - every parent is centred over the first and last of its children, within
 *   a unit (over a stack's trunk for a stack), unless the tree `grown` from
 *   an earlier drawing;
 * - siblings stand across in the order of their edges, stacked leaves down
 *   in that order;
 * - no edge's line passes through a node other than its ends;
 * - the lines from one parent leave from one point, and with square
 *   corners run along one bus, so they lie on one another;
 * - a label sits on its own child's part of the line, off its siblings';
 * - a frame that holds exactly one subtree holds all of it and no other
 *   node, and every line crosses its border no more often than its ends
 *   say.
 */
export function treeProblems(
  doc: DiagramDoc,
  g: Geometry,
  sizes: Sizes,
  stackLeavesOver?: number,
  grown = false
): string[] {
  const out: string[] = [];
  const dir: Direction = doc.direction ?? 'TB';
  const p = prepare(doc, sizes, shapeRegistry(), []);
  const forest = readTree(p);
  const box = new Map<Id, Rect>(g.nodes.map(n => [n.id, n]));
  const fl = new Map<Id, Flat>(g.nodes.map(n => [n.id, flat(n, dir)]));
  const paths = new Map(g.edges.map(e => [e.id, e]));

  for (let i = 0; i < g.nodes.length; i++)
    for (let j = i + 1; j < g.nodes.length; j++) {
      const a = g.nodes[i] as Rect & { id: Id };
      const b = g.nodes[j] as Rect & { id: Id };
      if (overlap(a, b)) out.push(`${a.id} overlaps ${b.id}`);
    }

  // Frames that hold one subtree.
  const members = new Map<Id, Set<Id>>();
  for (const [node, group] of p.nodeGroup) {
    let at: Id | undefined = group;
    while (at !== undefined) {
      const set = members.get(at) ?? new Set<Id>();
      set.add(node);
      members.set(at, set);
      at = p.groupParent.get(at);
    }
  }
  const subtree = (root: Id) => {
    const s = new Set<Id>();
    const stack = [root];
    while (stack.length > 0) {
      const at = stack.pop() as Id;
      s.add(at);
      stack.push(...(forest.children.get(at) ?? []));
    }
    return s;
  };
  const framed: [Id, Set<Id>][] = [];
  const frameTops = new Set<Id>();
  for (const [gid, set] of members) {
    if (!p.drawn.has(gid)) continue;
    const tops = [...set].filter(id => {
      const up = forest.parent.get(id);
      return up === undefined || !set.has(up);
    });
    if (tops.length !== 1) continue;
    const top = tops[0] as Id;
    if (subtree(top).size !== set.size) continue;
    framed.push([gid, set]);
    frameTops.add(top);
  }
  const stacked = stackedLeaves(forest.children, frameTops, stackLeavesOver);

  // Rows.
  const depth = new Map<Id, number>();
  const queue = [...forest.roots];
  for (const r of forest.roots) depth.set(r, 0);
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i] as Id;
    for (const c of forest.children.get(at) ?? []) {
      depth.set(c, (depth.get(at) as number) + 1);
      queue.push(c);
    }
  }
  const rowTop = new Map<number, number>();
  for (const id of queue) {
    if (stacked.has(id)) continue;
    const d = depth.get(id) as number;
    const v = (fl.get(id) as Flat).v;
    const t = rowTop.get(d);
    if (t === undefined) rowTop.set(d, v);
    else if (Math.abs(t - v) > SLACK)
      out.push(`${id} is off the row of depth ${d}`);
  }

  // Parents and children.
  for (const [parent, kids] of forest.children) {
    if (kids.length === 0) continue;
    const pf = fl.get(parent) as Flat;
    const attaches: number[] = [];
    let lastAcross = Number.NEGATIVE_INFINITY;
    let lastDown = Number.NEGATIVE_INFINITY;
    let stackAt: number | undefined;
    let skipCentre = false;
    for (const c of kids) {
      const cf = fl.get(c) as Flat;
      if (cf.v < pf.v + pf.d - SLACK)
        out.push(`${c} is not beyond its parent ${parent}`);
      if (stacked.has(c)) {
        if (cf.v < lastDown - SLACK)
          out.push(`the stack under ${parent} is out of order at ${c}`);
        lastDown = cf.v;
        const e = forest.treeEdge.get(c);
        const path = e && paths.get(e.id);
        if (!path) skipCentre = true;
        else if (stackAt === undefined) {
          // The trunk is where the line turns towards the leaf.
          const pts = path?.points.map(q => flatPoint(q, dir)) ?? [];
          const turn = pts[pts.length - 2];
          stackAt = turn ? turn.x : cf.u;
          attaches.push(stackAt);
          if (stackAt < lastAcross - SLACK)
            out.push(`the children of ${parent} are out of order at ${c}`);
          lastAcross = stackAt;
        }
        continue;
      }
      const mid = cf.u + cf.a / 2;
      if (mid < lastAcross - SLACK)
        out.push(`the children of ${parent} are out of order at ${c}`);
      lastAcross = mid;
      attaches.push(mid);
    }
    const centre =
      ((attaches[0] as number) + (attaches[attaches.length - 1] as number)) / 2;
    const own = pf.u + pf.a / 2;
    // A parent drawn before keeps its place; only fresh layouts centre.
    if (!grown && !skipCentre && Math.abs(centre - own) > 1)
      out.push(
        `${parent} is not centred over its children (${own} for ${centre})`
      );
  }

  // Lines.
  for (const path of g.edges) {
    const e = doc.edges.find(x => x.id === path.id);
    if (!e) continue;
    // The router's straight and curved lines go straight across.
    if (forest.treeEdge.get(e.to) !== e && routingOf(doc, e) !== 'orthogonal')
      continue;
    const line = drawnLine(doc, path);
    for (const n of g.nodes) {
      if (n.id === e.from || n.id === e.to) continue;
      if (line.some(q => strictlyInside(n, q, 0.5))) {
        out.push(`edge ${e.id} passes through ${n.id}`);
        break;
      }
    }
  }
  for (const [parent, kids] of forest.children) {
    const ps = kids
      .map(c => forest.treeEdge.get(c))
      .filter(e => e && !e.hidden)
      .map(e => paths.get((e as { id: Id }).id))
      .filter((x): x is EdgePath => x !== undefined);
    if (ps.length < 2) continue;
    const starts = ps.map(x => flatPoint(x.points[0] as Point, dir));
    const s0 = starts[0] as Point;
    for (const s of starts)
      if (Math.abs(s.x - s0.x) > SLACK || Math.abs(s.y - s0.y) > SLACK)
        out.push(`the lines from ${parent} do not leave from one point`);
    const square = ps.filter(
      x =>
        routingOf(doc, doc.edges.find(e => e.id === x.id) as never) ===
        'orthogonal'
    );
    const buses = new Set<string>();
    for (const x of square) {
      const pts = x.points.map(q => flatPoint(q, dir));
      if (pts.length >= 4) buses.add((pts[1] as Point).y.toFixed(2));
    }
    const rowKids = kids.filter(c => !stacked.has(c));
    if (buses.size > 1 && rowKids.length > 1)
      out.push(`the lines from ${parent} run along ${buses.size} buses`);
    // Labels: on the child's own part, off its siblings' lines.
    for (const x of ps) {
      if (!x.label) continue;
      const mine = drawnLine(doc, x);
      if (!mine.some(q => inRect(x.label as Rect, q)))
        out.push(`the label of ${x.id} is off its line`);
      for (const y of ps) {
        if (y === x) continue;
        if (drawnLine(doc, y).some(q => inRect(x.label as Rect, q, 1)))
          out.push(
            `the label of ${x.id} is on the line to a sibling (${y.id})`
          );
      }
    }
  }

  // Frames.
  const frames = new Map(g.groups.map(x => [x.id, x]));
  for (const [gid, set] of framed) {
    const f = frames.get(gid);
    if (!f) {
      out.push(`group ${gid} has no frame`);
      continue;
    }
    for (const n of g.nodes) {
      const inF =
        n.x >= f.x - SLACK &&
        n.y >= f.y - SLACK &&
        n.x + n.w <= f.x + f.w + SLACK &&
        n.y + n.h <= f.y + f.h + SLACK;
      if (set.has(n.id) && !inF)
        out.push(`${n.id} is outside its frame ${gid}`);
      if (!set.has(n.id) && overlap(n, f))
        out.push(
          `${n.id} is inside the frame of ${gid}, which does not hold it`
        );
    }
    for (const path of g.edges) {
      const e = doc.edges.find(x => x.id === path.id);
      if (!e) continue;
      const crossings = borderCrossings(drawnLine(doc, path), f);
      const ends = Number(set.has(e.from)) + Number(set.has(e.to));
      // Self-loops and group ends are not the tree's; skip them.
      if (e.from === e.to || !box.has(e.from) || !box.has(e.to)) continue;
      const allowed = ends === 1 ? 1 : 0;
      if (crossings > allowed && forest.treeEdge.get(e.to) === e)
        out.push(`edge ${e.id} cuts the frame of ${gid}`);
    }
  }
  return [...new Set(out)];
}

function inRect(r: Rect, q: Point, margin = 0): boolean {
  return (
    q.x >= r.x + margin &&
    q.x <= r.x + r.w - margin &&
    q.y >= r.y + margin &&
    q.y <= r.y + r.h - margin
  );
}

/**
 * What must hold between a tree laid out top to bottom and the same tree
 * laid out `BT` (each its mirror top to bottom), or between `LR` and `RL`
 * (each its mirror left to right): every box where the mirror puts it,
 * up to where the whole drawing stands.
 */
export function mirrorProblems(
  a: Geometry,
  b: Geometry,
  vertical: boolean
): string[] {
  const out: string[] = [];
  const bb = new Map(b.nodes.map(n => [n.id, n]));
  const first = a.nodes[0];
  const firstB = first && bb.get(first.id);
  if (!first || !firstB) return out;
  for (const n of a.nodes) {
    const m = bb.get(n.id);
    if (!m) {
      out.push(`${n.id} is missing`);
      continue;
    }
    const along = vertical
      ? [n.x - first.x, m.x - firstB.x]
      : [n.y - first.y, m.y - firstB.y];
    const across = vertical
      ? [n.y + n.h - first.y - first.h, -(m.y - firstB.y)]
      : [n.x + n.w - first.x - first.w, -(m.x - firstB.x)];
    if (Math.abs((along[0] as number) - (along[1] as number)) > 0.05)
      out.push(`${n.id} is not mirrored`);
    if (Math.abs((across[0] as number) - (across[1] as number)) > 0.05)
      out.push(`${n.id} is not mirrored`);
  }
  return [...new Set(out)];
}
