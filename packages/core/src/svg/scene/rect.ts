import { fmt, fmtPoint } from '../format';

/** A rectangle as path data, its corners rounded by `r` (clamped to half of
 *  each side, as SVG clamps a `rect`'s `rx`). Plain paths keep the record
 *  set small: every filled area of the scene is a path. */
export function rectPath(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): string {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  if (rr < 0.01)
    return `M${fmtPoint(x, y)} H${fmt(x + w)} V${fmt(y + h)} H${fmt(x)} Z`;
  const a = `A${fmt(rr)},${fmt(rr)} 0 0 1`;
  return (
    `M${fmtPoint(x + rr, y)} H${fmt(x + w - rr)} ${a} ${fmtPoint(x + w, y + rr)} ` +
    `V${fmt(y + h - rr)} ${a} ${fmtPoint(x + w - rr, y + h)} ` +
    `H${fmt(x + rr)} ${a} ${fmtPoint(x, y + h - rr)} ` +
    `V${fmt(y + rr)} ${a} ${fmtPoint(x + rr, y)} Z`
  );
}
