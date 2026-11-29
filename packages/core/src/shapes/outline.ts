/* A shape's outline as straight segments, so lines can be met with it.

   `flattenPath` reads SVG path data (every command, absolute and relative,
   with implicit repeats) and gives one closed polygon per subpath. Curves
   and arcs are cut into short chords, close enough that a point on a chord
   is within a tenth of a canvas unit of the true curve for shapes up to
   several thousand units across.

   Only `+ - * /` and `Math.sqrt` are used on the way (arcs turn by fixed,
   written-out rotations instead of `Math.sin` and `Math.cos`), so the result
   is the same to the last bit in every JavaScript engine, as layout needs.
   The one exception is an arc whose ellipse is rotated by an angle that is
   not a multiple of 90 degrees, which no built-in shape draws.

   This file imports nothing, so any module can use it, and it is not
   exported from the package's main entry. */

/** A point. */
export interface OutlinePoint {
  x: number;
  y: number;
}

/** A closed polygon: its corners in order, the last joined to the first. */
export type OutlinePolygon = OutlinePoint[];

/* cos and sin of pi / 2^k for k = 5 to 10, written out so that every engine
   turns by exactly the same amount. The sagitta of a chord of angle a on a
   circle of radius r is r (1 - cos(a / 2)); each step keeps it under 0.1
   for the radius beside it. */
const TURNS: readonly [maxRadius: number, cos: number, sin: number][] = [
  [83, 0.9951847266721969, 0.0980171403295606],
  [333, 0.9987954562051724, 0.049067674327418015],
  [1333, 0.9996988186962042, 0.024541228522912288],
  [5333, 0.9999247018391445, 0.012271538285719925],
  [21333, 0.9999811752826011, 0.006135884649154475],
  [Number.POSITIVE_INFINITY, 0.9999952938095762, 0.003067956762965976],
];

const NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/;
const ARGS: Record<string, number> = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  T: 2,
  A: 7,
  Z: 0,
};

/** Splits path data into commands and their numbers. Undefined when the
 *  data is not valid path data. */
function tokens(d: string): { cmd: string; args: number[] }[] | undefined {
  const out: { cmd: string; args: number[] }[] = [];
  let i = 0;
  let current: { cmd: string; args: number[] } | undefined;
  while (i < d.length) {
    const ch = d[i] as string;
    if (ch === ' ' || ch === ',' || ch === '\n' || ch === '\t' || ch === '\r') {
      i++;
      continue;
    }
    if (/[MmLlHhVvCcSsQqTtAaZz]/.test(ch)) {
      current = { cmd: ch, args: [] };
      out.push(current);
      i++;
      continue;
    }
    if (!current) return undefined;
    // Arc flags may be written as single digits with nothing between them.
    const upper = current.cmd.toUpperCase();
    const slot = current.args.length % 7;
    if (
      upper === 'A' &&
      (slot === 3 || slot === 4) &&
      (ch === '0' || ch === '1')
    ) {
      current.args.push(ch === '1' ? 1 : 0);
      i++;
      continue;
    }
    const m = NUMBER_RE.exec(d.slice(i));
    if (!m) return undefined;
    current.args.push(Number(m[0]));
    i += m[0].length;
  }
  return out;
}

function turnFor(r: number): [number, number] {
  for (const [max, c, s] of TURNS) if (r <= max) return [c, s];
  return [TURNS[TURNS.length - 1]?.[1] ?? 1, TURNS[TURNS.length - 1]?.[2] ?? 0];
}

/** Exact cos and sin for multiples of 90 degrees. */
function cosSin(deg: number): [number, number] {
  const q = ((deg % 360) + 360) % 360;
  if (q === 0) return [1, 0];
  if (q === 90) return [0, 1];
  if (q === 180) return [-1, 0];
  if (q === 270) return [0, -1];
  const rad = (q * Math.PI) / 180;
  return [Math.cos(rad), Math.sin(rad)];
}

/** The points of an elliptical arc after its start, as SVG draws it
 *  (endpoint parametrisation, out-of-range radii scaled up). */
