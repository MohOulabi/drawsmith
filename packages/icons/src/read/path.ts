/*
 * Path data, read and rewritten. Reading accepts the SVG path grammar and
 * nothing else; rewriting turns every command into an absolute move, line,
 * cubic or quadratic curve, so that any affine transform (a group's
 * `transform`, an alias's flip) applies point by point.
 */

/** An affine transform `[a, b, c, d, e, f]`, as SVG's `matrix()`. */
export type Matrix = [number, number, number, number, number, number];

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

export function isIdentity(m: Matrix): boolean {
  return m.every((v, i) => v === IDENTITY[i]);
}

/** How much `m` scales lengths, on average over directions. */
export function scaleOf(m: Matrix): number {
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
}

const ARITY: Readonly<Record<string, number>> = {
  m: 2,
  l: 2,
  h: 1,
  v: 1,
  c: 6,
  s: 4,
  q: 4,
  t: 2,
  a: 7,
  z: 0,
};

const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const SPACE = /[\s,]*/y;

/** One command as written, with every set of numbers it was given. */
interface Raw {
  c: string;
  n: number[];
}

/** The commands of `d`, or undefined when it is not path data. */
function scan(d: string, maxNumbers: number): Raw[] | undefined {
  const out: Raw[] = [];
  let at = 0;
  let count = 0;
  const skip = (): void => {
    SPACE.lastIndex = at;
    SPACE.exec(d);
    at = SPACE.lastIndex;
  };
  skip();
  while (at < d.length) {
    const c = d[at] as string;
    const lower = c.toLowerCase();
    const arity = ARITY[lower];
    if (arity === undefined) return undefined;
    if (out.length === 0 && lower !== 'm') return undefined;
    at++;
    skip();
    const n: number[] = [];
    if (arity > 0)
      for (;;) {
        for (let k = 0; k < arity; k++) {
          let v: number | undefined;
          if (lower === 'a' && (k === 3 || k === 4)) {
            const ch = d[at];
            if (ch === '0' || ch === '1') {
              v = ch === '1' ? 1 : 0;
              at++;
            }
          } else {
            NUMBER.lastIndex = at;
            const m = NUMBER.exec(d);
            if (m) {
              at = NUMBER.lastIndex;
              v = Number(m[0]);
            }
          }
          if (v === undefined || !Number.isFinite(v)) return undefined;
          n.push(v);
          skip();
        }
        count += arity;
        if (count > maxNumbers) return undefined;
        NUMBER.lastIndex = at;
        if (!NUMBER.test(d)) break;
      }
    out.push({ c, n });
  }
  return out.length > 0 ? out : undefined;
}

/** A segment in absolute coordinates: a move, a line, a cubic, a
 *  quadratic or a close. */
type Seg =
  | { k: 'M' | 'L'; p: [number, number] }
  | { k: 'C'; p: [number, number, number, number, number, number] }
  | { k: 'Q'; p: [number, number, number, number] }
  | { k: 'Z' };

/**
 * Cubic curves for the arc from (x1, y1) to (x2, y2), as the SVG
 * specification's endpoint-to-centre conversion gives it, one curve per
 * quarter turn at most.
 */
