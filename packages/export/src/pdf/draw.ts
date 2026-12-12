/*
 * The flat SVG drawn as PDF page content. It reads the vocabulary the
 * flattener writes and `checkFlatSvg` holds it to (groups with a
 * transform and an opacity, links, paths, lines, rectangles and text in
 * plain colours) and nothing more: it is a reader of our own output, not
 * a general SVG renderer. Anything else is left out.
 *
 * Paint follows SVG: fill, stroke and their properties inherit, a colour's
 * alpha and `fill-opacity` or `stroke-opacity` multiply into the
 * graphics state's alpha, and an element's `opacity` that covers more
 * than one paint is drawn as a transparency group, so overlaps inside it
 * do not show through, as in a browser. A fill that names a straight
 * gradient (`linearGradient` in user space) is an axial shading painted
 * through the path as a clip, the colours blended as SVG blends them.
 */
import { isUsableLink } from '@drawsmith/core';
import { parseColor, type Rgba } from '../flatten/color';
import { parseDeclarations } from '../flatten/css';
import { attr, type XmlElement } from '../flatten/xml';
import { num, nums } from './format';
import {
  apply,
  IDENTITY,
  invert,
  isIdentity,
  type Matrix,
  multiply,
  parseTransform,
} from './matrix';
import { parsePath, type Segment } from './path';

/** What text inherits, as the text layout reads it. */
export interface TextStyle {
  family: string;
  size: number;
  weight: string;
  style: string;
  anchor: string;
  features: string;
}

/** A line of text laid out: how to draw it, and the corners of the box
 *  it covers in its own coordinates, for a link round it. */
export interface PlacedText {
  /** Draws the line; `color` gives the operators that paint text in a
   *  run's own colour, or in the line's with none. */
  draw(
    out: Content,
    resources: Resources,
    color: (css?: string) => string
  ): void;
  /** The runs of the line that open a link, each with the corners of the
   *  box its glyphs cover, in the line's coordinates. */
  links?: readonly {
    href: string;
    corners: readonly (readonly [number, number])[];
  }[];
  /** The line's advance, in SVG units. */
  width: number;
  corners: readonly (readonly [number, number])[];
}

/** Lines laid out before drawing, by their element. */
export type TextLayouts = ReadonlyMap<XmlElement, PlacedText>;

/** A link to write as an annotation: the rectangle it covers on the page
 *  and, for a turned box, its four corners. */
export interface PageLink {
  href: string;
  rect: [number, number, number, number];
  quad?: readonly number[];
}

/** One stream of drawing operators, with the matrix it is drawn under. */
export class Content {
  readonly ops: string[] = [];
  ctm: Matrix;
  constructor(ctm: Matrix) {
    this.ctm = ctm;
  }
  op(line: string): void {
    this.ops.push(line);
  }
  text(): string {
    return this.ops.join('\n');
  }
}

/** A transparency group drawn as a form: its content and the box it
 *  draws in, in the coordinates it is drawn in. */
export interface Form {
  name: string;
  content: Content;
  bbox: [number, number, number, number];
}

/** An axial shading: from `c0` at (x0, y0) to `c1` at (x1, y1), each
 *  colour held past its end. */
export interface Shading {
  name: string;
  coords: [number, number, number, number];
  c0: Rgba;
  c1: Rgba;
}

/** The resources the page and its forms share: graphics states, shadings,
 *  forms and fonts, each named once. */
export class Resources {
  readonly states: Map<string, { name: string; ca: number; CA: number }> =
    new Map();
  readonly shadings: Map<string, Shading> = new Map();
  readonly forms: Form[] = [];
  readonly fonts: Map<string, { name: string; key: string }> = new Map();

  /** The name of a graphics state with fill alpha `ca` and stroke alpha
   *  `CA`. */
  state(ca: number, CA: number): string {
    const key = `${num(ca)} ${num(CA)}`;
    let s = this.states.get(key);
    if (!s) {
      s = { name: `GS${this.states.size}`, ca, CA };
      this.states.set(key, s);
    }
    return s.name;
  }

  /** The name of the shading for one gradient, by its line and colours. */
  shading(coords: Shading['coords'], c0: Rgba, c1: Rgba): string {
    const key = `${nums(coords)} ${colorOps(c0, false)} ${colorOps(c1, false)}`;
    let s = this.shadings.get(key);
    if (!s) {
      s = { name: `Sh${this.shadings.size}`, coords, c0, c1 };
      this.shadings.set(key, s);
    }
    return s.name;
  }

