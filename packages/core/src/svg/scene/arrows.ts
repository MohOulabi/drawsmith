import type { ArrowHead, Point } from '../../model/types';
import { fmt, fmtPoint } from '../format';
import type { Dir } from './edge-path';
import type { ScenePath } from './types';

/*
 * Arrowheads drawn as plain paths at the end of the line, not as SVG
 * markers. Markers need `context-stroke` to take the edge's colour and
 * `auto-start-reverse` for tails, which some renderers (resvg among them)
 * do not support; a path in the edge's own colour draws the same everywhere
 * and a React renderer maps it like any other record.
 *
 * Each head is described in its own frame: the tip at 0,0, the line arriving
 * from negative `u`, and `v` across the line. `inset` is how far back from
 * the tip the line stops, so it never shows through a hollow head.
 */

/** How a head's shape is painted: filled in the edge colour, outlined and filled
 *  with what is behind it (hollow), or stroked only. */
type Paint = 'solid' | 'hollow' | 'line';

type HeadShape =
  | { kind: 'poly'; pts: [number, number][]; closed: boolean; paint: Paint }
  | { kind: 'circle'; u: number; r: number; paint: Paint };

interface HeadDef {
  marks: HeadShape[];
  inset: number;
}

function poly(
  paint: Paint,
  closed: boolean,
  ...pts: [number, number][]
): HeadShape {
  return { kind: 'poly', pts, closed, paint };
}

function circle(paint: Paint, u: number, r: number): HeadShape {
  return { kind: 'circle', u, r, paint };
}

function bar(u: number, half = 6): HeadShape {
  return poly('line', false, [u, -half], [u, half]);
}

const CROW: HeadShape[] = [
  poly('line', false, [-12, 0], [0, -6]),
  poly('line', false, [-12, 0], [0, 6]),
];

const TRIANGLE: [number, number][] = [
  [0, 0],
  [-12, -6],
  [-12, 6],
];

const DIAMOND: [number, number][] = [
  [0, 0],
  [-8, -5],
  [-16, 0],
  [-8, 5],
];

/** Every arrowhead but `none`. */
const HEADS: Record<Exclude<ArrowHead, 'none'>, HeadDef> = {
  solid: {
    marks: [poly('solid', true, [0, 0], [-10, -4.5], [-10, 4.5])],
    inset: 8,
  },
  open: {
    marks: [poly('line', false, [-9, -5], [0, 0], [-9, 5])],
    inset: 1,
  },
  triangle: { marks: [poly('hollow', true, ...TRIANGLE)], inset: 12 },
  diamond: { marks: [poly('hollow', true, ...DIAMOND)], inset: 16 },
  diamondFilled: { marks: [poly('solid', true, ...DIAMOND)], inset: 14 },
  circle: { marks: [circle('hollow', -5, 4.5)], inset: 9.5 },
  dot: { marks: [circle('solid', -4.5, 4)], inset: 7 },
  cross: {
    marks: [
      poly('line', false, [-11, -4.5], [-3, 4.5]),
      poly('line', false, [-11, 4.5], [-3, -4.5]),
    ],
    inset: 0,
  },
  bar: { marks: [bar(-3)], inset: 0 },
  lollipop: { marks: [circle('hollow', -6, 6)], inset: 12 },
  one: { marks: [bar(-5), bar(-10)], inset: 0 },
  zeroOrOne: { marks: [bar(-5), circle('hollow', -14, 4.5)], inset: 0 },
  oneOrMany: { marks: [...CROW, bar(-16)], inset: 0 },
  zeroOrMany: { marks: [...CROW, circle('hollow', -18, 4.5)], inset: 0 },
};

/** How far back from the tip the line stops for a head, at `scale`. */
export function headInset(head: ArrowHead, scale: number): number {
  return head === 'none' ? 0 : HEADS[head].inset * scale;
}

/** The scale of the heads on a line of `strokeWidth`: the theme's scale,
 *  growing gently with lines thicker than the default. */
export function headScale(arrowScale: number, strokeWidth: number): number {
  return arrowScale * Math.max(1, Math.sqrt(strokeWidth / 1.6));
}

/**
 * The paths of one head with its tip at `tip`, pointing along `dir` (the
 * direction the line travels into the tip).
 */
export function headPaths(
  head: ArrowHead,
  tip: Point,
  dir: Dir,
  scale: number,
  color: string,
  behind: string,
  strokeWidth: number
): ScenePath[] {
  if (head === 'none') return [];
  const at = (u: number, v: number): string =>
    fmtPoint(
      tip.x + (dir.x * u - dir.y * v) * scale,
      tip.y + (dir.y * u + dir.x * v) * scale
    );
  const outline = Math.max(1.2, strokeWidth * 0.85);
  const out: ScenePath[] = [];
  for (const m of HEADS[head].marks) {
    let d: string;
    if (m.kind === 'poly') {
      d = m.pts.map(([u, v], i) => `${i ? 'L' : 'M'}${at(u, v)}`).join(' ');
      if (m.closed) d += ' Z';
    } else {
      const r = fmt(m.r * scale);
      const arc = `A${r},${r} 0 1 1`;
      d =
        `M${at(m.u - m.r, 0)} ${arc} ${at(m.u + m.r, 0)} ` +
        `${arc} ${at(m.u - m.r, 0)} Z`;
    }
    if (m.paint === 'solid')
      out.push({
        type: 'path',
        d,
        fill: color,
        stroke: 'none',
        'data-drawsmith-piece': 'solid',
      });
    else
      out.push({
        type: 'path',
        d,
        fill: m.paint === 'hollow' ? behind : 'none',
        stroke: color,
        strokeWidth: m.paint === 'hollow' ? outline : strokeWidth,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'data-drawsmith-piece': 'stroke',
      });
  }
  return out;
}