function arcToCubics(
  x1: number,
  y1: number,
  rx0: number,
  ry0: number,
  angle: number,
  large: number,
  sweep: number,
  x2: number,
  y2: number
): Seg[] {
  let rx = Math.abs(rx0);
  let ry = Math.abs(ry0);
  if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2))
    return [{ k: 'L', p: [x2, y2] }];
  const phi = (angle * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let co = Math.sqrt(Math.max(0, num / den));
  if (large === sweep) co = -co;
  const cxp = (co * rx * y1p) / ry;
  const cyp = (-co * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const angleOf = (ux: number, uy: number, vx: number, vy: number): number => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const t1 = angleOf(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dt = angleOf(
    (x1p - cxp) / rx,
    (y1p - cyp) / ry,
    (-x1p - cxp) / rx,
    (-y1p - cyp) / ry
  );
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  else if (sweep && dt < 0) dt += 2 * Math.PI;
  const parts = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9));
  const step = dt / parts;
  const kappa = (4 / 3) * Math.tan(step / 4);
  const point = (t: number): [number, number] => [
    cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin,
    cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos,
  ];
  const deriv = (t: number): [number, number] => [
    -rx * Math.sin(t) * cos - ry * Math.cos(t) * sin,
    -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos,
  ];
  const out: Seg[] = [];
  let t = t1;
  for (let i = 0; i < parts; i++) {
    const a = point(t);
    const b = point(t + step);
    const da = deriv(t);
    const db = deriv(t + step);
    const end: [number, number] = i === parts - 1 ? [x2, y2] : b;
    out.push({
      k: 'C',
      p: [
        a[0] + kappa * da[0],
        a[1] + kappa * da[1],
        b[0] - kappa * db[0],
        b[1] - kappa * db[1],
        end[0],
        end[1],
      ],
    });
    t += step;
  }
  return out;
}

/** `raw` as absolute moves, lines, cubics, quadratics and closes. */
function absolute(raw: Raw[]): Seg[] {
  const out: Seg[] = [];
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  /* The last control point, for the smooth curves that reflect it. */
  let cx = 0;
  let cy = 0;
  let last = '';
  for (const { c, n } of raw) {
    const lower = c.toLowerCase();
    const rel = c === lower;
    const arity = ARITY[lower] ?? 0;
    if (arity === 0) {
      out.push({ k: 'Z' });
      x = sx;
      y = sy;
      last = 'z';
      continue;
    }
    for (let i = 0; i < n.length; i += arity) {
      const v = n.slice(i, i + arity);
      const ox = rel ? x : 0;
      const oy = rel ? y : 0;
      const at = (j: number): number => (v[j] as number) + (j % 2 ? oy : ox);
      switch (lower) {
        case 'm':
          if (i === 0) {
            x = at(0);
            y = at(1);
            sx = x;
            sy = y;
            out.push({ k: 'M', p: [x, y] });
          } else {
            x = at(0);
            y = at(1);
            out.push({ k: 'L', p: [x, y] });
          }
          last = 'l';
          break;
        case 'l':
          x = at(0);
          y = at(1);
          out.push({ k: 'L', p: [x, y] });
          last = 'l';
          break;
        case 'h':
          x = (v[0] as number) + (rel ? x : 0);
          out.push({ k: 'L', p: [x, y] });
          last = 'l';
          break;
        case 'v':
          y = (v[0] as number) + (rel ? y : 0);
          out.push({ k: 'L', p: [x, y] });
          last = 'l';
          break;
        case 'c': {
          const p: [number, number, number, number, number, number] = [
            at(0),
            at(1),
            at(2),
            at(3),
            at(4),
            at(5),
          ];
          out.push({ k: 'C', p });
          [cx, cy, x, y] = [p[2], p[3], p[4], p[5]];
          last = 'c';
          break;
        }
        case 's': {
          const r1 = last === 'c' ? 2 * x - cx : x;
          const r2 = last === 'c' ? 2 * y - cy : y;
          const p: [number, number, number, number, number, number] = [
            r1,
            r2,
            at(0),
            at(1),
            at(2),
            at(3),
          ];
          out.push({ k: 'C', p });
          [cx, cy, x, y] = [p[2], p[3], p[4], p[5]];
          last = 'c';
          break;
        }
        case 'q': {
          const p: [number, number, number, number] = [
            at(0),
            at(1),
            at(2),
            at(3),
          ];
          out.push({ k: 'Q', p });
          [cx, cy, x, y] = p;
          last = 'q';
          break;
        }
        case 't': {
          const q1 = last === 'q' ? 2 * x - cx : x;
          const q2 = last === 'q' ? 2 * y - cy : y;
          const p: [number, number, number, number] = [q1, q2, at(0), at(1)];
          out.push({ k: 'Q', p });
          [cx, cy, x, y] = p;
          last = 'q';
          break;
        }
        case 'a': {
          const ex = (v[5] as number) + ox;
          const ey = (v[6] as number) + oy;
          out.push(
            ...arcToCubics(
              x,
              y,
              v[0] as number,
              v[1] as number,
              v[2] as number,
              v[3] as number,
              v[4] as number,
              ex,
              ey
            )
          );
          x = ex;
          y = ey;
          last = 'a';
          break;
        }
      }
    }
  }
  return out;
}