  /** A new form for a group, drawn under `ctm`. */
  form(ctm: Matrix, page: readonly [number, number]): Form {
    const content = new Content(ctm);
    const form: Form = {
      name: `Fm${this.forms.length}`,
      content,
      bbox: pageBoxIn(ctm, page),
    };
    this.forms.push(form);
    return form;
  }

  /** The name a font is drawn under, by the key its writer gives it. */
  font(key: string): string {
    let f = this.fonts.get(key);
    if (!f) {
      f = { name: `F${this.fonts.size}`, key };
      this.fonts.set(key, f);
    }
    return f.name;
  }
}

/** The page's box in the coordinates `ctm` maps to the page. */
function pageBoxIn(
  ctm: Matrix,
  page: readonly [number, number]
): [number, number, number, number] {
  const inv = invert(ctm) ?? IDENTITY;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [x, y] of [
    [0, 0],
    [page[0], 0],
    [0, page[1]],
    [page[0], page[1]],
  ] as const) {
    const [a, b] = apply(inv, x, y);
    xs.push(a);
    ys.push(b);
  }
  return [
    Math.floor(Math.min(...xs)) - 1,
    Math.floor(Math.min(...ys)) - 1,
    Math.ceil(Math.max(...xs)) + 1,
    Math.ceil(Math.max(...ys)) + 1,
  ];
}

interface Paint {
  fill: Rgba | null;
  /** The id of the gradient the fill names, `fill` holding the colour
   *  painted where there is none. */
  gradient?: string;
  fillOpacity: number;
  stroke: Rgba | null;
  strokeOpacity: number;
  strokeWidth: number;
  dash: readonly number[] | null;
  /** How far into the dash pattern a stroke starts. */
  dashOffset: number;
  cap: number;
  join: number;
  evenOdd: boolean;
  text: TextStyle;
}

const START: Paint = {
  fill: { r: 0, g: 0, b: 0, a: 1 },
  fillOpacity: 1,
  stroke: null,
  strokeOpacity: 1,
  strokeWidth: 1,
  dash: null,
  dashOffset: 0,
  cap: 0,
  join: 0,
  evenOdd: false,
  text: {
    family: 'sans-serif',
    size: 16,
    weight: '400',
    style: 'normal',
    anchor: 'start',
    features: '',
  },
};

const CAPS: Record<string, number> = { butt: 0, round: 1, square: 2 };
const JOINS: Record<string, number> = { miter: 0, round: 1, bevel: 2 };

function unit(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const n = Number.parseFloat(value);
  if (!Number.isFinite(n)) return undefined;
  return value.trim().endsWith('%') ? n / 100 : n;
}

function colorOf(value: string | undefined): Rgba | null | undefined {
  if (value === undefined) return undefined;
  const v = value.trim();
  if (v === 'none') return null;
  return parseColor(v) ?? undefined;
}

/** The element's presentation properties: attributes, with its `style`
 *  attribute over them. */
function propsOf(el: XmlElement): Map<string, string> {
  const props = new Map<string, string>();
  for (const a of el.attrs) props.set(a.name, a.value);
  const style = props.get('style');
  if (style) for (const [p, v] of parseDeclarations(style)) props.set(p, v);
  return props;
}

