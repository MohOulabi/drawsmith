/**
 * Whether a dash pattern written by another tool draws dots: every dash
 * in it at most `longest` long, and some gap, not empty, at least as long
 * as its longest dash. The readers of Mermaid's `stroke-dasharray` and
 * draw.io's `dashPattern` ask it, each with the longest dash that still
 * reads as a dot in its units. A pattern that cannot be read is not
 * dotted.
 */
export function isDotPattern(pattern: string, longest: number): boolean {
  const list = pattern
    .trim()
    .split(/[\s,]+/)
    .map(n => Number(n.replace(/px$/i, '')));
  if (list.length === 0 || list.some(n => !Number.isFinite(n) || n < 0))
    return false;
  // An odd list repeats to make pairs, as `stroke-dasharray` does.
  const pairs = list.length % 2 === 1 ? [...list, ...list] : list;
  const dashes = pairs.filter((_, i) => i % 2 === 0);
  const gaps = pairs.filter((_, i) => i % 2 === 1);
  const most = Math.max(...dashes);
  return most <= longest && gaps.some(g => g > 0 && g >= most);
}