function arcPoints(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  rotation: number,
  large: boolean,
  sweep: boolean,
  x2: number,
  y2: number
): OutlinePoint[] {
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2))
    return [{ x: x2, y: y2 }];
  const [cp, sp] = cosSin(rotation);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cp * dx + sp * dy;
  const y1p = -sp * dx + cp * dy;
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    const k = Math.sqrt(lambda);
    rx *= k;
    ry *= k;
  }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let coef = den === 0 ? 0 : Math.sqrt(Math.max(0, num / den));
  if (large === sweep) coef = -coef;
  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;
  const cx = cp * cxp - sp * cyp + (x1 + x2) / 2;
  const cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
  // Start and end as directions on the unit circle.
  let ux = (x1p - cxp) / rx;
  let uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;
  const [c, s0] = turnFor(Math.max(rx, ry));
  const s = sweep ? s0 : -s0;
  const out: OutlinePoint[] = [];
  /* Turn from the start towards the end, one fixed step at a time, until
     the end is less than a step ahead. Rounding can leave the last step a
     hair past the end, so "ahead" allows half a step behind. */
  for (let step = 0; step < 4_100; step++) {
    const along = (ux * vy - uy * vx) * (sweep ? 1 : -1);
    if (ux * vx + uy * vy > c && along > -s0 / 2) break;
    const nx = ux * c - uy * s;
    const ny = ux * s + uy * c;
    ux = nx;
    uy = ny;
    out.push({
      x: cp * rx * ux - sp * ry * uy + cx,
      y: sp * rx * ux + cp * ry * uy + cy,
    });
  }
  out.push({ x: x2, y: y2 });
  return out;
}

function chordCount(points: number[]): number {
  let length = 0;
  for (let i = 2; i < points.length; i += 2) {
    const dx = (points[i] as number) - (points[i - 2] as number);
    const dy = (points[i + 1] as number) - (points[i - 1] as number);
    length += Math.sqrt(dx * dx + dy * dy);
  }
  return Math.min(128, Math.max(8, Math.ceil(length / 6)));
}

function cubic(p: number[], out: OutlinePoint[]): void {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = p as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const n = chordCount(p);
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const c = 3 * u * t * t;
    const d = t * t * t;
    out.push({
      x: a * x0 + b * x1 + c * x2 + d * x3,
      y: a * y0 + b * y1 + c * y2 + d * y3,
    });
  }
}

function quadratic(p: number[], out: OutlinePoint[]): void {
  const [x0, y0, x1, y1, x2, y2] = p as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const n = chordCount(p);
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push({
      x: u * u * x0 + 2 * u * t * x1 + t * t * x2,
      y: u * u * y0 + 2 * u * t * y1 + t * t * y2,
    });
  }
}

/**
 * The closed polygons path data `d` draws, one per subpath. An unclosed
 * subpath is closed. Invalid data gives no polygons. With `closed`, it is
 * given whether each polygon's subpath was closed in `d` itself, in the
 * same order, for a reader that writes the polygons back as a path.
 */
export function flattenPath(d: string, closed?: boolean[]): OutlinePolygon[] {
  const list = tokens(d);
  if (!list) return [];
  const polygons: OutlinePolygon[] = [];
  let poly: OutlinePolygon = [];
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  // The last control point, for S and T.
  let lastCubic: OutlinePoint | undefined;
  let lastQuad: OutlinePoint | undefined;
  const finish = (z = false) => {
    if (poly.length > 1) {
      polygons.push(poly);
      closed?.push(z);
    }
    poly = [];
  };
  for (const { cmd, args } of list) {
    const upper = cmd.toUpperCase();
    const rel = cmd !== upper;
    const n = ARGS[upper] ?? 0;
    if (upper === 'Z') {
      finish(true);
      x = startX;
      y = startY;
      lastCubic = undefined;
      lastQuad = undefined;
      continue;
    }
    if (n === 0 || args.length < n) continue;
    for (let k = 0; k + n <= args.length; k += n) {
      const a = args.slice(k, k + n);
      const ox = rel ? x : 0;
      const oy = rel ? y : 0;
      // Implicit repeats after a move are lines.
      const op = upper === 'M' && k > 0 ? 'L' : upper;
      let nextCubic: OutlinePoint | undefined;
      let nextQuad: OutlinePoint | undefined;
      switch (op) {
        case 'M':
          finish();
          x = (a[0] as number) + ox;
          y = (a[1] as number) + oy;
          startX = x;
          startY = y;
          poly.push({ x, y });
          break;
        case 'L':
          x = (a[0] as number) + ox;
          y = (a[1] as number) + oy;
          poly.push({ x, y });
          break;
        case 'H':
          x = (a[0] as number) + ox;
          poly.push({ x, y });
          break;
        case 'V':
          y = (a[0] as number) + oy;
          poly.push({ x, y });
          break;
        case 'C':
        case 'S': {
          let c1: OutlinePoint;
          let rest: number[];
          if (op === 'C') {
            c1 = { x: (a[0] as number) + ox, y: (a[1] as number) + oy };
            rest = a.slice(2);
          } else {
            c1 = lastCubic
              ? { x: 2 * x - lastCubic.x, y: 2 * y - lastCubic.y }
              : { x, y };
            rest = a;
          }
          const c2 = {
            x: (rest[0] as number) + ox,
            y: (rest[1] as number) + oy,
          };
          const e = {
            x: (rest[2] as number) + ox,
            y: (rest[3] as number) + oy,
          };
          if (poly.length === 0) poly.push({ x, y });
          cubic([x, y, c1.x, c1.y, c2.x, c2.y, e.x, e.y], poly);
          nextCubic = c2;
          x = e.x;
          y = e.y;
          break;
        }
        case 'Q':
        case 'T': {
          let c1: OutlinePoint;
          let e: OutlinePoint;
          if (op === 'Q') {
            c1 = { x: (a[0] as number) + ox, y: (a[1] as number) + oy };
            e = { x: (a[2] as number) + ox, y: (a[3] as number) + oy };
          } else {
            c1 = lastQuad
              ? { x: 2 * x - lastQuad.x, y: 2 * y - lastQuad.y }
              : { x, y };
            e = { x: (a[0] as number) + ox, y: (a[1] as number) + oy };
          }
          if (poly.length === 0) poly.push({ x, y });
          quadratic([x, y, c1.x, c1.y, e.x, e.y], poly);
          nextQuad = c1;
          x = e.x;
          y = e.y;
          break;
        }
        case 'A': {
          const ex = (a[5] as number) + ox;
          const ey = (a[6] as number) + oy;
          if (poly.length === 0) poly.push({ x, y });
          poly.push(
            ...arcPoints(
              x,
              y,
              a[0] as number,
              a[1] as number,
              a[2] as number,
              a[3] !== 0,
              a[4] !== 0,
              ex,
              ey
            )
          );
          x = ex;
          y = ey;
          break;
        }
      }
      lastCubic = nextCubic;
      lastQuad = nextQuad;
    }
  }
  finish();
  return polygons;
}

