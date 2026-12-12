import type { EdgePath, Rect } from '../../geometry/types';
import { routingOf } from '../../model/routing-of';
import type { DiagramDoc, DiagramEdge, Id, Point } from '../../model/types';
import { headScale, headsOf } from '../../shapes/heads';
import type { Theme } from '../../theme/theme';
import { fmt, fmtPoint } from '../format';
import { headInset } from './arrows';
import { cleanPoints } from './edge-path';

/*
 * Line jumps: where a line crosses a line painted before it, it is drawn
 * with a small arc over the other line, or with a gap in its own. They are
 * worked out from the routes as given and change nothing but the drawing.
 * A jump is made only where two straight stretches cross at a right angle,
 * far enough from either line's corners and ends that the jump stays on
 * the straight, and clear of both lines' labels. Jumps that would stand
 * less than a jump's width apart are drawn as one.
 */

/** A line's jumps as path data, by the stretch they stand on: for the
 *  stretch from its point `seg` to the next (of the points `cleanPoints`
 *  keeps), what the line draws there before running on to the next point.
 *  It is data, so a line's jumps compare by their JSON. */
export type LineJumps = string[];

/** One straight stretch of a line, across or down. */
interface Stretch {
  /** The line's place in paint order. */
  order: number;
  seg: number;
  /** The fixed coordinate: y across, x down. */
  at: number;
  /** Where along it a crossing may be, clear of corners and ends. */
  lo: number;
  hi: number;
  /** 1 when it runs towards larger coordinates. */
  dir: number;
  /** Whether it runs across. */
  flat: boolean;
  labels: Rect[];
}

/** Whether any line of `doc` may draw a jump under `theme`. */
export function jumpsWanted(doc: DiagramDoc, theme: Theme): boolean {
  return (
    theme.edge.jumps !== 'none' ||
    doc.edges.some(e => (e.style?.jumps ?? 'none') !== 'none')
  );
}

/** The first index in `list` (sorted by `at`) whose `at` is `v` or more. */
function lowest(list: Stretch[], v: number): number {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((list[mid] as Stretch).at < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function meets(r: Rect, x: number, y: number, half: number): boolean {
  return (
    x + half > r.x &&
    x - half < r.x + r.w &&
    y + half > r.y &&
    y - half < r.y + r.h
  );
}

/**
 * The jumps of each line of `doc` that draws any: `edges` are the lines
 * drawn, in paint order, and `paths` their routes. A line jumps the lines
 * painted before it, by its own `style.jumps`, else the theme's
 * `edge.jumps`; curved lines and a sequence diagram's messages neither
 * jump nor are jumped.
 */
export function lineJumps(
  doc: DiagramDoc,
  edges: readonly DiagramEdge[],
  paths: ReadonlyMap<Id, EdgePath>,
  theme: Theme
): Map<Id, LineJumps> {
  const th = theme.edge;
  const half = th.jumpSize / 2;
  const across: Stretch[] = [];
  const down: Stretch[] = [];
  const own: { edge: DiagramEdge; style: 'arc' | 'gap'; mine: Stretch[] }[] =
    [];
  edges.forEach((edge, order) => {
    const path = paths.get(edge.id);
    if (!path || edge.variant === 'message') return;
    if (routingOf(doc, edge) === 'curved') return;
    const pts = cleanPoints(path.points);
    const scale = headScale(
      th.arrowScale,
      edge.style?.strokeWidth ?? th.strokeWidth
    );
    const heads = headsOf(edge);
    const corner = th.cornerRadius + half;
    const labels = [path.label, path.fromLabel, path.toLabel].filter(
      (r): r is Rect => r !== undefined
    );
    const mine: Stretch[] = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i] as Point;
      const q = pts[i + 1] as Point;
      const flat = Math.abs(p.y - q.y) < 0.01;
      if (!flat && Math.abs(p.x - q.x) >= 0.01) continue;
      const s = flat ? p.x : p.y;
      const e = flat ? q.x : q.y;
      const dir = e >= s ? 1 : -1;
      const start =
        i === 0 ? th.jumpSize + headInset(heads.from, scale) : corner;
      const end =
        i + 2 === pts.length
          ? th.jumpSize + headInset(heads.to, scale)
          : corner;
      const stretch: Stretch = {
        order,
        seg: i,
        at: flat ? p.y : p.x,
        lo: Math.min(s + dir * start, e - dir * end),
        hi: Math.max(s + dir * start, e - dir * end),
        dir,
        flat,
        labels,
      };
      if (dir * (e - s) < start + end) continue;
      (flat ? across : down).push(stretch);
      mine.push(stretch);
    }
    const style = edge.style?.jumps ?? th.jumps;
    if (style !== 'none' && mine.length > 0) own.push({ edge, style, mine });
  });
  const out = new Map<Id, LineJumps>();
  if (own.length === 0) return out;
  across.sort((a, b) => a.at - b.at);
  down.sort((a, b) => a.at - b.at);
  for (const { edge, style, mine } of own) {
    const d: LineJumps = [];
    for (const s of mine) {
      const flat = s.flat;
      const at: number[] = [];
      const others = flat ? down : across;
      for (let k = lowest(others, s.lo); k < others.length; k++) {
        const o = others[k] as Stretch;
        if (o.at > s.hi) break;
        if (
          o.order < s.order &&
          s.at >= o.lo &&
          s.at <= o.hi &&
          ![...s.labels, ...o.labels].some(r =>
            flat ? meets(r, o.at, s.at, half) : meets(r, s.at, o.at, half)
          )
        )
          at.push(o.at);
      }
      at.sort((a, b) => (a - b) * s.dir);
      // Crossings less than a jump's width apart are drawn as one.
      const spans: number[][] = [];
      for (const c of at) {
        const last = spans[spans.length - 1];
        if (last && (c - (last[1] as number)) * s.dir < 3 * half)
          last[1] = c + s.dir * half;
        else spans.push([c - s.dir * half, c + s.dir * half]);
      }
      let path = '';
      for (const [a, b] of spans as [number, number][]) {
        const p = flat ? fmtPoint(a, s.at) : fmtPoint(s.at, a);
        const q = flat ? fmtPoint(b, s.at) : fmtPoint(s.at, b);
        // An arc rises above a line across, and towards the left of the
        // page beside a line down.
        path +=
          style === 'gap'
            ? ` L${p} M${q}`
            : ` L${p} A${fmt(Math.abs(b - a) / 2)},${fmt(half)} 0 0 ${(flat ? b > a : b < a) ? 1 : 0} ${q}`;
      }
      if (path) d[s.seg] = path;
    }
    if (d.length > 0) out.set(edge.id, d);
  }
  return out;
}
