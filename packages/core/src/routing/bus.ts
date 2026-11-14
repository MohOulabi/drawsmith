/* Buses: line ends of one kind at one point of a node, drawn as one line
   (a lead straight out of the point, then a bar square to it) until each
   turns off to its own end. Which ends ride one is decided from the
   document alone (`busKey` in ends.ts, `busesOf` here); the shared run of
   a drawn line is found from its points (`busRuns`), never stored. */

import type { Geometry } from '../geometry/types';
import type { DiagramDoc, Id, Point } from '../model/types';
import type { ShapeRegistry } from '../shapes/registry';
import { busKey } from './ends';
import { foldsOf } from './folds';

/** The buses the two ends of one line ride, by name. */
export interface EdgeBuses {
  from?: string;
  to?: string;
}

/**
 * The buses of `doc`: for each line with an end on one, the name of that
 * end's bus. A name is a bus only when two ends or more may ride it; when
 * two of those lines go to the same far node, none of the lines to that
 * node ride it (which would be the one drawn first is not the document's
 * to say), and what is left must still be two. Ends inside a collapsed
 * frame ride none.
 */
export function busesOf(
  doc: DiagramDoc,
  shapes: ShapeRegistry,
  folds: ReadonlyMap<Id, Id> = foldsOf(doc)
): Map<Id, EdgeBuses> {
  const groups = new Map<string, { edge: Id; end: 'from' | 'to'; far: Id }[]>();
  for (const e of doc.edges)
    for (const end of ['from', 'to'] as const) {
      const id = end === 'from' ? e.from : e.to;
      if (folds.has(id)) continue;
      const key = busKey(e, end, doc, shapes);
      if (key === undefined) continue;
      const one = { edge: e.id, end, far: end === 'from' ? e.to : e.from };
      const list = groups.get(key);
      if (list) list.push(one);
      else groups.set(key, [one]);
    }
  const out = new Map<Id, EdgeBuses>();
  for (const [key, list] of groups) {
    const fars = new Map<Id, number>();
    for (const x of list) fars.set(x.far, (fars.get(x.far) ?? 0) + 1);
    const riders = list.filter(x => fars.get(x.far) === 1);
    if (riders.length < 2) continue;
    for (const x of riders) {
      const buses = out.get(x.edge) ?? {};
      buses[x.end] = key;
      out.set(x.edge, buses);
    }
  }
  return out;
}

/** The part of a line that runs on a bus: from its end on the bus, the
 *  points along it as far as another member runs with it. */
export interface BusRun {
  bus: string;
  end: 'from' | 'to';
  /** From the line's end on the bus, in order; at least two. */
  points: Point[];
}

const NEAR = 0.5;

function same(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) <= NEAR && Math.abs(a.y - b.y) <= NEAR;
}

function length(a: Point, b: Point): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/** The unit step from a to b along the axis they share, or undefined
 *  when they are not on one. */
function way(a: Point, b: Point): Point | undefined {
  if (Math.abs(a.x - b.x) <= NEAR && b.y !== a.y)
    return { x: 0, y: Math.sign(b.y - a.y) };
  if (Math.abs(a.y - b.y) <= NEAR && b.x !== a.x)
    return { x: Math.sign(b.x - a.x), y: 0 };
  return undefined;
}

/** How far `q` runs with `p` from their shared start `p[i]`, along the
 *  same way, up to the length of `p`'s stretch. */
function along(p: Point[], q: Point[], i: number): number {
  const a = p[i] as Point;
  const b = p[i + 1] as Point;
  const c = q[i];
  const d = q[i + 1];
  if (!c || !d || !same(a, c)) return 0;
  const w = way(a, b);
  const v = way(c, d);
  if (!w || !v || w.x !== v.x || w.y !== v.y) return 0;
  return Math.min(length(a, b), length(c, d));
}

/**
 * Where each line of `geometry` runs on a bus, by line: from the end on
 * the bus, its lead as far as another member's lead runs with it, and
 * when the whole lead is shared, its bar as far as another member that
 * turned at the same point runs the same way. Found by collinear overlap
 * from the shared end, not by equal points, so members whose corners
 * differ further along still share what they share. A member that parts
 * and later comes back beside another is not on the bus there.
 */
export function busRuns(
  doc: DiagramDoc,
  geometry: Pick<Geometry, 'edges'>,
  shapes: ShapeRegistry
): Map<Id, BusRun[]> {
  const buses = busesOf(doc, shapes);
  const members = new Map<
    string,
    { id: Id; end: 'from' | 'to'; pts: Point[] }[]
  >();
  for (const path of geometry.edges) {
    const b = buses.get(path.id);
    if (!b || path.points.length < 2) continue;
    for (const end of ['from', 'to'] as const) {
      const bus = b[end];
      if (bus === undefined) continue;
      const pts = end === 'from' ? path.points : [...path.points].reverse();
      const list = members.get(bus) ?? [];
      list.push({ id: path.id, end, pts });
      members.set(bus, list);
    }
  }
  const out = new Map<Id, BusRun[]>();
  for (const [bus, list] of members)
    for (const m of list) {
      const others = list.filter(o => o !== m);
      const lead = Math.max(0, ...others.map(o => along(m.pts, o.pts, 0)));
      if (lead <= NEAR) continue;
      const p0 = m.pts[0] as Point;
      const p1 = m.pts[1] as Point;
      const w = way(p0, p1) as Point;
      let points: Point[];
      if (lead < length(p0, p1) - NEAR)
        points = [p0, { x: p0.x + w.x * lead, y: p0.y + w.y * lead }];
      else {
        // The whole lead is shared: the bar, with the members that turned
        // where this one did.
        const turned = others.filter(o => {
          const q1 = o.pts[1];
          return q1 !== undefined && same(q1, p1);
        });
        const bar =
          m.pts.length > 2
            ? Math.max(0, ...turned.map(o => along(m.pts, o.pts, 1)))
            : 0;
        const p2 = m.pts[2];
        const v = p2 && way(p1, p2);
        points =
          bar > NEAR && v
            ? [p0, p1, { x: p1.x + v.x * bar, y: p1.y + v.y * bar }]
            : [p0, p1];
      }
      const runs = out.get(m.id) ?? [];
      runs.push({ bus, end: m.end, points });
      out.set(m.id, runs);
    }
  return out;
}

/** Whether the stretch from `a` to `b` lies on one of `runs`. */
export function onBusRun(
  runs: readonly BusRun[] | undefined,
  a: Point,
  b: Point
): boolean {
  if (!runs) return false;
  for (const r of runs)
    for (let k = 1; k < r.points.length; k++) {
      const c = r.points[k - 1] as Point;
      const d = r.points[k] as Point;
      if (onSegment(a, c, d) && onSegment(b, c, d)) return true;
    }
  return false;
}

function onSegment(p: Point, a: Point, b: Point): boolean {
  const tol = NEAR;
  if (Math.abs(a.x - b.x) <= tol)
    return (
      Math.abs(p.x - a.x) <= tol &&
      p.y >= Math.min(a.y, b.y) - tol &&
      p.y <= Math.max(a.y, b.y) + tol
    );
  return (
    Math.abs(p.y - a.y) <= tol &&
    p.x >= Math.min(a.x, b.x) - tol &&
    p.x <= Math.max(a.x, b.x) + tol
  );
}
