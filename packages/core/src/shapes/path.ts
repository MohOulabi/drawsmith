/**
 * Small builders for path data. Every number goes through `num`, so the same
 * box gives the same string in every runtime.
 */

/** A number with at most two decimals, never `-0`. */
export function num(n: number): string {
  const r = Math.round(n * 100) / 100;
  return r === 0 ? '0' : String(r);
}

/** `x,y` with both numbers formatted. */
export function pt(x: number, y: number): string {
  return `${num(x)},${num(y)}`;
}

/** A closed polygon through flat `x, y` pairs. */
export function poly(...xy: number[]): string {
  let d = `M${pt(xy[0] ?? 0, xy[1] ?? 0)}`;
  for (let i = 2; i < xy.length; i += 2)
    d += ` L${pt(xy[i] ?? 0, xy[i + 1] ?? 0)}`;
  return `${d} Z`;
}

/** A rectangle with corners rounded the way SVG rounds a `rect` with `rx`:
 *  each radius is clamped to half its side, so a sliver gets elliptical
 *  corners rather than overlapping ones. */
export function rectPath(
  x: number,
  y: number,
  w: number,
  h: number,
  r = 0
): string {
  if (!(r > 0)) return poly(x, y, x + w, y, x + w, y + h, x, y + h);
  const rx = Math.min(r, w / 2);
  const ry = Math.min(r, h / 2);
  const a = `A${pt(rx, ry)} 0 0 1`;
  return (
    `M${pt(x + rx, y)} L${pt(x + w - rx, y)} ${a} ${pt(x + w, y + ry)} ` +
    `L${pt(x + w, y + h - ry)} ${a} ${pt(x + w - rx, y + h)} ` +
    `L${pt(x + rx, y + h)} ${a} ${pt(x, y + h - ry)} ` +
    `L${pt(x, y + ry)} ${a} ${pt(x + rx, y)} Z`
  );
}

/** An ellipse as two arcs, starting at its left end. */
export function ellipsePath(
  cx: number,
  cy: number,
  rx: number,
  ry: number
): string {
  const a = `A${pt(rx, ry)} 0 1 1`;
  return `M${pt(cx - rx, cy)} ${a} ${pt(cx + rx, cy)} ${a} ${pt(cx - rx, cy)} Z`;
}
