/* The arrowheads' shapes: what the scene draws at the end of a line, and
   what routing reads to leave room for it (how far back along the line a
   head reaches, and how wide it is across the line).

   Each head is described in its own frame at a scale of 1: the tip at
   0,0, the line arriving from negative `u`, and `v` across the line.
   `inset` is how far back from the tip the line stops, so it never shows
   through a hollow head.

   A head is drawn at its catalogue size on a line of `DEFAULT_STROKE` and
   grows with the square root of a thicker stroke. */

import type { ArrowHead, DiagramEdge } from '../model/types';

/** How a head's shape is painted: filled in the edge colour, outlined and
 *  filled with what is behind it (hollow), or stroked only. */
export type HeadPaint = 'solid' | 'hollow' | 'line';

/** One mark of a head: a polyline or polygon, or a circle. */
export type HeadMark =
  | { kind: 'poly'; pts: [number, number][]; closed: boolean; paint: HeadPaint }
  | { kind: 'circle'; u: number; r: number; paint: HeadPaint };

/** A head: its marks, and how far back the line stops. */
export interface HeadDef {
  marks: HeadMark[];
  inset: number;
}

function poly(
  paint: HeadPaint,
  closed: boolean,
  ...pts: [number, number][]
): HeadMark {
  return { kind: 'poly', pts, closed, paint };
}

function circle(paint: HeadPaint, u: number, r: number): HeadMark {
  return { kind: 'circle', u, r, paint };
}

function bar(u: number, half = 6): HeadMark {
  return poly('line', false, [u, -half], [u, half]);
}

const CROW: HeadMark[] = [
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
export const HEADS: Readonly<Record<Exclude<ArrowHead, 'none'>, HeadDef>> = {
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

/** The width of the stroke a hollow head is outlined with, on a line of
 *  `strokeWidth`. */
export function headOutline(strokeWidth: number): number {
  return Math.max(1.2, strokeWidth * 0.85);
}

/** How far back from its tip a head reaches along the line, at a scale of
 *  1: its furthest mark. */
export function headLength(head: Exclude<ArrowHead, 'none'>): number {
  let far = 0;
  for (const m of HEADS[head].marks)
    if (m.kind === 'circle') far = Math.max(far, m.r - m.u);
    else for (const [u] of m.pts) far = Math.max(far, -u);
  return far;
}

/** How far a head reaches to either side of the line, at a scale of 1. */
export function headHalfWidth(head: Exclude<ArrowHead, 'none'>): number {
  let half = 0;
  for (const m of HEADS[head].marks)
    if (m.kind === 'circle') half = Math.max(half, m.r);
    else for (const [, v] of m.pts) half = Math.max(half, Math.abs(v));
  return half;
}

/** The stroke a head is drawn at its catalogue size on, and the stroke
 *  routing takes for an edge that names none. */
export const DEFAULT_STROKE = 1.6;

/** The heads an edge draws at its two ends. */
export function headsOf(edge: DiagramEdge): { from: ArrowHead; to: ArrowHead } {
  const message = edge.variant === 'message';
  const type = edge.messageType ?? 'sync';
  return {
    from: edge.fromHead ?? 'none',
    to: edge.toHead ?? (message && type !== 'sync' ? 'open' : 'solid'),
  };
}

/** The scale of the heads on a line of `strokeWidth`: `base` (the theme's
 *  scale when drawing, 1 when leaving room), growing gently with lines
 *  thicker than `DEFAULT_STROKE`. */
export function headScale(base: number, strokeWidth: number): number {
  return base * Math.max(1, Math.sqrt(strokeWidth / DEFAULT_STROKE));
}

/** How wide what an end with `head` draws is, across a line of `stroke`:
 *  the head at the scale it grows to on that line, with its outline.
 *  Undefined for an end with no head, which draws only the line. */
export function headWidth(head: ArrowHead, stroke: number): number | undefined {
  if (head === 'none') return undefined;
  return 2 * headHalfWidth(head) * headScale(1, stroke) + headOutline(stroke);
}
