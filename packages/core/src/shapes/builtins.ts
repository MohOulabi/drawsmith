import type { BuiltinShape, DiagramNode } from '../model';
import { DEFAULT_CORNERS as C, type ShapeCorners } from './corners';
import { ellipsePath, num, poly, pt, rectPath } from './path';
import type { ShapeBox, ShapeDefinition, ShapePart } from './types';

/*
 * The built-in catalogue: one definition per name in BUILTIN_SHAPES. Each
 * outline is a function of the box alone (and, for corner radii and the
 * fragment's tab side, of the node's style), in the node's own coordinates.
 * Shapes that differ by a parameter share one generator.
 *
 * Every rounded corner comes from the corner scale the registry passes (the
 * theme's `node.radii`), never from a number of its own, and a node's
 * `style.radius` wins wherever the shape has one corner radius. Corners a
 * shape's geometry decides are not on the scale: a stadium's ends are half
 * its height, a delay's and a display's are half circles, and the fragment
 * tab's and the card's cut corners are bevels, not curves.
 */

type Outline = ShapeDefinition['outline'];
type Extra = Omit<ShapeDefinition, 'name' | 'size' | 'outline'>;

/** The built-ins a node's radius rounds; a test holds this to what the
 *  outlines and parts draw. */
const RADIUS =
  'rect round lifeline bar predefined internalStorage component callout';

/** The shapes that draw no icon with their label: words alone, the parts
 *  of a sequence diagram, and the figures whose label is drawn under
 *  them. (A lifeline whose icon is `user` is an actor, which is its own
 *  figure.) */
const NO_ICON =
  'text lifeline fragment initial final bar or summing lollipop socket boundary control entityCircle hourglass';

/** Where each run of built-ins in one palette category starts: the catalogue
 *  lists them in runs, `basic` first. */
const RUNS: Readonly<Record<string, string>> = {
  lifeline: 'uml',
  bar: 'state',
  predefined: 'flowchart',
  package: 'uml',
  triangle: 'general',
};
let run = 'basic';

function def(
  name: BuiltinShape,
  w: number,
  h: number,
  outline: Outline,
  extra?: Extra
): ShapeDefinition {
  const label = LABELS[name];
  run = RUNS[name] ?? run;
  return {
    name,
    size: { w, h },
    outline,
    ...(label && { label }),
    ...(RADIUS.split(' ').includes(name) && { radius: true }),
    ...(NO_ICON.split(' ').includes(name) && { icon: false }),
    category: run,
    ...extra,
  };
}

function radius(node: DiagramNode, fallback: number): number {
  return node.style?.radius ?? fallback;
}

/** A rule (a stroked line with no fill). */
function rule(d: string): ShapePart {
  return { type: 'path', d };
}

function body(d: string): ShapePart {
  return { type: 'path', d, paint: 'body' };
}

/** Ellipse-like shapes lay their label out in the middle 72 percent of the
 *  width, which keeps long labels inside the curve. */
function roundLabel(w: number, h: number): ShapeBox {
  return { x: w * 0.14, y: 0, w: w * 0.72, h };
}

function ellipseOutline(w: number, h: number): string {
  return ellipsePath(w / 2, h / 2, w / 2, h / 2);
}

function circleOutline(w: number, h: number): string {
  const r = Math.min(w, h) / 2;
  return ellipsePath(w / 2, h / 2, r, r);
}

/** A circle standing at the top of the box, for the UML glyphs whose figure
 *  hangs below it. */
function topCircle(w: number, r: number): string {
  return ellipsePath(w / 2, r, r, r);
}

function plainRect(w: number, h: number): string {
  return rectPath(0, 0, w, h);
}

/** A box rounded on the scale's step `k`, or by the node's own radius. */
function rounded(k: keyof ShapeCorners): Outline {
  return (w, h, n, c = C) => rectPath(0, 0, w, h, radius(n, c[k]));
}

function documentPath(x: number, y: number, w: number, h: number): string {
  const v = Math.min(12, h * 0.18);
  return (
    `M${pt(x, y)} L${pt(x + w, y)} L${pt(x + w, y + h - v)} ` +
    `C${pt(x + w * 0.66, y + h + v)} ${pt(x + w * 0.34, y + h - 2 * v)} ` +
    `${pt(x, y + h - v)} Z`
  );
}

