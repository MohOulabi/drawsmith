/** Where the live figure sits on a card, from its top right, in canvas
 *  units. The page's card and the exported picture both read it. */
export const FIGURE = {
  /** From the right edge to the figure's end. */
  right: 12,
  /** Baseline of the figure. */
  baseline: 24,
  /** The sparkline's box, below the figure. */
  spark: { w: 58, h: 13, top: 32 },
} as const;

/**
 * A sparkline as SVG path data in a box of `w` by `h`, from the left: the
 * readings scaled between their own least and most, with a floor so a
 * flat line stays flat rather than filling the box with noise.
 */
export function sparkPath(
  values: readonly number[],
  w: number,
  h: number,
  x = 0,
  y = 0
): string {
  if (values.length < 2) return '';
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = Math.max(hi - lo, hi * 0.35, 1e-6);
  const mid = (hi + lo) / 2;
  const step = w / (values.length - 1);
  return values
    .map((v, i) => {
      const px = x + i * step;
      const py = y + h / 2 - ((v - mid) / span) * h;
      return `${i ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`;
    })
    .join('');
}
