/*
 * SVG path data as the four things PDF draws with: move, line, cubic
 * curve and close. Quadratic curves become the cubic they equal, and
 * elliptical arcs become cubics of at most a quarter turn each, as SVG's
 * implementation notes describe the arc's centre.
 */

/** One step of a path, in absolute coordinates. */
export type Segment =
  | { op: 'M'; x: number; y: number }
  | { op: 'L'; x: number; y: number }
  | {
      op: 'C';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      x: number;
      y: number;
    }
  | { op: 'Z' };

const ARGS: Record<string, number> = {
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

/** Reads the tokens of path data: command letters and numbers, with an
 *  arc's flags read as single digits, as SVG allows them unspaced. */
function* tokens(d: string): Generator<string | number> {
  const re =
    /\s*,?\s*(?:([MmLlHhVvCcSsQqTtAaZz])|([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?))/y;
  let at = 0;
  let command = '';
  let count = 0;
  const blank = /[\s,]*$/y;
  while (at < d.length) {
    blank.lastIndex = at;
    if (blank.test(d)) return;
    // an arc's two flags are one digit each and may touch what follows
    const slot = command === 'a' ? count % 7 : -1;
    if (slot === 3 || slot === 4) {
      const flag = /\s*,?\s*([01])/y;
      flag.lastIndex = at;
      const f = flag.exec(d);
      if (!f) throw new Error('bad arc flag');
      at = flag.lastIndex;
      count++;
      yield Number(f[1]);
      continue;
    }
    re.lastIndex = at;
    const m = re.exec(d);
    if (!m) throw new Error(`cannot read path data at ${at}`);
    at = re.lastIndex;
    if (m[1]) {
      command = m[1].toLowerCase();
      count = 0;
      yield m[1];
    } else {
      count++;
      yield Number(m[2]);
    }
  }
}

/** The cubic curves of an elliptical arc from (x0, y0), as SVG's
 *  implementation notes give its centre. */
function arcToCubics(
  x0: number,
  y0: number,
  rxIn: number,
  ryIn: number,
  angle: number,
  large: boolean,
  sweep: boolean,
  x: number,
  y: number,
  out: Segment[]
): void {
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if ((x0 === x && y0 === y) || rx === 0 || ry === 0) {
    if (x0 !== x || y0 !== y) out.push({ op: 'L', x, y });
    return;
  }
  const phi = (angle * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x0 - x) / 2;
  const dy = (y0 - y) / 2;
  const x1 = cos * dx + sin * dy;
  const y1 = -sin * dx + cos * dy;
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) {
    const k = Math.sqrt(lambda);
    rx *= k;
    ry *= k;
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  let co = Math.sqrt(Math.max(0, num / den));
  if (large === sweep) co = -co;
  const cx1 = (co * rx * y1) / ry;
  const cy1 = (-co * ry * x1) / rx;
  const cx = cos * cx1 - sin * cy1 + (x0 + x) / 2;
  const cy = sin * cx1 + cos * cy1 + (y0 + y) / 2;
  const vAngle = (ux: number, uy: number, vx: number, vy: number): number => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const t1 = vAngle(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let dt = vAngle(
    (x1 - cx1) / rx,
    (y1 - cy1) / ry,
    (-x1 - cx1) / rx,
    (-y1 - cy1) / ry
  );
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  else if (sweep && dt < 0) dt += 2 * Math.PI;
  const pieces = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9));
  const step = dt / pieces;
  const k = (4 / 3) * Math.tan(step / 4);
  const point = (t: number): [number, number] => {
    const ex = rx * Math.cos(t);
    const ey = ry * Math.sin(t);
    return [cos * ex - sin * ey + cx, sin * ex + cos * ey + cy];
  };
  const tangent = (t: number): [number, number] => {
    const ex = -rx * Math.sin(t);
    const ey = ry * Math.cos(t);
    return [cos * ex - sin * ey, sin * ex + cos * ey];
  };
  let t = t1;
  for (let i = 0; i < pieces; i++) {
    const a = t;
    const b = i === pieces - 1 ? t1 + dt : t + step;
    const [ax, ay] = point(a);
    const [bx, by] = i === pieces - 1 ? [x, y] : point(b);
    const [adx, ady] = tangent(a);
    const [bdx, bdy] = tangent(b);
    out.push({
      op: 'C',
      x1: ax + k * adx,
      y1: ay + k * ady,
      x2: bx - k * bdx,
      y2: by - k * bdy,
      x: bx,
      y: by,
    });
    t = b;
  }
}

/**
 * Path data as absolute moves, lines, cubics and closes. Throws on data
 * it cannot read; what was read before a fault is not drawn either,
 * where a browser would draw up to it.
 */
export function parsePath(d: string): Segment[] {
  const out: Segment[] = [];
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  // the last control point, for S and T
  let cx = 0;
  let cy = 0;
  let last = '';
  let command = '';
  const list = [...tokens(d)];
  let i = 0;
  const take = (): number => {
    const v = list[i++];
    if (typeof v !== 'number') throw new Error('path data ends early');
    return v;
  };
  while (i < list.length) {
    const t = list[i];
    if (typeof t === 'string') {
      command = t;
      i++;
      if (command === 'z' || command === 'Z') {
        out.push({ op: 'Z' });
        x = sx;
        y = sy;
        last = 'z';
        continue;
      }
    } else if (!command) throw new Error('path data starts with a number');
    const rel = command === command.toLowerCase();
    const c = command.toLowerCase();
    if ((ARGS[c] ?? 0) === 0) throw new Error('numbers after a close');
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    switch (c) {
      case 'm': {
        x = ox + take();
        y = oy + take();
        sx = x;
        sy = y;
        out.push({ op: 'M', x, y });
        // further pairs are lines
        command = rel ? 'l' : 'L';
        break;
      }
      case 'l':
        x = ox + take();
        y = oy + take();
        out.push({ op: 'L', x, y });
        break;
      case 'h':
        x = ox + take();
        out.push({ op: 'L', x, y });
        break;
      case 'v':
        y = oy + take();
        out.push({ op: 'L', x, y });
        break;
      case 'c': {
        const x1 = ox + take();
        const y1 = oy + take();
        const x2 = ox + take();
        const y2 = oy + take();
        x = ox + take();
        y = oy + take();
        out.push({ op: 'C', x1, y1, x2, y2, x, y });
        cx = x2;
        cy = y2;
        break;
      }
      case 's': {
        const x1 = last === 'c' || last === 's' ? 2 * x - cx : x;
        const y1 = last === 'c' || last === 's' ? 2 * y - cy : y;
        const x2 = ox + take();
        const y2 = oy + take();
        x = ox + take();
        y = oy + take();
        out.push({ op: 'C', x1, y1, x2, y2, x, y });
        cx = x2;
        cy = y2;
        break;
      }
      case 'q':
      case 't': {
        let qx: number;
        let qy: number;
        if (c === 'q') {
          qx = ox + take();
          qy = oy + take();
        } else if (last === 'q' || last === 't') {
          qx = 2 * x - cx;
          qy = 2 * y - cy;
        } else {
          qx = x;
          qy = y;
        }
        const nx = ox + take();
        const ny = oy + take();
        out.push({
          op: 'C',
          x1: x + ((qx - x) * 2) / 3,
          y1: y + ((qy - y) * 2) / 3,
          x2: nx + ((qx - nx) * 2) / 3,
          y2: ny + ((qy - ny) * 2) / 3,
          x: nx,
          y: ny,
        });
        cx = qx;
        cy = qy;
        x = nx;
        y = ny;
        break;
      }
      case 'a': {
        const rx = take();
        const ry = take();
        const angle = take();
        const large = take() !== 0;
        const sweep = take() !== 0;
        const nx = ox + take();
        const ny = oy + take();
        arcToCubics(x, y, rx, ry, angle, large, sweep, nx, ny, out);
        x = nx;
        y = ny;
        break;
      }
    }
    last = c;
  }
  return out;
}
