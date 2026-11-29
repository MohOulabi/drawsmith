/*
 * Affine matrices as SVG and PDF both write them, `[a b c d e f]`, mapping
 * (x, y) to (a x + c y + e, b x + d y + f), and SVG's `transform`
 * attribute read into one.
 */

/** `[a, b, c, d, e, f]`. */
export type Matrix = readonly [number, number, number, number, number, number];

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** `m` applied after `n`: a point goes through `n` first. */
export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

/** Where `m` takes the point (x, y). */
export function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/** The inverse of `m`, or undefined when it flattens the plane. */
export function invert(m: Matrix): Matrix | undefined {
  const det = m[0] * m[3] - m[1] * m[2];
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return undefined;
  return [
    m[3] / det,
    -m[1] / det,
    -m[2] / det,
    m[0] / det,
    (m[2] * m[5] - m[3] * m[4]) / det,
    (m[1] * m[4] - m[0] * m[5]) / det,
  ];
}

export function isIdentity(m: Matrix): boolean {
  return (
    m[0] === 1 &&
    m[1] === 0 &&
    m[2] === 0 &&
    m[3] === 1 &&
    m[4] === 0 &&
    m[5] === 0
  );
}

const DEG = Math.PI / 180;

/** Cosine and sine of a turn in degrees, exact for the right angles, so a
 *  quarter turn writes no stray digits. */
function cosSin(degrees: number): [number, number] {
  const d = ((degrees % 360) + 360) % 360;
  if (d === 0) return [1, 0];
  if (d === 90) return [0, 1];
  if (d === 180) return [-1, 0];
  if (d === 270) return [0, -1];
  return [Math.cos(d * DEG), Math.sin(d * DEG)];
}

/**
 * SVG's `transform` attribute as one matrix: `matrix`, `translate`,
 * `scale`, `rotate` (with or without its centre), `skewX` and `skewY`, in
 * the order written. Undefined for a list it cannot read, which the
 * caller draws untransformed.
 */
export function parseTransform(value: string): Matrix | undefined {
  let m: Matrix = IDENTITY;
  const re = /\s*,?\s*([a-zA-Z]+)\s*\(([^)]*)\)/y;
  let at = 0;
  const rest = value.trim();
  re.lastIndex = 0;
  while (at < rest.length) {
    re.lastIndex = at;
    const hit = re.exec(rest);
    if (!hit) return undefined;
    at = re.lastIndex;
    const args = (hit[2] as string)
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (args.some(a => !Number.isFinite(a))) return undefined;
    const [p = 0, q, r, s, t, u] = args;
    let step: Matrix;
    switch (hit[1]) {
      case 'matrix':
        if (args.length !== 6) return undefined;
        step = [
          p,
          q as number,
          r as number,
          s as number,
          t as number,
          u as number,
        ];
        break;
      case 'translate':
        step = [1, 0, 0, 1, p, q ?? 0];
        break;
      case 'scale':
        step = [p, 0, 0, q ?? p, 0, 0];
        break;
      case 'rotate': {
        const [c, sn] = cosSin(p);
        const turn: Matrix = [c, sn, -sn, c, 0, 0];
        if (q !== undefined && r !== undefined)
          step = multiply(multiply([1, 0, 0, 1, q, r], turn), [
            1,
            0,
            0,
            1,
            -q,
            -r,
          ]);
        else step = turn;
        break;
      }
      case 'skewX':
        step = [1, 0, Math.tan(p * DEG), 1, 0, 0];
        break;
      case 'skewY':
        step = [1, Math.tan(p * DEG), 0, 1, 0, 0];
        break;
      default:
        return undefined;
    }
    m = multiply(m, step);
  }
  return m;
}
