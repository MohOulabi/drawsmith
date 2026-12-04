// Long lines cut to what is drawn. An edge of a large diagram can run for
// hundreds of thousands of canvas units; zoomed in, the browser still
// rasterises its whole stroke on every frame of a pan, which on a 2,000-node
// service graph halves the frame rate on its own. Within the drawn area the
// cut line is the same line, and a dashed line keeps its dash phase.

import type { SceneElement, ScenePath } from '@drawsmith/core/svg';
import type { ViewBox } from './cull';

interface Pt {
  x: number;
  y: number;
}

/** One drawing command after the first move: a line, or a curve with its
 *  control points. */
interface Segment {
  from: Pt;
  /** Control points, then the end point. */
  to: Pt[];
  cmd: 'L' | 'Q' | 'C';
}

const TOKEN = /[MLQCZmlqcz]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g;
const ARITY: Record<string, number> = { L: 1, Q: 2, C: 3 };

/** The segments of path data made of absolute M, L, Q and C commands, or
 *  undefined for anything else (closed or relative paths are left alone). */
function segments(d: string): Segment[] | undefined {
  const tokens = d.match(TOKEN);
  if (tokens?.[0] !== 'M') return undefined;
  const out: Segment[] = [];
  let at: Pt | undefined;
  let i = 0;
  const point = (): Pt | undefined => {
    const x = Number(tokens[i]);
    const y = Number(tokens[i + 1]);
    i += 2;
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : undefined;
  };
  while (i < tokens.length) {
    const cmd = tokens[i++] as string;
    if (cmd === 'M') {
      if (out.length) return undefined;
      at = point();
      if (!at) return undefined;
      continue;
    }
    const n = ARITY[cmd];
    if (!n || !at) return undefined;
    const to: Pt[] = [];
    for (let k = 0; k < n; k++) {
      const p = point();
      if (!p) return undefined;
      to.push(p);
    }
    out.push({ from: at, to, cmd: cmd as Segment['cmd'] });
    at = to[to.length - 1];
  }
  return out;
}

function dist(a: Pt, b: Pt): number {
  return Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2);
}

/** The length of a segment; a curve is measured along eight chords, close
 *  enough for a dash phase at the radii edges are drawn with. */
function lengthOf(s: Segment): number {
  if (s.cmd === 'L') return dist(s.from, s.to[0] as Pt);
  const [p0, p1, p2, p3] = [s.from, ...s.to] as [Pt, Pt, Pt, Pt?];
  let len = 0;
  let prev = s.from;
  for (let k = 1; k <= 8; k++) {
    const t = k / 8;
    const u = 1 - t;
    const q =
      s.cmd === 'Q' || !p3
        ? {
            x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
            y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
          }
        : {
            x:
              u * u * u * p0.x +
              3 * u * u * t * p1.x +
              3 * u * t * t * p2.x +
              t * t * t * p3.x,
            y:
              u * u * u * p0.y +
              3 * u * u * t * p1.y +
              3 * u * t * t * p2.y +
              t * t * t * p3.y,
          };
    len += dist(prev, q);
    prev = q;
  }
  return len;
}

/** The part of the segment from `a` to `b` inside `box`, as fractions of
 *  its length, or undefined when it misses (Liang and Barsky). */
function clipLine(a: Pt, b: Pt, box: ViewBox): [number, number] | undefined {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  for (const [p, q] of [
    [-dx, a.x - box.x],
    [dx, box.x + box.w - a.x],
    [-dy, a.y - box.y],
    [dy, box.y + box.h - a.y],
  ] as const) {
    if (p === 0) {
      if (q < 0) return undefined;
      continue;
    }
    const t = q / p;
    if (p < 0) {
      if (t > t1) return undefined;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return undefined;
      if (t < t1) t1 = t;
    }
  }
  return [t0, t1];
}

function touches(points: readonly Pt[], box: ViewBox): boolean {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return (
    x0 <= box.x + box.w && x1 >= box.x && y0 <= box.y + box.h && y1 >= box.y
  );
}

const num = (n: number): string => String(Math.round(n * 100) / 100);
const pt = (p: Pt): string => `${num(p.x)},${num(p.y)}`;

/** One stretch of a cut line: its path data, and how far along the whole
 *  line it starts. */
interface Run {
  d: string;
  start: number;
}

/** The stretches of an open line that lie in `box`, or undefined when the
 *  path data is not a line this can cut. */
export function clipLineData(d: string, box: ViewBox): Run[] | undefined {
  const list = segments(d);
  if (!list) return undefined;
  const runs: Run[] = [];
  let run: Run | null = null;
  let along = 0;
  for (const s of list) {
    const len = lengthOf(s);
    if (s.cmd === 'L') {
      const end = s.to[0] as Pt;
      const cut = clipLine(s.from, end, box);
      if (cut) {
        const [t0, t1] = cut;
        const a = {
          x: s.from.x + (end.x - s.from.x) * t0,
          y: s.from.y + (end.y - s.from.y) * t0,
        };
        const b = {
          x: s.from.x + (end.x - s.from.x) * t1,
          y: s.from.y + (end.y - s.from.y) * t1,
        };
        if (!run || t0 > 0) {
          if (run) runs.push(run);
          run = { d: `M${pt(a)}`, start: along + len * t0 };
        }
        run.d += ` L${pt(b)}`;
        if (t1 < 1) {
          runs.push(run);
          run = null;
        }
      } else if (run) {
        runs.push(run);
        run = null;
      }
    } else if (touches([s.from, ...s.to], box)) {
      // Curves are short corners: kept whole or left out whole.
      if (!run) run = { d: `M${pt(s.from)}`, start: along };
      run.d += ` ${s.cmd}${s.to.map(pt).join(' ')}`;
    } else if (run) {
      runs.push(run);
      run = null;
    }
    along += len;
  }
  if (run) runs.push(run);
  return runs;
}

/**
 * An edge's elements cut to `box`: its unfilled lines cut to the stretches
 * inside (a dashed one keeping its dash phase), and anything else kept
 * when it reaches into the box and left out when it does not.
 */
export function clipEdgeElements(
  elements: readonly SceneElement[],
  box: ViewBox
): SceneElement[] {
  const out: SceneElement[] = [];
  for (const el of elements) {
    if (el.type !== 'path') {
      out.push(el);
      continue;
    }
    const runs = el.fill === 'none' ? clipLineData(el.d, box) : undefined;
    if (runs) {
      for (const r of runs) {
        const piece: ScenePath = { ...el, d: r.d };
        // A piece cut from further along keeps the dashes where the whole
        // line has them.
        if (el.strokeDasharray && r.start > 0)
          piece.strokeDashoffset =
            Math.round(((el.strokeDashoffset ?? 0) - r.start) * 100) / 100;
        out.push(piece);
      }
      continue;
    }
    const list = segments(el.d);
    const points = list?.flatMap(s => [s.from, ...s.to]);
    // A closed shape (an arrowhead) is kept or left out whole.
    if (!points || touches(points, box)) out.push(el);
  }
  return out;
}
