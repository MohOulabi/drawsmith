/* The routes a layout engine gives for lines it draws itself: read from
   its result, checked, and given the label boxes it left out. A route is
   used as it is, but for its ends, which a host's engine may leave on its
   nodes' boxes: those are moved onto the outlines (`outlineEnds` in
   `routing/own-ends.ts`) before the labels are set. */

import type { EdgePath, Rect, Size } from '../geometry/types';
import type { DiagramEdge, Id, Point } from '../model/types';
import type { Prepared } from './graph';
import { type LayoutNote, layoutNote } from './notes';

/** How far an end label stands off its end, along the line. */
const END_LABEL_GAP = 8;
/** How far an end label stands above its line. */
const END_LABEL_LIFT = 2;

function isPoint(p: unknown): p is Point {
  const q = p as Partial<Point> | null;
  return !!q && Number.isFinite(q.x) && Number.isFinite(q.y);
}

function isRect(r: unknown): r is Rect {
  const q = r as Partial<Rect> | null;
  return (
    !!q &&
    Number.isFinite(q.x) &&
    Number.isFinite(q.y) &&
    Number.isFinite(q.w) &&
    Number.isFinite(q.h)
  );
}

/** The point half way along `points`, by length. */
function halfWay(points: readonly Point[]): Point {
  const lengths: number[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    const d = Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2);
    lengths.push(d);
    total += d;
  }
  let left = total / 2;
  for (let i = 0; i < lengths.length; i++) {
    const d = lengths[i] as number;
    if (left <= d && d > 0) {
      const a = points[i] as Point;
      const b = points[i + 1] as Point;
      const t = left / d;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    left -= d;
  }
  return points[0] as Point;
}

/** An end label's box: just past the end along the line, above it. */
function besideEnd(points: readonly Point[], atStart: boolean, s: Size): Rect {
  const n = points.length;
  const p = points[atStart ? 0 : n - 1] as Point;
  const q = points[atStart ? 1 : n - 2] as Point;
  const x = q.x >= p.x ? p.x + END_LABEL_GAP : p.x - END_LABEL_GAP - s.w;
  return { x, y: p.y - s.h - END_LABEL_LIFT, w: s.w, h: s.h };
}

/**
 * The routes in `given` (a layout engine's `edges`) that can be drawn, by
 * edge id, each for a drawn edge of `p` and with a box for every label the
 * edge has: the engine's own, or one set on the route. A route with fewer
 * than two points, or a point that is not a number, is left out with a
 * note, and the edge router draws that line instead. Routes for edges that
 * are hidden or not in the document are passed over. `ends`, when given,
 * moves each route's ends before its labels are set.
 */
export function ownRoutes(
  given: unknown,
  p: Prepared,
  name: string,
  notes: LayoutNote[],
  ends?: (edge: DiagramEdge, points: Point[]) => Point[]
): Map<Id, EdgePath> {
  const out = new Map<Id, EdgePath>();
  if (!Array.isArray(given)) return out;
  const drawn = new Map<Id, DiagramEdge>();
  for (const e of p.edges) if (!e.hidden) drawn.set(e.id, e);
  let bad = 0;
  for (const route of given as Partial<EdgePath>[]) {
    const id = route?.id;
    if (typeof id !== 'string' || !drawn.has(id) || out.has(id)) continue;
    const points = route.points;
    if (!Array.isArray(points) || points.length < 2 || !points.every(isPoint)) {
      bad++;
      continue;
    }
    const copied = points.map(q => ({ x: q.x, y: q.y }));
    const path: EdgePath = {
      id,
      points: ends ? ends(drawn.get(id) as DiagramEdge, copied) : copied,
    };
    const sizes = p.labels.get(id);
    if (sizes?.label) {
      const at = halfWay(path.points);
      path.label = isRect(route.label)
        ? route.label
        : {
            x: at.x - sizes.label.w / 2,
            y: at.y - sizes.label.h / 2,
            w: sizes.label.w,
            h: sizes.label.h,
          };
    }
    if (sizes?.fromLabel)
      path.fromLabel = isRect(route.fromLabel)
        ? route.fromLabel
        : besideEnd(path.points, true, sizes.fromLabel);
    if (sizes?.toLabel)
      path.toLabel = isRect(route.toLabel)
        ? route.toLabel
        : besideEnd(path.points, false, sizes.toLabel);
    out.set(id, path);
  }
  if (bad > 0)
    notes.push(
      layoutNote(
        'custom-route-unusable',
        `Layout ${JSON.stringify(name)} gave ${bad} route${bad === 1 ? '' : 's'} that cannot be drawn (fewer than two points, or a point that is not a number); the edge router drew ${bad === 1 ? 'that line' : 'those lines'}.`
      )
    );
  return out;
}
