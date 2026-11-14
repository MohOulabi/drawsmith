import type { ArrowHead, Point } from '../../model/types';
import { HEADS, headOutline } from '../../shapes/heads';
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
 * The heads' shapes live in `shapes/heads.ts`, which routing reads too.
 */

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
  const outline = headOutline(strokeWidth);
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
