/* Checks every radial layout must pass, for tests, on top of the ones every
   layout must pass (`../test-checks.ts`). Each returns a list of problems,
   empty when all is well. */

import type { Geometry, Rect, Sizes } from '../../geometry/types';
import type { DiagramDoc, Id, Point } from '../../model/types';
import { defaultShapeRegistry } from '../../shapes/registry';
import { prepare } from '../graph';
import { BRANCH_GAP } from './metrics';
import { readForest } from './tree';

/** Rounding to 0.01 can move a point by up to half of that. */
const SLACK = 0.02;

const centre = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** Points along the line the scene draws through `points` for a curved
 *  edge (see `edgePathData` in `svg/scene/edge-path.ts`). */
export function curvePoints(points: Point[], steps = 16): Point[] {
  const out: Point[] = [];
  const bez = (a: Point, b: Point, c: Point, d: Point) => {
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const u = 1 - t;
      out.push({
        x:
          u * u * u * a.x +
          3 * u * u * t * b.x +
          3 * u * t * t * c.x +
          t * t * t * d.x,
        y:
          u * u * u * a.y +
          3 * u * u * t * b.y +
          3 * u * t * t * c.y +
          t * t * t * d.y,
      });
    }
  };
  const a = points[0] as Point;
  if (points.length === 2) {
    const b = points[1] as Point;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const across = Math.abs(dx) >= Math.abs(dy);
    bez(
      a,
      across ? { x: a.x + dx / 2, y: a.y } : { x: a.x, y: a.y + dy / 2 },
      across ? { x: b.x - dx / 2, y: b.y } : { x: b.x, y: b.y - dy / 2 },
      b
    );
    return out;
  }
  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i] as Point;
    const p2 = points[i + 1] as Point;
    const p0 = points[i - 1] ?? p1;
    const p3 = points[i + 2] ?? p2;
    bez(
      p1,
      { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 },
      { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 },
      p2
    );
  }
  return out;
}

function strictlyInside(r: Rect, p: Point, margin: number): boolean {
  return (
    p.x > r.x + margin &&
    p.x < r.x + r.w - margin &&
    p.y > r.y + margin &&
    p.y < r.y + r.h - margin
  );
}

/**
 * What must hold for a radial layout of `doc`:
 *
 * - every child is further out than its parent: wholly to the right of it
 *   on the right side, wholly to the left on the left side;
 * - the first-level branches go round the root clockwise in document order
 *   (anticlockwise for `direction: 'RL'`): down the right side, then up the
 *   left side; deeper siblings are stacked top to bottom in document order;
 * - the two sides of each tree differ in height by no more than one
 *   first-level branch and its gap;
 * - every tree edge leaves its parent on the side facing the child, arrives
 *   on the child's near side, and its curve crosses no node but its ends;
 * - every tree's root is level with the others, and trees do not share
 *   any horizontal stretch.
 */