function multiDocLayers(w: number, h: number): string[] {
  const d = Math.min(7, h * 0.1, w * 0.06);
  return [
    documentPath(2 * d, 0, w - 2 * d, h - 2 * d),
    documentPath(d, d, w - 2 * d, h - 2 * d),
    documentPath(0, 2 * d, w - 2 * d, h - 2 * d),
  ];
}

/** A box whose corners are pulled in by `s`, one multiplier per corner from
 *  the top left clockwise: parallelogram, trapezoid and manual operation. */
function slant(cap: number, tl: number, tr: number, br: number, bl: number) {
  return (w: number, h: number): string => {
    const s = Math.min(cap, w * 0.18);
    return poly(tl * s, 0, w - tr * s, 0, w - br * s, h, bl * s, h);
  };
}

/** A box with a point on the right, and on the left either a flat side
 *  (send signal) or a notch the same depth as the point (step). */
function pointed(cap: number, frac: number, left: 'flat' | 'notch') {
  return (w: number, h: number): string => {
    const p = Math.min(cap, w * frac);
    const cy = h / 2;
    return left === 'flat'
      ? poly(0, 0, w - p, 0, w, cy, w - p, h, 0, h)
      : poly(0, 0, w - p, 0, w, cy, w - p, h, 0, h, p, cy);
  };
}

function fragmentTab(w: number, h: number, node: DiagramNode): ShapeBox {
  const tw = Math.min(w * 0.3, 62);
  const th = Math.min(h * 0.2, 22);
  const right = node.style?.align === 'right';
  return { x: right ? w - tw : 0, y: 0, w: tw, h: th };
}

/** An elliptical arc, `rx` by `ry`, to `x,y`. */
function arc(rx: number, ry: number, sweep: 0 | 1, x: number, y: number) {
  return `A${pt(rx, ry)} 0 0 ${sweep} ${pt(x, y)}`;
}

/** Block arrows. `dir` is 1 for right, -1 for left, 0 for both ways. */
function arrow(dir: 1 | -1 | 0) {
  return (w: number, h: number): string => {
    const head = Math.min(w * 0.32, 36);
    const t = h * 0.46;
    const top = (h - t) / 2;
    const bot = (h + t) / 2;
    const cy = h / 2;
    if (dir === 0)
      return poly(
        0,
        cy,
        head,
        0,
        head,
        top,
        w - head,
        top,
        w - head,
        0,
        w,
        cy,
        w - head,
        h,
        w - head,
        bot,
        head,
        bot,
        head,
        h
      );
    if (dir === -1)
      return poly(
        0,
        cy,
        head,
        0,
        head,
        top,
        w,
        top,
        w,
        bot,
        head,
        bot,
        head,
        h
      );
    return poly(
      0,
      top,
      w - head,
      top,
      w - head,
      0,
      w,
      cy,
      w - head,
      h,
      w - head,
      bot,
      0,
      bot
    );
  };
}

const CLOUD: readonly number[] = [
  0.11, 0.95, 0, 0.84, 0, 0.7, 0, 0.58, 0.08, 0.48, 0.19, 0.46, 0.21, 0.27,
  0.37, 0.12, 0.56, 0.12, 0.72, 0.12, 0.86, 0.23, 0.9, 0.38, 0.96, 0.42, 1, 0.5,
  1, 0.6, 1, 0.79, 0.86, 0.95, 0.69, 0.95,
];

function cloud(w: number, h: number): string {
  let d = `M${pt(0.25 * w, 0.95 * h)}`;
  for (let i = 0; i < CLOUD.length; i += 6) {
    const c = CLOUD.slice(i, i + 6).map((u, j) => u * (j % 2 ? h : w));
    d += ` C${pt(c[0] ?? 0, c[1] ?? 0)} ${pt(c[2] ?? 0, c[3] ?? 0)} ${pt(c[4] ?? 0, c[5] ?? 0)}`;
  }
  return `${d} Z`;
}

function star(w: number, h: number): string {
  const xy: number[] = [];
  for (let i = 0; i < 10; i++) {
    const f = i % 2 ? 0.382 : 1;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    xy.push(
      w / 2 + Math.cos(a) * (w / 2) * f,
      h / 2 + Math.sin(a) * (h / 2) * f
    );
  }
  return poly(...xy);
}

