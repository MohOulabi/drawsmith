import { describe, expect, it } from 'vitest';

import { BUILTIN_SHAPES, type BuiltinShape, type DiagramNode } from '../model';
import { type ShapeStyle, type SvgPath, shapeElements } from '../svg/shapes';
import { BUILTIN_DEFINITIONS, type ShapeBox } from './index';

/*
 * Label boxes keep text in the body of the shape. For every shape at its
 * default size and stretched, the label box less the default padding of 8 must
 * lie inside the drawn fill, and no visible stroke (the outline, a cap's rim,
 * a fold, a tab, a bar) may run through it. Strokes hidden under a body drawn
 * later, such as the back sheets of a multi-document, do not count.
 */

/** Glyphs with no room inside for a label: junctions, fork, start and final
 *  marks, interface and robustness markers, the collate bow tie and the
 *  star. Their names belong beside the figure, which is the scene's to
 *  place. A text
 *  element is here too: it draws no body for its words to be inside. */
const GLYPHS = new Set<BuiltinShape>([
  'icon',
  'text',
  'bar',
  'initial',
  'final',
  'or',
  'summing',
  'lollipop',
  'socket',
  'boundary',
  'control',
  'entityCircle',
  'hourglass',
  'star',
]);

/** Round shapes whose label sits on their widest band by design: only the
 *  centre lines of the padded box must be inside the outline. */
const BANDED = new Set<BuiltinShape>([
  'ellipse',
  'circle',
  'diamond',
  'stadium',
]);

const PAD = 8;
const STYLE: ShapeStyle = { fill: 'FILL', stroke: 'STROKE' };

type Pt = [number, number];

/** Flattens absolute path data (M, L, H, V, C, A, Z) into closed or open
 *  polylines. */
function flatten(d: string): { pts: Pt[]; closed: boolean }[] {
  const tok = d.match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? [];
  const out: { pts: Pt[]; closed: boolean }[] = [];
  let cur: Pt[] = [];
  let x = 0;
  let y = 0;
  let i = 0;
  let cmd = '';
  const n = (): number => Number(tok[i++]);
  while (i < tok.length) {
    if (/[A-Za-z]/.test(tok[i] as string)) cmd = tok[i++] as string;
    if (cmd === 'M') {
      if (cur.length) out.push({ pts: cur, closed: false });
      x = n();
      y = n();
      cur = [[x, y]];
      cmd = 'L';
    } else if (cmd === 'L') {
      x = n();
      y = n();
      cur.push([x, y]);
    } else if (cmd === 'H') {
      x = n();
      cur.push([x, y]);
    } else if (cmd === 'V') {
      y = n();
      cur.push([x, y]);
    } else if (cmd === 'C') {
      const [x1, y1, x2, y2, x3, y3] = [n(), n(), n(), n(), n(), n()];
      for (let k = 1; k <= 32; k++) {
        const t = k / 32;
        const u = 1 - t;
        cur.push([
          u * u * u * x +
            3 * u * u * t * x1 +
            3 * u * t * t * x2 +
            t * t * t * x3,
          u * u * u * y +
            3 * u * u * t * y1 +
            3 * u * t * t * y2 +
            t * t * t * y3,
        ]);
      }
      x = x3;
      y = y3;
    } else if (cmd === 'A') {
      const [rx0, ry0, , large, sweep, x2, y2] = [
        n(),
        n(),
        n(),
        n(),
        n(),
        n(),
        n(),
      ];
      cur.push(...arcPoints(x, y, rx0, ry0, large, sweep, x2, y2));
      x = x2;
      y = y2;
    } else if (cmd === 'Z') {
      out.push({ pts: cur, closed: true });
      cur = [];
      cmd = '';
    } else {
      throw new Error(`unsupported path command ${cmd}`);
    }
  }
  if (cur.length) out.push({ pts: cur, closed: false });
  return out;
}

/** An unrotated SVG arc as points, by the endpoint to centre conversion of
 *  the SVG specification. */
function arcPoints(
  x1: number,
  y1: number,
  rx0: number,
  ry0: number,
  large: number,
  sweep: number,
  x2: number,
  y2: number
): Pt[] {
  let rx = Math.abs(rx0);
  let ry = Math.abs(ry0);
  if (!rx || !ry) return [[x2, y2]];
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const lambda = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * dy * dy - ry * ry * dx * dx;
  const den = rx * rx * dy * dy + ry * ry * dx * dx;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (k * rx * dy) / ry;
  const cyp = (-k * ry * dx) / rx;
  const cx = cxp + (x1 + x2) / 2;
  const cy = cyp + (y1 + y2) / 2;
  const angle = (ux: number, uy: number): number => Math.atan2(uy, ux);
  const t1 = angle((dx - cxp) / rx, (dy - cyp) / ry);
  let dt = angle((-dx - cxp) / rx, (-dy - cyp) / ry) - t1;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  const pts: Pt[] = [];
  for (let s = 1; s <= 48; s++) {
    const t = t1 + (dt * s) / 48;
    pts.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]);
  }
  return pts;
}

