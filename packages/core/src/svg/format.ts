/**
 * The one number format of the SVG output: rounded half up to two decimals,
 * written without an exponent and without trailing zeros, and never `-0`.
 * Every number the scene and the renderer write goes through here, so the
 * same input gives the same bytes in every engine.
 */

/** `n` rounded to 0.01, as a number. Not a finite number gives 0. */
export function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const r = Math.round(n * 100) / 100;
  return r === 0 ? 0 : r;
}

/** `n` rounded to 0.01 and written out: `12`, `-3.5`, `0.25`. */
export function fmt(n: number): string {
  const r = round2(n);
  if (r === 0) return '0';
  /* toFixed never uses an exponent below 1e21; coordinates stay far below
     that. Trailing zeros, and a bare trailing point, are dropped. */
  return r.toFixed(2).replace(/\.?0+$/, '');
}

/** `x,y`, both formatted. */
export function fmtPoint(x: number, y: number): string {
  return `${fmt(x)},${fmt(y)}`;
}