export function radialProblems(
  doc: DiagramDoc,
  g: Geometry,
  sizes: Sizes
): string[] {
  const out: string[] = [];
  const p = prepare(doc, sizes, defaultShapeRegistry, []);
  const forest = readForest(p);
  const box = new Map<Id, Rect>(g.nodes.map(n => [n.id, n]));
  const paths = new Map(g.edges.map(e => [e.id, e]));
  const mirror = doc.direction === 'RL';

  const spans: [Id, number, number][] = [];
  for (const root of forest.roots) {
    const rb = box.get(root) as Rect;
    const rc = centre(rb);
    const kids = forest.children.get(root) ?? [];
    const onRight = (id: Id) => centre(box.get(id) as Rect).x > rc.x;
    const firstSide = kids.filter(k => onRight(k) !== mirror);
    const secondSide = kids.filter(k => onRight(k) === mirror);
    // Clockwise: down the first side, then up the other.
    const order = [
      ...[...firstSide].sort(
        (a, b) => (box.get(a) as Rect).y - (box.get(b) as Rect).y
      ),
      ...[...secondSide].sort(
        (a, b) => (box.get(b) as Rect).y - (box.get(a) as Rect).y
      ),
    ];
    if (order.join('\u0000') !== kids.join('\u0000'))
      out.push(`the branches of ${root} are not in order round it`);

    // The extent of every subtree, and the side each node is on.
    const sideOf = new Map<Id, boolean>();
    const subtree = (id: Id): Rect => {
      let x0 = Number.POSITIVE_INFINITY;
      let y0 = Number.POSITIVE_INFINITY;
      let x1 = Number.NEGATIVE_INFINITY;
      let y1 = Number.NEGATIVE_INFINITY;
      const stack = [id];
      while (stack.length > 0) {
        const at = stack.pop() as Id;
        const b = box.get(at) as Rect;
        x0 = Math.min(x0, b.x);
        y0 = Math.min(y0, b.y);
        x1 = Math.max(x1, b.x + b.w);
        y1 = Math.max(y1, b.y + b.h);
        stack.push(...(forest.children.get(at) ?? []));
      }
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    };
    const height = (ids: Id[]) => {
      if (ids.length === 0) return 0;
      const rs = ids.map(subtree);
      return (
        Math.max(...rs.map(r => r.y + r.h)) - Math.min(...rs.map(r => r.y))
      );
    };
    const tallest = Math.max(0, ...kids.map(k => subtree(k).h));
    const diff = Math.abs(height(firstSide) - height(secondSide));
    if (diff > tallest + BRANCH_GAP + SLACK)
      out.push(
        `the sides of ${root} differ by ${diff}, more than one branch (${tallest})`
      );

    const stack = kids.map(k => [k, onRight(k)] as [Id, boolean]);
    while (stack.length > 0) {
      const [at, right] = stack.pop() as [Id, boolean];
      sideOf.set(at, right);
      const b = box.get(at) as Rect;
      const up = forest.parent.get(at) as Id;
      const ub = box.get(up) as Rect;
      if (up !== root) {
        const further = right
          ? b.x >= ub.x + ub.w - SLACK
          : b.x + b.w <= ub.x + SLACK;
        if (!further) out.push(`${at} is not further out than ${up}`);
      }
      const children = forest.children.get(at) ?? [];
      const ys = children.map(c => (box.get(c) as Rect).y);
      if (ys.some((y, i) => i > 0 && y < (ys[i - 1] as number)))
        out.push(`the children of ${at} are not stacked in order`);
      for (const c of children) stack.push([c, right]);
    }
    const s = subtree(root);
    spans.push([root, s.x, s.x + s.w]);
    if (
      Math.abs(rc.y - centre(box.get(forest.roots[0] as Id) as Rect).y) > SLACK
    )
      out.push(`the root ${root} is not level with the first root`);

    // Tree edges: which side they leave and arrive on, and what they cross.
    for (const [child, e] of forest.treeEdge) {
      if (!sideOf.has(child) || e.hidden) continue;
      const path = paths.get(e.id);
      if (!path) {
        out.push(`edge ${e.id} is not drawn`);
        continue;
      }
      const right = sideOf.get(child) as boolean;
      const first = path.points[0] as Point;
      const last = path.points[path.points.length - 1] as Point;
      const pc = centre(box.get(e.from) as Rect);
      const cb = box.get(child) as Rect;
      const cc = centre(cb);
      if (right ? first.x < pc.x - SLACK : first.x > pc.x + SLACK)
        out.push(`edge ${e.id} leaves ${e.from} on the far side`);
      if (right ? last.x > cc.x + SLACK : last.x < cc.x - SLACK)
        out.push(`edge ${e.id} arrives on the far side of ${child}`);
      for (const q of curvePoints(path.points))
        for (const n of g.nodes)
          if (n.id !== e.from && n.id !== e.to && strictlyInside(n, q, 0.5)) {
            out.push(`edge ${e.id} crosses node ${n.id}`);
            break;
          }
    }
  }
  spans.sort((a, b) => a[1] - b[1]);
  for (let i = 1; i < spans.length; i++) {
    const [a, , aEnd] = spans[i - 1] as [Id, number, number];
    const [b, bStart] = spans[i] as [Id, number, number];
    if (bStart < aEnd - SLACK) out.push(`the trees of ${a} and ${b} overlap`);
  }
  return [...new Set(out)];
}