/** The box around the polygons, or undefined when there are none. */
export function outlineBounds(
  polygons: readonly OutlinePolygon[]
): { minX: number; minY: number; maxX: number; maxY: number } | undefined {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const poly of polygons)
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  return minX === Number.POSITIVE_INFINITY
    ? undefined
    : { minX, minY, maxX, maxY };
}

/**
 * Where the line through `from` in direction `dir` crosses the polygons,
 * as multiples of `dir` from `from` (negative ones are behind it), in
 * increasing order. A line that only touches a corner counts once.
 */
export function lineCrossings(
  polygons: readonly OutlinePolygon[],
  from: OutlinePoint,
  dir: OutlinePoint
): number[] {
  const out: number[] = [];
  for (const poly of polygons)
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i] as OutlinePoint;
      const b = poly[(i + 1) % poly.length] as OutlinePoint;
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const den = dir.x * ey - dir.y * ex;
      if (den === 0) continue;
      const wx = a.x - from.x;
      const wy = a.y - from.y;
      const t = (wx * ey - wy * ex) / den;
      const u = (wx * dir.y - wy * dir.x) / den;
      if (u >= 0 && u <= 1) out.push(t);
    }
  out.sort((p, q) => p - q);
  // Hits at a shared corner come in pairs; keep one.
  return out.filter(
    (t, i) => i === 0 || Math.abs(t - (out[i - 1] as number)) > 1e-9
  );
}

/** Whether `p` is inside the polygons (even-odd, as SVG fills an outline
 *  by default). */
export function insideOutline(
  polygons: readonly OutlinePolygon[],
  p: OutlinePoint
): boolean {
  let inside = false;
  for (const poly of polygons)
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i] as OutlinePoint;
      const b = poly[j] as OutlinePoint;
      if (
        a.y > p.y !== b.y > p.y &&
        p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
      )
        inside = !inside;
    }
  return inside;
}

/** How far `p` is from the nearest point of the polygons' edges. */
export function distanceToOutline(
  polygons: readonly OutlinePolygon[],
  p: OutlinePoint
): number {
  let best = Number.POSITIVE_INFINITY;
  for (const poly of polygons)
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i] as OutlinePoint;
      const b = poly[(i + 1) % poly.length] as OutlinePoint;
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const len = ex * ex + ey * ey;
      let t = len === 0 ? 0 : ((p.x - a.x) * ex + (p.y - a.y) * ey) / len;
      t = Math.max(0, Math.min(1, t));
      const dx = a.x + ex * t - p.x;
      const dy = a.y + ey * t - p.y;
      best = Math.min(best, Math.sqrt(dx * dx + dy * dy));
    }
  return best;
}