function callout(w: number, h: number, n: DiagramNode, c = C): string {
  const bh = h * 0.78;
  const r = Math.min(radius(n, c.round), bh * 0.28, w * 0.2);
  return (
    `M${pt(r, 0)} L${pt(w - r, 0)} ${arc(r, r, 1, w, r)} ` +
    `L${pt(w, bh - r)} ${arc(r, r, 1, w - r, bh)} ` +
    `L${pt(w * 0.4, bh)} L${pt(w * 0.22, h)} ` +
    `L${pt(w * 0.28, bh)} L${pt(r, bh)} ` +
    `${arc(r, r, 1, 0, bh - r)} L${pt(0, r)} ${arc(r, r, 1, r, 0)} Z`
  );
}

type Label = NonNullable<ShapeDefinition['label']>;

function box(x: number, y: number, w: number, h: number): ShapeBox {
  return { x, y, w, h };
}

/*
 * Label boxes for shapes whose body is not the whole box. Each keeps the text
 * in the body, clear of the caps, folds, tabs, bars, slants, waves and points
 * drawn by the outline and parts, using the same measurements as the outline
 * code above. Shapes not listed here (and without a label of their own below)
 * lay their label out in the whole box.
 */
const LABELS: Partial<Record<BuiltinShape, Label>> = {
  hexagon: (w, h) => {
    const i = Math.min(22, w * 0.16);
    return box(i, 0, w - 2 * i, h);
  },
  // The slanted sides of these three reach in by `s` at one end or the other.
  parallelogram: (w, h) => {
    const s = Math.min(24, w * 0.18);
    return box(s, 0, w - 2 * s, h);
  },
  trapezoid: (w, h) => {
    const s = Math.min(26, w * 0.18);
    return box(s, 0, w - 2 * s, h);
  },
  manualOp: (w, h) => {
    const s = Math.min(26, w * 0.18);
    return box(s, 0, w - 2 * s, h);
  },
  // Below the top cap's front rim, above the bottom curve.
  cylinder: (w, h) => {
    const ry = Math.min(13, h * 0.16);
    return box(0, 2 * ry, w, h - 3 * ry);
  },
  // Right of the near end, left of the far end's ruled ellipse.
  queue: (w, h) => {
    const rx = Math.min(13, w * 0.16);
    return box(rx, 0, w - 3 * rx, h);
  },
  // Above the highest point of the wavy bottom edge, which rises to about
  // 1.21 times the wave depth above the bottom.
  document: (w, h) => box(0, 0, w, h - 1.25 * Math.min(12, h * 0.18)),
  // The front sheet, above its wave.
  multiDoc: (w, h) => {
    const d = Math.min(7, h * 0.1, w * 0.06);
    const fh = h - 2 * d;
    return box(0, 2 * d, w - 2 * d, fh - 1.25 * Math.min(12, fh * 0.18));
  },
  note: (w, h) => {
    const f = Math.min(18, w * 0.16, h / 2);
    return box(0, f, w, h - f);
  },
  package: (w, h) => {
    const th = Math.min(h * 0.24, 18);
    return box(0, th, w, h - th);
  },
  component: (w, h) => {
    const tw = Math.min(w * 0.18, 18);
    return box(tw, 0, w - tw, h);
  },
  predefined: (w, h) => {
    const b = Math.min(14, w * 0.12);
    return box(b, 0, w - 2 * b, h);
  },
  internalStorage: (w, h) => {
    const b = Math.min(14, w * 0.14);
    const t = Math.min(12, h * 0.22);
    return box(b, t, w - b, h - t);
  },
  manualInput: (w, h) => {
    const t = Math.min(16, h * 0.3);
    return box(0, t, w, h - t);
  },
  // Between the two ends: right of the left end's bulge, left of the right
  // end's hollow.
  storedData: (w, h) => {
    const c = Math.min(20, w * 0.16);
    return box(c, 0, w - 2 * c, h);
  },
  // Clear of half the rounded end; the corners of the other half are left
  // to the padding.
  delay: (w, h) => box(0, 0, w - Math.min(h / 2, w * 0.4) / 2, h),
  display: (w, h) => {
    const t = Math.min(24, w * 0.18);
    return box(t, 0, w - t - Math.min(h / 2, w * 0.22) / 2, h);
  },
  // Between the two waves, each of which swings about 1.58 times its depth.
  tape: (w, h) => {
    const v = Math.min(10, h * 0.14);
    return box(0, 1.6 * v, w, h - 3.2 * v);
  },
  offPage: (w, h) => box(0, 0, w, h - Math.min(26, h * 0.32)),
  // The cut corner runs from (s, 0) to (0, s); this box starts on it.
  card: (w, h) => {
    const s = Math.min(20, w * 0.16, h * 0.3) / 2;
    return box(s, s, w - s, h - s);
  },
  sendSignal: (w, h) => box(0, 0, w - Math.min(24, w * 0.22), h),
  receiveSignal: (w, h) => {
    const p = Math.min(24, w * 0.22);
    return box(p, 0, w - p, h);
  },
  step: (w, h) => {
    const s = Math.min(24, w * 0.2);
    return box(s, 0, w - 2 * s, h);
  },
  // The widest rectangles a triangle holds: half its width, half its height,
  // against the base.
  triangle: (w, h) => box(w / 4, h / 2, w / 2, h / 2),
  merge: (w, h) => box(w / 4, 0, w / 2, h / 2),
  // The horizontal arm.
  cross: (w, h) => {
    const t = Math.min(w, h) * 0.34;
    return box(0, (h - t) / 2, w, t);
  },
  // Inside the lobes, above the flat base.
  cloud: (w, h) => box(w * 0.2, h * 0.42, w * 0.64, h * 0.44),
  // The bubble, above the tail.
  callout: (w, h) => box(0, 0, w, h * 0.78),
  // The front face, below the top and left of the side.
  cube: (w, h) => {
    const d = Math.min(w, h) * 0.22;
    return box(0, d, w - d, h - d);
  },
  // The shaft, carried into the head as far as the head is still as tall as
  // the shaft (0.46 of the head's length back from the tip).
  arrowRight: (w, h) =>
    box(0, h * 0.27, w - 0.46 * Math.min(w * 0.32, 36), h * 0.46),
  arrowLeft: (w, h) => {
    const k = 0.46 * Math.min(w * 0.32, 36);
    return box(k, h * 0.27, w - k, h * 0.46);
  },
  arrowBi: (w, h) => {
    const k = 0.46 * Math.min(w * 0.32, 36);
    return box(k, h * 0.27, w - 2 * k, h * 0.46);
  },
};