/** A number for path data: at most three decimals, no trailing zeros. */
export function num(n: number): string {
  const r = Math.round(n * 1000) / 1000;
  if (r === 0) return '0';
  return r.toFixed(3).replace(/\.?0+$/, '');
}

/** Options for reading path data. */
export interface PathLimits {
  /** Longest path data accepted, in characters. */
  maxLength: number;
  /** Most numbers accepted in one path. */
  maxNumbers: number;
}

export const PATH_LIMITS: PathLimits = { maxLength: 32_768, maxNumbers: 8_192 };

/** A box as left, top, right, bottom. */
export type PathBox = [number, number, number, number];

/**
 * A box that holds everything `d` draws: the box round its end points and
 * control points, which a curve never leaves. Undefined when `d` is not
 * path data or is over the limits.
 */
export function pathBox(
  d: string,
  limits: PathLimits = PATH_LIMITS
): PathBox | undefined {
  if (typeof d !== 'string' || d.length > limits.maxLength) return undefined;
  const raw = scan(d, limits.maxNumbers);
  if (!raw) return undefined;
  const box: PathBox = [
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ];
  for (const s of absolute(raw)) {
    if (s.k === 'Z') continue;
    for (let i = 0; i < s.p.length; i += 2) {
      const x = s.p[i] as number;
      const y = s.p[i + 1] as number;
      if (x < box[0]) box[0] = x;
      if (y < box[1]) box[1] = y;
      if (x > box[2]) box[2] = x;
      if (y > box[3]) box[3] = y;
    }
  }
  return box;
}

/** Whether two boxes share any point. */
export function boxesMeet(a: PathBox, b: PathBox): boolean {
  return a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
}

/**
 * `d` with `m` applied, as path data starting with an absolute move:
 * otherwise as written (with its whitespace tidied) when `m` is the
 * identity, else rewritten with absolute moves, lines and curves. Undefined
 * when `d` is not path data or is over the limits.
 */
export function transformPath(
  d: string,
  m: Matrix,
  limits: PathLimits = PATH_LIMITS
): string | undefined {
  if (typeof d !== 'string' || d.length > limits.maxLength) return undefined;
  const raw = scan(d, limits.maxNumbers);
  if (!raw) return undefined;
  const fits = (out: string): string | undefined =>
    out.length <= limits.maxLength ? out : undefined;
  if (isIdentity(m))
    return fits(
      raw
        .map(({ c, n }, i) => {
          const list = n.map(v => num(v));
          /* A path's first move is from the origin whichever case it is
             written in. Written absolute, the path means the same when it
             follows another in one `d`. The pairs after a relative move are
             relative lines, and say so once the move is absolute. */
          if (i === 0 && c === 'm') {
            const rest = list.slice(2);
            return `M${list[0]} ${list[1]}${rest.length ? `l${rest.join(' ')}` : ''}`;
          }
          return `${c}${list.join(' ')}`;
        })
        .join('')
    );
  const pt = (x: number, y: number): string =>
    `${num(m[0] * x + m[2] * y + m[4])} ${num(m[1] * x + m[3] * y + m[5])}`;
  const out = absolute(raw)
    .map(s => {
      switch (s.k) {
        case 'Z':
          return 'Z';
        case 'M':
        case 'L':
          return `${s.k}${pt(s.p[0], s.p[1])}`;
        case 'C':
          return `C${pt(s.p[0], s.p[1])} ${pt(s.p[2], s.p[3])} ${pt(s.p[4], s.p[5])}`;
        case 'Q':
          return `Q${pt(s.p[0], s.p[1])} ${pt(s.p[2], s.p[3])}`;
      }
      return '';
    })
    .join('');
  return fits(out);
}