function inherit(paint: Paint, props: ReadonlyMap<string, string>): Paint {
  const out: Paint = { ...paint, text: { ...paint.text } };
  const given = props.get('fill');
  const ref = given === undefined ? null : GRADIENT_REF.exec(given);
  const fill = colorOf(ref ? given?.slice(ref[0].length) || 'none' : given);
  if (fill !== undefined) out.fill = fill;
  if (given !== undefined) {
    if (ref) out.gradient = ref[1];
    else delete out.gradient;
  }
  const stroke = colorOf(props.get('stroke'));
  if (stroke !== undefined) out.stroke = stroke;
  const fo = unit(props.get('fill-opacity'));
  if (fo !== undefined) out.fillOpacity = clamp01(fo);
  const so = unit(props.get('stroke-opacity'));
  if (so !== undefined) out.strokeOpacity = clamp01(so);
  const sw = unit(props.get('stroke-width'));
  if (sw !== undefined && sw >= 0) out.strokeWidth = sw;
  const dash = props.get('stroke-dasharray');
  if (dash !== undefined) {
    const list = dash
      .trim()
      .split(/[\s,]+/)
      .map(Number)
      .filter(Number.isFinite);
    out.dash =
      dash.trim() === 'none' ||
      list.length === 0 ||
      list.some(n => n < 0) ||
      list.every(n => n === 0)
        ? null
        : list.length % 2
          ? [...list, ...list]
          : list;
  }
  const offset = unit(props.get('stroke-dashoffset'));
  if (offset !== undefined) out.dashOffset = offset;
  const cap = props.get('stroke-linecap');
  if (cap !== undefined && cap in CAPS) out.cap = CAPS[cap] as number;
  const join = props.get('stroke-linejoin');
  if (join !== undefined && join in JOINS) out.join = JOINS[join] as number;
  const rule = props.get('fill-rule');
  if (rule !== undefined) out.evenOdd = rule.trim() === 'evenodd';
  const t = out.text;
  const family = props.get('font-family');
  if (family !== undefined) t.family = family;
  const size = unit(props.get('font-size'));
  if (size !== undefined && size >= 0) t.size = size;
  const weight = props.get('font-weight');
  if (weight !== undefined) t.weight = weight.trim();
  const style = props.get('font-style');
  if (style !== undefined) t.style = style.trim();
  const anchor = props.get('text-anchor');
  if (anchor !== undefined) t.anchor = anchor.trim();
  const features = props.get('font-feature-settings');
  if (features !== undefined) t.features = features;
  return out;
}

