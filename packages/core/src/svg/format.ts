/**
 * The one number format of the SVG output: rounded half up to two decimals,
 * written without an exponent and without trailing zeros, and never `-0`.
 * Every number the scene and the renderer write goes through here, so the
 * same input gives the same bytes in every engine.
 */

/** `n` rounded to 0.01, as a number. Not a finite number gives 0.
 *  @internal */
export function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const r = Math.round(n * 100) / 100;
  return r === 0 ? 0 : r;
}

/** `n` rounded to 0.01 and written out: `12`, `-3.5`, `0.25`.
 *  @internal */
export function fmt(n: number): string {
  const r = round2(n);
  if (r === 0) return '0';
  /* `r` is the double nearest a whole number of hundredths, at least 0.01
     from zero, so its shortest form is those hundredths without trailing
     zeros: what the slower toFixed below writes, and an editor dragging
     hundreds of edges writes it thousands of times a frame. Both write an
     exponent only from 1e21, where toFixed is kept. */
  if (r < 1e21 && r > -1e21) return String(r);
  return r.toFixed(2).replace(/\.?0+$/, '');
}

/** `x,y`, both formatted. */
export function fmtPoint(x: number, y: number): string {
  return `${fmt(x)},${fmt(y)}`;
}