/** Nonzero winding over every subpath, each taken as closed for filling. */
function inFill(p: Pt, rings: Pt[][]): boolean {
  let wn = 0;
  for (const ring of rings)
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i] as Pt;
      const b = ring[(i + 1) % ring.length] as Pt;
      const cross =
        (b[0] - a[0]) * (p[1] - a[1]) - (p[0] - a[0]) * (b[1] - a[1]);
      if (a[1] <= p[1]) {
        if (b[1] > p[1] && cross > 0) wn++;
      } else if (b[1] <= p[1] && cross < 0) wn--;
    }
  return wn !== 0;
}

/** Points every half unit along a polyline. */
function along(pts: Pt[], closed: boolean): Pt[] {
  const out: Pt[] = [];
  const ring = closed ? [...pts, pts[0] as Pt] : pts;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1] as Pt;
    const b = ring[i] as Pt;
    const steps = Math.max(
      1,
      Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2)
    );
    for (let s = 0; s <= steps; s++)
      out.push([
        a[0] + ((b[0] - a[0]) * s) / steps,
        a[1] + ((b[1] - a[1]) * s) / steps,
      ]);
  }
  return out;
}

function grid(b: ShapeBox, n: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++)
      out.push([b.x + (b.w * i) / n, b.y + (b.h * j) / n]);
  return out;
}

/** What is wrong with the label box of `name` at `w` by `h`, or ''. With
 *  `whole`, the whole box is checked instead of the shape's label box. */
function labelProblem(
  name: BuiltinShape,
  w: number,
  h: number,
  whole = false
): string {
  const def = BUILTIN_DEFINITIONS.find(d => d.name === name);
  if (!def) return 'no definition';
  const node: DiagramNode = { id: 'n', shape: name };
  const lb = (!whole && def.label?.(w, h, node)) || { x: 0, y: 0, w, h };
  const c = {
    x: lb.x + PAD,
    y: lb.y + PAD,
    w: lb.w - 2 * PAD,
    h: lb.h - 2 * PAD,
  };
  if (c.w <= 0 || c.h <= 0) return '';

  const drawn = shapeElements(def, node, { x: 0, y: 0, w, h }, STYLE)
    .children as SvgPath[];
  const filled = drawn.map(e => e.fill !== 'none');
  const bodies = drawn.map(e => flatten(e.d).map(s => s.pts));
  const fill = drawn.flatMap((_, i) => (filled[i] ? (bodies[i] ?? []) : []));
  const inside = (p: Pt): boolean =>
    p[0] > c.x + 1e-6 &&
    p[0] < c.x + c.w - 1e-6 &&
    p[1] > c.y + 1e-6 &&
    p[1] < c.y + c.h - 1e-6;

  const probes = BANDED.has(name)
    ? [
        ...along(
          [
            [c.x, c.y + c.h / 2],
            [c.x + c.w, c.y + c.h / 2],
          ],
          false
        ),
        ...along(
          [
            [c.x + c.w / 2, c.y],
            [c.x + c.w / 2, c.y + c.h],
          ],
          false
        ),
      ]
    : [
        ...grid(c, 24),
        ...along(
          [
            [c.x, c.y],
            [c.x + c.w, c.y],
            [c.x + c.w, c.y + c.h],
            [c.x, c.y + c.h],
          ],
          true
        ),
      ];
  const outside = probes.find(p => !inFill(p, fill));
  if (outside)
    return `point ${outside.map(v => v.toFixed(1))} is outside the fill`;

  for (let i = 0; i < drawn.length; i++) {
    const el = drawn[i] as SvgPath;
    if (el.stroke === 'none') continue;
    // The outline of a banded shape is allowed to pass the padded corners.
    if (i === 0 && BANDED.has(name)) continue;
    const later = drawn.flatMap((_, j) =>
      j > i && filled[j] ? (bodies[j] ?? []) : []
    );
    for (const sub of flatten(el.d))
      for (const p of along(sub.pts, sub.closed))
        if (inside(p) && !(later.length && inFill(p, later)))
          return `stroke ${i} passes ${p.map(v => v.toFixed(1))}`;
  }
  return '';
}

describe.each(BUILTIN_SHAPES.filter(s => !GLYPHS.has(s)))(
  'the label box of %s',
  name => {
    const def = BUILTIN_DEFINITIONS.find(d => d.name === name);
    const { w, h } = def?.size ?? { w: 0, h: 0 };
    it.each([
      [w, h],
      [w * 2.5, h],
      [w, h * 3],
      [w * 1.5, h * 1.5],
      [w * 1.3, h * 1.6],
    ])('stays in the body at %s by %s', (sw, sh) => {
      expect(labelProblem(name, sw, sh)).toBe('');
    });
  }
);

describe('the label check', () => {
  it.each(['cylinder', 'queue', 'document', 'note', 'package'] as const)(
    'fails %s when its label box is the whole box',
    name => {
      const def = BUILTIN_DEFINITIONS.find(d => d.name === name);
      const { w, h } = def?.size ?? { w: 0, h: 0 };
      expect(labelProblem(name, w, h, true)).not.toBe('');
    }
  );
});