/** A paint that names a gradient, with its id. */
const GRADIENT_REF = /^\s*url\(#([^)]*)\)\s*/;

/** A straight gradient as the drawing reads it: its line in the user
 *  space of what paints with it, and its stops in order. */
interface LinearGradient {
  line: [number, number, number, number];
  stops: { offset: number; color: Rgba }[];
}

/** The straight gradients in user space under `root`, by id. */
function gradientsIn(root: XmlElement): Map<string, LinearGradient> {
  const out = new Map<string, LinearGradient>();
  const walk = (el: XmlElement): void => {
    const id = attr(el, 'id');
    if (
      el.name === 'linearGradient' &&
      id &&
      attr(el, 'gradientUnits') === 'userSpaceOnUse'
    ) {
      const line = ['x1', 'y1', 'x2', 'y2'].map(
        a => unit(attr(el, a)) ?? 0
      ) as LinearGradient['line'];
      const stops: LinearGradient['stops'] = [];
      for (const c of el.children) {
        if (c.kind !== 'element' || c.name !== 'stop') continue;
        const props = propsOf(c);
        const color = colorOf(props.get('stop-color'));
        const offset = clamp01(unit(attr(c, 'offset')) ?? 0);
        const alpha = clamp01(unit(props.get('stop-opacity')) ?? 1);
        if (color)
          stops.push({
            offset: Math.max(offset, stops.at(-1)?.offset ?? 0),
            color: { ...color, a: color.a * alpha },
          });
      }
      if (stops.length > 0) out.set(id, { line, stops });
    }
    for (const c of el.children) if (c.kind === 'element') walk(c);
  };
  walk(root);
  return out;
}

/** Fills the path just written with `gradient`, through it as a clip, at
 *  the fill's alpha `ca` times its first stop's. The shading spans the
 *  first stop to the last, each colour held past its end, which is what
 *  two stops draw; stops between them are not drawn. */
function shade(
  gradient: LinearGradient,
  ca: number,
  evenOdd: boolean,
  out: Content,
  walk: Walk
): void {
  const first = gradient.stops[0] as LinearGradient['stops'][number];
  const last = gradient.stops.at(-1) ?? first;
  const [x1, y1, x2, y2] = gradient.line;
  const at = (t: number): [number, number] => [
    x1 + (x2 - x1) * t,
    y1 + (y2 - y1) * t,
  ];
  const coords = [...at(first.offset), ...at(last.offset)] as Shading['coords'];
  out.op(evenOdd ? 'W* n' : 'W n');
  const alpha = ca * first.color.a;
  if (alpha !== 1) out.op(`/${walk.resources.state(alpha, 1)} gs`);
  out.op(`/${walk.resources.shading(coords, first.color, last.color)} sh`);
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

/** Where a link's box is gathered: points drawn under its frame are
 *  brought back into the frame's coordinates. */
interface LinkBox {
  href: string;
  frame: Matrix;
  inverse: Matrix;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Inherited paint, the text a link's box gathers, and the page. */
interface Walk {
  resources: Resources;
  layouts: TextLayouts;
  links: PageLink[];
  boxes: LinkBox[];
  /** How many groups the walk is inside that take no pointer (a
   *  shadow's copies): what they draw is no part of a link's box, as a
   *  browser does not open a link from them. */
  inert: number;
  page: readonly [number, number];
  /** The drawing's gradients, by id. */
  gradients: ReadonlyMap<string, LinearGradient>;
}

function addPoint(walk: Walk, ctm: Matrix, x: number, y: number): void {
  if (walk.boxes.length === 0 || walk.inert > 0) return;
  const [px, py] = apply(ctm, x, y);
  for (const box of walk.boxes) {
    const [lx, ly] = apply(box.inverse, px, py);
    if (lx < box.minX) box.minX = lx;
    if (ly < box.minY) box.minY = ly;
    if (lx > box.maxX) box.maxX = lx;
    if (ly > box.maxY) box.maxY = ly;
  }
}

function colorOps(c: Rgba, stroke: boolean): string {
  const k = (v: number) => num(Math.min(1, Math.max(0, v)));
  return `${k(c.r)} ${k(c.g)} ${k(c.b)} ${stroke ? 'RG' : 'rg'}`;
}

function pathOps(segments: readonly Segment[], out: Content): void {
  for (const s of segments)
    if (s.op === 'M') out.op(`${num(s.x)} ${num(s.y)} m`);
    else if (s.op === 'L') out.op(`${num(s.x)} ${num(s.y)} l`);
    else if (s.op === 'C')
      out.op(`${nums([s.x1, s.y1, s.x2, s.y2, s.x, s.y])} c`);
    else out.op('h');
}

/** Sets what the paint of one element needs: colours, alpha, and the
 *  stroke's width, dashes, caps and joins. `opacity` is the element's
 *  own, folded into both alphas. */
function setPaint(
  paint: Paint,
  fill: boolean,
  stroke: boolean,
  opacity: number,
  out: Content,
  walk: Walk
): void {
  const ca =
    fill && paint.fill ? paint.fill.a * paint.fillOpacity * opacity : 1;
  const CA =
    stroke && paint.stroke ? paint.stroke.a * paint.strokeOpacity * opacity : 1;
  if (ca !== 1 || CA !== 1) out.op(`/${walk.resources.state(ca, CA)} gs`);
  if (fill && paint.fill) out.op(colorOps(paint.fill, false));
  if (stroke && paint.stroke) {
    out.op(colorOps(paint.stroke, true));
    out.op(`${num(paint.strokeWidth)} w`);
    if (paint.cap !== 0) out.op(`${paint.cap} J`);
    if (paint.join !== 0) out.op(`${paint.join} j`);
    if (paint.dash) out.op(`[${nums(paint.dash)}] ${dashPhase(paint)} d`);
  }
}

/** Draws one shape element: what it fills and strokes, with its own
 *  opacity folded in. */
function drawShape(
  el: XmlElement,
  paint: Paint,
  opacity: number,
  out: Content,
  walk: Walk
): void {
  let segments: Segment[];
  let closedShape = true;
  if (el.name === 'path') {
    try {
      segments = parsePath(attr(el, 'd') ?? '');
    } catch {
      return;
    }
  } else if (el.name === 'line') {
    const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map(
      a => unit(attr(el, a)) ?? 0
    ) as [number, number, number, number];
    segments = [
      { op: 'M', x: x1, y: y1 },
      { op: 'L', x: x2, y: y2 },
    ];
    closedShape = false;
  } else {
    const [x, y, w, h] = ['x', 'y', 'width', 'height'].map(
      a => unit(attr(el, a)) ?? 0
    ) as [number, number, number, number];
    if (!(w > 0 && h > 0)) return;
    segments = [
      { op: 'M', x, y },
      { op: 'L', x: x + w, y },
      { op: 'L', x: x + w, y: y + h },
      { op: 'L', x, y: y + h },
      { op: 'Z' },
    ];
  }
  if (segments.length === 0) return;
  let fill =
    closedShape &&
    paint.fill !== null &&
    paint.fill.a * paint.fillOpacity * opacity > 0;
  const stroke =
    paint.stroke !== null &&
    paint.strokeWidth > 0 &&
    paint.stroke.a * paint.strokeOpacity * opacity > 0;
  if (!fill && !stroke) return;
  const gradient =
    fill && paint.gradient !== undefined
      ? walk.gradients.get(paint.gradient)
      : undefined;
  for (const s of segments)
    if (s.op === 'C') {
      addPoint(walk, out.ctm, s.x1, s.y1);
      addPoint(walk, out.ctm, s.x2, s.y2);
      addPoint(walk, out.ctm, s.x, s.y);
    } else if (s.op !== 'Z') addPoint(walk, out.ctm, s.x, s.y);
  if (gradient) {
    out.op('q');
    pathOps(segments, out);
    shade(gradient, paint.fillOpacity * opacity, paint.evenOdd, out, walk);
    out.op('Q');
    if (!stroke) return;
    fill = false;
  }
  const needsState =
    (fill && paint.fill && paint.fill.a * paint.fillOpacity * opacity !== 1) ||
    (stroke &&
      paint.stroke &&
      paint.stroke.a * paint.strokeOpacity * opacity !== 1) ||
    (stroke && (paint.cap !== 0 || paint.join !== 0 || paint.dash !== null));
  if (needsState) out.op('q');
  setPaint(paint, fill, stroke, opacity, out, walk);
  pathOps(segments, out);
  out.op(
    fill && stroke
      ? paint.evenOdd
        ? 'B*'
        : 'B'
      : fill
        ? paint.evenOdd
          ? 'f*'
          : 'f'
        : 'S'
  );
  if (needsState) out.op('Q');
}

/** Whether an element with its own opacity can fold it into its paint:
 *  it paints once, so no part of it is drawn over another part. */
function paintsOnce(el: XmlElement, paint: Paint): boolean {
  if (el.name === 'text') return paint.stroke === null;
  if (el.name === 'line') return true;
  if (el.name === 'path' || el.name === 'rect')
    return paint.fill === null || paint.stroke === null;
  return false;
}

const SHAPES: ReadonlySet<string> = new Set(['path', 'line', 'rect']);
const CONTAINERS: ReadonlySet<string> = new Set(['g', 'a', 'svg']);

function visit(el: XmlElement, parent: Paint, out: Content, walk: Walk): void {
  if (!SHAPES.has(el.name) && !CONTAINERS.has(el.name) && el.name !== 'text')
    return;
  const props = propsOf(el);
  if (props.get('display') === 'none' || props.get('visibility') === 'hidden')
    return;
  const paint = inherit(parent, props);
  const opacity = clamp01(unit(props.get('opacity')) ?? 1);
  if (opacity === 0) return;
  const transform = props.get('transform');
  const m = transform === undefined ? IDENTITY : parseTransform(transform);
  if (m === undefined) return;
  const inert = props.get('pointer-events') === 'none';
  if (inert) walk.inert++;
  const turned = !isIdentity(m);
  let target = out;
  if (turned) {
    out.op('q');
    out.op(`${nums(m)} cm`);
  }
  const ctm = turned ? multiply(out.ctm, m) : out.ctm;
  const before = out.ctm;
  out.ctm = ctm;
  const grouped = opacity < 1 && !paintsOnce(el, paint);
  let form: Form | undefined;
  if (grouped) {
    form = walk.resources.form(ctm, walk.page);
    target = form.content;
  }
  const own = grouped ? 1 : opacity;
  if (el.name === 'text') {
    const placed = walk.layouts.get(el);
    if (placed) {
      for (const [x, y] of placed.corners) addPoint(walk, ctm, x, y);
      const fill = paint.fill;
      const ca = fill ? fill.a * paint.fillOpacity * own : 0;
      if (fill && ca > 0) {
        target.op('q');
        if (ca !== 1) target.op(`/${walk.resources.state(ca, 1)} gs`);
        target.op(colorOps(fill, false));
        placed.draw(target, walk.resources, css =>
          colorOps(css === undefined ? fill : (colorOf(css) ?? fill), false)
        );
        target.op('Q');
      }
      // a run's own link, over the glyphs it covers
      for (const link of placed.links ?? []) {
        if (!isUsableLink(link.href)) continue;
        const box: LinkBox = {
          href: link.href,
          frame: ctm,
          inverse: invert(ctm) ?? IDENTITY,
          minX: Math.min(...link.corners.map(c => c[0])),
          minY: Math.min(...link.corners.map(c => c[1])),
          maxX: Math.max(...link.corners.map(c => c[0])),
          maxY: Math.max(...link.corners.map(c => c[1])),
        };
        walk.links.push(linkOf(box));
      }
    }
  } else if (SHAPES.has(el.name)) drawShape(el, paint, own, target, walk);
  else {
    let box: LinkBox | undefined;
    const href =
      el.name === 'a'
        ? (attr(el, 'href') ?? attr(el, 'xlink:href'))
        : undefined;
    if (href !== undefined && isUsableLink(href)) {
      // a turned item's link covers its turned box
      const only = el.children.filter(c => c.kind === 'element');
      const inner = only.length === 1 ? (only[0] as XmlElement) : undefined;
      const turn =
        inner && inner.name === 'g'
          ? parseTransform(attr(inner, 'transform') ?? '')
          : undefined;
      const frame = turn ? multiply(ctm, turn) : ctm;
      box = {
        href,
        frame,
        inverse: invert(frame) ?? IDENTITY,
        minX: Number.POSITIVE_INFINITY,
        minY: Number.POSITIVE_INFINITY,
        maxX: Number.NEGATIVE_INFINITY,
        maxY: Number.NEGATIVE_INFINITY,
      };
      walk.boxes.push(box);
    }
    const saved = target.ctm;
    target.ctm = ctm;
    for (const c of el.children)
      if (c.kind === 'element') visit(c, paint, target, walk);
    target.ctm = saved;
    if (box) {
      walk.boxes.pop();
      if (box.minX <= box.maxX && box.minY <= box.maxY)
        walk.links.push(linkOf(box));
    }
  }
  out.ctm = before;
  if (form) {
    out.op('q');
    out.op(`/${walk.resources.state(opacity, opacity)} gs`);
    out.op(`/${form.name} Do`);
    out.op('Q');
  }
  if (turned) out.op('Q');
  if (inert) walk.inert--;
}

function linkOf(box: LinkBox): PageLink {
  const corners = [
    [box.minX, box.minY],
    [box.maxX, box.minY],
    [box.minX, box.maxY],
    [box.maxX, box.maxY],
  ].map(([x, y]) => apply(box.frame, x as number, y as number));
  const xs = corners.map(c => c[0]);
  const ys = corners.map(c => c[1]);
  const rect: [number, number, number, number] = [
    Math.min(...xs),
    Math.min(...ys),
    Math.max(...xs),
    Math.max(...ys),
  ];
  const f = box.frame;
  const axisAligned =
    (Math.abs(f[1]) < 1e-9 && Math.abs(f[2]) < 1e-9) ||
    (Math.abs(f[0]) < 1e-9 && Math.abs(f[3]) < 1e-9);
  return axisAligned
    ? { href: box.href, rect }
    : { href: box.href, rect, quad: corners.flat() };
}

/** What drawing the page gives: its content, the forms and fonts it
 *  names, and its links. */
export interface DrawnPage {
  content: Content;
  resources: Resources;
  links: PageLink[];
}

/**
 * Draws the flat SVG's root element onto a page `page` points wide and
 * high, under `base`, the matrix from the SVG's units to the page's.
 */
export function drawSvg(
  root: XmlElement,
  base: Matrix,
  page: readonly [number, number],
  layouts: TextLayouts
): DrawnPage {
  const resources = new Resources();
  const content = new Content(base);
  const walk: Walk = {
    resources,
    layouts,
    links: [],
    boxes: [],
    inert: 0,
    page,
    gradients: gradientsIn(root),
  };
  content.op(`${nums(base)} cm`);
  // SVG's miter limit; PDF's own is 10
  content.op('4 M');
  const props = propsOf(root);
  const paint = inherit(START, props);
  for (const c of root.children)
    if (c.kind === 'element') visit(c, paint, content, walk);
  return { content, resources, links: walk.links };
}

/** The inherited text style of an element, from the root down, for the
 *  text layout, which runs before drawing. */
export function textStyles(root: XmlElement): Map<XmlElement, TextStyle> {
  const out = new Map<XmlElement, TextStyle>();
  const walk = (el: XmlElement, parent: Paint): void => {
    const paint = inherit(parent, propsOf(el));
    if (el.name === 'text') out.set(el, paint.text);
    else
      for (const c of el.children)
        if (c.kind === 'element' && c.name !== 'title' && c.name !== 'desc')
          walk(c, paint);
  };
  walk(root, START);
  return out;
}

/* The phase of a stroke's dashes: its offset into the pattern, taken into
   one length of the pattern, since a PDF reader may refuse one below 0. */
function dashPhase(paint: Paint): string {
  const dash = paint.dash ?? [];
  const period = dash.reduce((a, b) => a + b, 0);
  if (!(period > 0) || paint.dashOffset === 0) return '0';
  return num(((paint.dashOffset % period) + period) % period);
}