/** The built-in definitions, in the order of BUILTIN_SHAPES. */
export const BUILTIN_DEFINITIONS: readonly ShapeDefinition[] = [
  // basic
  def('rect', 138, 56, rounded('rect')),
  def('round', 138, 56, rounded('round')),
  // A pill by definition: its ends are half its height, whatever the scale
  // or the node's radius says.
  def('stadium', 138, 56, (w, h) => rectPath(0, 0, w, h, h / 2)),
  def(
    'diamond',
    128,
    84,
    (w, h) => poly(w / 2, 0, w, h / 2, w / 2, h, 0, h / 2),
    {
      label: (w, h) => ({ x: w * 0.2, y: 0, w: w * 0.6, h }),
    }
  ),
  def('ellipse', 132, 74, ellipseOutline, { label: roundLabel }),
  def('circle', 72, 72, ellipseOutline, { label: roundLabel }),
  def('hexagon', 148, 62, (w, h) => {
    const i = Math.min(22, w * 0.16);
    return poly(i, 0, w - i, 0, w, h / 2, w - i, h, i, h, 0, h / 2);
  }),
  def('parallelogram', 144, 58, slant(24, 1, 0, 1, 0)),
  def(
    'cylinder',
    122,
    78,
    (w, h) => {
      const ry = Math.min(13, h * 0.16);
      return `M${pt(0, ry)} ${arc(w / 2, ry, 1, w, ry)} L${pt(w, h - ry)} ${arc(w / 2, ry, 1, 0, h - ry)} Z`;
    },
    {
      parts: (w, h) => {
        const ry = Math.min(13, h * 0.16);
        return [rule(`M${pt(0, ry)} ${arc(w / 2, ry, 0, w, ry)}`)];
      },
    }
  ),
  def('document', 134, 72, (w, h) => documentPath(0, 0, w, h)),
  def(
    'note',
    150,
    84,
    (w, h) => {
      const f = Math.min(18, w * 0.16);
      return poly(0, 0, w - f, 0, w, f, w, h, 0, h);
    },
    {
      parts: w => {
        const f = Math.min(18, w * 0.16);
        return [rule(`M${pt(w - f, 0)} L${pt(w - f, f)} L${pt(w, f)}`)];
      },
    }
  ),
  def('icon', 84, 92, plainRect, { outlinePaint: 'none', fitLabel: false }),

  // sequence, state and activity
  def('lifeline', 132, 46, rounded('lifeline'), {
    minSize: { w: 54, h: 32 },
  }),
  def('fragment', 268, 168, plainRect, {
    fitLabel: false,
    label: fragmentTab,
    parts: (w, h, n) => {
      const t = fragmentTab(w, h, n);
      const c = Math.min(8, t.h * 0.42, t.w * 0.42);
      const tab =
        t.x > 0
          ? poly(w, 0, t.x, 0, t.x, t.h - c, t.x + c, t.h, w, t.h)
          : poly(0, 0, t.w, 0, t.w, t.h - c, t.w - c, t.h, 0, t.h);
      return [body(tab)];
    },
  }),
  def(
    'bar',
    150,
    12,
    (w, h, n, c = C) =>
      rectPath(0, 0, w, h, Math.min(radius(n, c.soft), h / 2)),
    { outlinePaint: 'ink', fitLabel: false, minSize: { w: 54, h: 4 } }
  ),
  // A start: a disc filled in the outline colour.
  def('initial', 20, 20, circleOutline, {
    outlinePaint: 'ink',
    fitLabel: false,
  }),
  def('final', 40, 40, circleOutline, {
    outlinePaint: 'line',
    fitLabel: false,
    parts: (w, h) => {
      const r = (Math.min(w, h) / 2) * 0.52;
      return [
        { type: 'path', d: ellipsePath(w / 2, h / 2, r, r), paint: 'solid' },
      ];
    },
  }),
  def('sendSignal', 132, 56, pointed(24, 0.22, 'flat')),
  def('receiveSignal', 132, 56, (w, h) => {
    const p = Math.min(24, w * 0.22);
    return poly(0, 0, w, 0, w, h, 0, h, p, h / 2);
  }),
  def('hourglass', 88, 92, (w, h) => poly(0, 0, w, 0, 0, h, w, h)),

  // flowchart (ANSI and ISO 5807)
  def('predefined', 138, 56, rounded('soft'), {
    parts: (w, h) => {
      const b = Math.min(14, w * 0.12);
      return [rule(`M${num(b)},0 V${num(h)} M${num(w - b)},0 V${num(h)}`)];
    },
  }),
  def('manualInput', 144, 60, (w, h) => {
    const t = Math.min(16, h * 0.3);
    return poly(0, t, w, 0, w, h, 0, h);
  }),
  def('manualOp', 144, 60, slant(26, 0, 0, 1, 1)),
  def('delay', 128, 60, (w, h) => {
    const r = Math.min(h / 2, w * 0.4);
    return `M0,0 L${pt(w - r, 0)} ${arc(r, h / 2, 1, w - r, h)} L${pt(0, h)} Z`;
  }),
  def('display', 142, 64, (w, h) => {
    const t = Math.min(24, w * 0.18);
    const r = Math.min(h / 2, w * 0.22);
    return `M${pt(t, 0)} L${pt(w - r, 0)} ${arc(r, h / 2, 1, w - r, h)} L${pt(t, h)} L${pt(0, h / 2)} Z`;
  }),
  def('storedData', 138, 62, (w, h) => {
    const c = Math.min(20, w * 0.16);
    // Both ends bulge to the left: the left end out to the box's edge, the
    // right end in by the same depth, so the outline stays inside the box.
    return `M${pt(c, 0)} L${pt(w, 0)} ${arc(c, h / 2, 0, w, h)} L${pt(c, h)} ${arc(c, h / 2, 1, c, 0)} Z`;
  }),
  def('internalStorage', 138, 62, rounded('soft'), {
    parts: (w, h) => {
      const b = Math.min(14, w * 0.14);
      const t = Math.min(12, h * 0.22);
      return [rule(`M${num(b)},0 V${num(h)} M0,${num(t)} H${num(w)}`)];
    },
  }),
  def('offPage', 112, 78, (w, h) => {
    const p = Math.min(26, h * 0.32);
    return poly(0, 0, w, 0, w, h - p, w / 2, h, 0, h - p);
  }),
  def('merge', 120, 78, (w, h) => poly(0, 0, w, 0, w / 2, h)),
  def('or', 58, 58, ellipseOutline, {
    fitLabel: false,
    label: roundLabel,
    parts: (w, h) => [
      rule(`M0,${num(h / 2)} H${num(w)} M${num(w / 2)},0 V${num(h)}`),
    ],
  }),
  def('summing', 58, 58, ellipseOutline, {
    fitLabel: false,
    label: roundLabel,
    parts: (w, h) => {
      const cx = w / 2;
      const cy = h / 2;
      const dx = (w / 2) * Math.SQRT1_2;
      const dy = (h / 2) * Math.SQRT1_2;
      return [
        rule(
          `M${pt(cx - dx, cy - dy)} L${pt(cx + dx, cy + dy)} ` +
            `M${pt(cx + dx, cy - dy)} L${pt(cx - dx, cy + dy)}`
        ),
      ];
    },
  }),
  def('card', 138, 62, (w, h) => {
    const s = Math.min(20, w * 0.16, h * 0.3);
    return poly(s, 0, w, 0, w, h, 0, h, 0, s);
  }),
  def('tape', 138, 70, (w, h) => {
    const v = Math.min(10, h * 0.14);
    return (
      `M${pt(0, v)} C${pt(w * 0.25, -v)} ${pt(w * 0.75, 3 * v)} ${pt(w, v)} ` +
      `L${pt(w, h - v)} C${pt(w * 0.75, h + v)} ${pt(w * 0.25, h - 3 * v)} ${pt(0, h - v)} Z`
    );
  }),
  def('multiDoc', 142, 82, (w, h) => multiDocLayers(w, h).join(' '), {
    outlinePaint: 'none',
    parts: (w, h) => multiDocLayers(w, h).map(body),
  }),

  // UML
  def(
    'package',
    164,
    100,
    (w, h) => {
      const tw = Math.min(w * 0.42, 78);
      const th = Math.min(h * 0.24, 18);
      return poly(0, 0, tw, 0, tw, th, w, th, w, h, 0, h);
    },
    {
      parts: (w, h) => {
        const th = Math.min(h * 0.24, 18);
        return [rule(`M0,${num(th)} H${num(Math.min(w * 0.42, 78))}`)];
      },
    }
  ),
  def(
    'component',
    152,
    66,
    (w, h, n, c = C) => {
      const tw = Math.min(w * 0.18, 18);
      return rectPath(tw / 2, 0, w - tw / 2, h, radius(n, c.soft));
    },
    {
      // The node's radius is the body's: the tabs are a few units tall,
      // and a radius chosen for the body would turn them into pills, so
      // they keep the scale's finest step.
      parts: (w, h, _n, c = C) => {
        const tw = Math.min(w * 0.18, 18);
        const th = Math.min(h * 0.16, 11);
        return [0.24, 0.64].map(f =>
          body(rectPath(0, h * f - th / 2, tw, th, c.fine))
        );
      },
    }
  ),
  def('lollipop', 58, 76, (w, h) => topCircle(w, Math.min(w / 2, h * 0.34)), {
    parts: (w, h) => {
      const r = Math.min(w / 2, h * 0.34);
      return [rule(`M${pt(w / 2, 2 * r)} V${num(h)}`)];
    },
  }),
  def(
    'socket',
    58,
    76,
    (w, h) => {
      const r = Math.min(w / 2, h * 0.34);
      return `M${pt(w / 2 - r, r)} ${arc(r, r, 0, w / 2 + r, r)} Z`;
    },
    {
      // The cup is drawn open, so only its curve is stroked; the fill still
      // closes across the rim, which keeps the inside grabbable.
      outlinePaint: 'none',
      parts: (w, h) => {
        const r = Math.min(w / 2, h * 0.34);
        return [
          body(`M${pt(w / 2 - r, r)} ${arc(r, r, 0, w / 2 + r, r)}`),
          rule(`M${pt(w / 2, 2 * r)} V${num(h)}`),
        ];
      },
    }
  ),
  def(
    'boundary',
    86,
    66,
    (w, h) => {
      const r = Math.min(h / 2, w * 0.32);
      return ellipsePath(w - r, h / 2, r, r);
    },
    {
      parts: (w, h) => {
        const r = Math.min(h / 2, w * 0.32);
        const cy = h / 2;
        return [
          rule(
            `M0,${num(cy - r)} V${num(cy + r)} M0,${num(cy)} H${num(w - 2 * r)}`
          ),
        ];
      },
    }
  ),
  def('control', 76, 80, circleOutline, {
    label: roundLabel,
    parts: (w, h) => {
      const r = Math.min(w, h) / 2;
      const at = (deg: number, k = 1): string => {
        const a = (deg * Math.PI) / 180;
        return pt(w / 2 + k * r * Math.cos(a), h / 2 + k * r * Math.sin(a));
      };
      return [rule(`M${at(-120)} L${at(-90)} M${at(-108, 0.66)} L${at(-90)}`)];
    },
  }),
  def('entityCircle', 76, 80, (w, h) => topCircle(w, Math.min(w, h) / 2), {
    label: roundLabel,
    parts: (w, h) => {
      const r = Math.min(w, h) / 2;
      const half = Math.min(w / 2, r * 1.25);
      return [rule(`M${pt(w / 2 - half, 2 * r)} H${num(w / 2 + half)}`)];
    },
  }),

  // general
  def('triangle', 120, 92, (w, h) => poly(w / 2, 0, w, h, 0, h)),
  def('trapezoid', 144, 60, slant(26, 1, 1, 0, 0)),
  def('cross', 84, 84, (w, h) => {
    const t = Math.min(w, h) * 0.34;
    const l = (w - t) / 2;
    const r = (w + t) / 2;
    const u = (h - t) / 2;
    const d = (h + t) / 2;
    return poly(
      l,
      0,
      r,
      0,
      r,
      u,
      w,
      u,
      w,
      d,
      r,
      d,
      r,
      h,
      l,
      h,
      l,
      d,
      0,
      d,
      0,
      u,
      l,
      u
    );
  }),
  def('star', 92, 88, star),
  def('cloud', 152, 94, cloud),
  def('callout', 150, 86, callout),
  def('step', 144, 60, pointed(24, 0.2, 'notch')),
  def(
    'cube',
    122,
    98,
    (w, h) => {
      const d = Math.min(w, h) * 0.22;
      return poly(0, d, d, 0, w, 0, w, h - d, w - d, h, 0, h);
    },
    {
      parts: (w, h) => {
        const d = Math.min(w, h) * 0.22;
        return [
          rule(
            `M0,${num(d)} H${num(w - d)} V${num(h)} M${pt(w - d, d)} L${pt(w, 0)}`
          ),
        ];
      },
    }
  ),
  def(
    'queue',
    142,
    66,
    (w, h) => {
      const rx = Math.min(13, w * 0.16);
      return `M${pt(rx, 0)} ${arc(rx, h / 2, 0, rx, h)} L${pt(w - rx, h)} ${arc(rx, h / 2, 0, w - rx, 0)} Z`;
    },
    {
      parts: (w, h) => {
        const rx = Math.min(13, w * 0.16);
        return [rule(`M${pt(w - rx, 0)} ${arc(rx, h / 2, 0, w - rx, h)}`)];
      },
    }
  ),
  def('arrowRight', 132, 56, arrow(1)),
  def('arrowLeft', 132, 56, arrow(-1)),
  def('arrowBi', 152, 56, arrow(0)),

  // Added after the first release, so last in the list; a palette lists
  // it with the basic shapes. Words on the canvas with no box: sized by
  // its words (measuring does that), and at this size while it has none,
  // so it can still be found.
  def('text', 48, 27, plainRect, {
    outlinePaint: 'none',
    minSize: { w: 16, h: 16 },
    category: 'basic',
  }),
];
