import type { EdgePath, Geometry, Rect } from '../../geometry/types';
import type {
  ArrowHead,
  Color,
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  GroupStyle,
  Id,
  Point,
  Routing,
} from '../../model/types';
import type { ShapeRegistry } from '../../shapes/registry';
import { isHexColor } from '../../theme/color';
import {
  DEFAULT_THEME,
  type FixedInk,
  inkOnFill,
  type Theme,
} from '../../theme/theme';
import { round2 } from '../format';
import {
  contentBox,
  fitsOutline,
  labelBox,
  resolvePadding,
} from '../measure/fit';
import type {
  EdgeText,
  GroupText,
  Measured,
  NodeText,
} from '../measure/measure';
import type { TextBlock } from '../measure/text-block';
import { shapeElements } from '../shapes/elements';
import { visibility } from '../visibility';
import { headInset, headPaths, headScale } from './arrows';
import { BACKGROUND, type Colors, colors, EDGE, INK, MUTED } from './colors';
import {
  along,
  cleanPoints,
  edgePathData,
  endDirections,
  insetEnds,
  midpoint,
} from './edge-path';
import { rectPath } from './rect';
import type { Scene, SceneElement, SceneItem, SceneText } from './types';

/** What the scene reads besides the document, its sizes and its geometry. */
export interface SceneOptions {
  /** The shapes the document is drawn with: the same registry it was
   *  measured with. */
  shapes: ShapeRegistry;
  /** Absent: the default theme. Use the theme it was measured with. */
  theme?: Theme;
}

const KIND_TITLES: Record<string, string> = {
  flowchart: 'Flowchart',
  sequence: 'Sequence diagram',
  class: 'Class diagram',
  er: 'Entity relationship diagram',
  state: 'State diagram',
  mindmap: 'Mind map',
  org: 'Organisation chart',
  network: 'Network diagram',
  free: 'Diagram',
};

/** Shapes that are regions over other parts (a sequence fragment spans
 *  messages): their body is outlined, not filled, so what they cover stays
 *  visible. */
const REGIONS: ReadonlySet<string> = new Set(['fragment']);

/** Tabulated key columns (`PK`, `FK`, `UK`, `PK, FK`) are drawn muted. */
const KEY_CELL = /^([A-Z]{1,3}(\s*,\s*[A-Z]{1,3})*)?$/;

interface Extent {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function grow(e: Extent, r: Rect): void {
  if (![r.x, r.y, r.w, r.h].every(Number.isFinite)) return;
  e.x0 = Math.min(e.x0, r.x);
  e.y0 = Math.min(e.y0, r.y);
  e.x1 = Math.max(e.x1, r.x + r.w);
  e.y1 = Math.max(e.y1, r.y + r.h);
}

function contains(r: Rect, p: Point): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

/** `text-anchor` for a label pinned to a physical side. `start` and `end`
 *  are logical, so right-to-left text swaps them. */
function anchorFor(
  align: 'left' | 'center' | 'right',
  rtl: boolean
): SceneText['textAnchor'] {
  if (align === 'center') return 'middle';
  return (align === 'left') !== rtl ? 'start' : 'end';
}

interface Ctx {
  doc: DiagramDoc;
  theme: Theme;
  shapes: ShapeRegistry;
  node: Colors;
  edge: Colors;
  frame: Colors;
  fonts: Theme['fonts'];
  /** Frames as drawn, innermost last for each point, with their fill. */
  frames: { rect: Rect; depth: number; fill: string }[];
  background: string;
  extent: Extent;
}

/** The font stack for a font name: a key's variable, or the name as the
 *  host gave it. Absent for the default. */
function fontFamily(family: string | undefined): string | undefined {
  if (family === undefined || family === 'sans') return undefined;
  if (family === 'serif' || family === 'mono' || family === 'rounded')
    return `var(--ds-font-${family})`;
  return family;
}

/** Text lines of `block`, the first line's box top at `top`. */
function lines(
  block: TextBlock,
  x: number,
  top: number,
  anchor: SceneText['textAnchor'],
  fill: string,
  extra?: Partial<SceneText>
): SceneText[] {
  const out: SceneText[] = [];
  block.lines.forEach((line, i) => {
    if (line === '') return;
    const t: SceneText = {
      type: 'text',
      x: round2(x),
      y: round2(top + i * block.lineHeight + block.baseline),
      fill,
      fontSize: block.font.size,
      fontWeight: block.font.weight,
      textAnchor: anchor,
      text: line,
    };
    const family = fontFamily(block.font.family);
    if (family !== undefined) t.fontFamily = family;
    if (block.font.italic) t.fontStyle = 'italic';
    if (block.rtl) t.direction = 'rtl';
    out.push({ ...t, ...extra });
  });
  return out;
}

/** The fill behind a point: the innermost frame holding it, or the
 *  background. */
function behind(ctx: Ctx, p: Point): string {
  let best: { depth: number; fill: string } | undefined;
  for (const f of ctx.frames)
    if (contains(f.rect, p) && (!best || f.depth >= best.depth)) best = f;
  return best?.fill ?? ctx.background;
}

/** Fixed text colours when `fill` is an author's hex colour and no text
 *  colour is given; otherwise none, and the theme's colours apply. */
function fixedInk(
  ctx: Ctx,
  textColor: Color | undefined,
  fill: Color | undefined
): FixedInk | undefined {
  if (textColor !== undefined || fill === undefined || !isHexColor(fill))
    return undefined;
  return inkOnFill(ctx.theme, fill);
}

/** A group title's colour: the author's, else a fixed ink on a hex fill,
 *  else the frame's own colour. */
function titleColor(ctx: Ctx, style: GroupStyle, stroke: string): string {
  if (style.textColor) return ctx.frame.solid(style.textColor);
  return fixedInk(ctx, undefined, style.fill)?.ink ?? stroke;
}

function frameItem(
  ctx: Ctx,
  group: DiagramGroup,
  box: Rect,
  text: GroupText | undefined,
  depth: number
): [SceneItem, SceneItem?] {
  const th = ctx.theme.frame;
  const style = group.style ?? {};
  const color: Color = style.color ?? th.color;
  const stroke = ctx.frame.solid(color);
  const fill = style.fill
    ? ctx.frame.solid(style.fill)
    : ctx.frame.faint(color);
  const sw = style.strokeWidth ?? th.strokeWidth;
  ctx.frames.push({ rect: box, depth, fill });
  grow(ctx.extent, box);
  const elements: SceneElement[] = [
    {
      type: 'path',
      d: rectPath(box.x, box.y, box.w, box.h, style.radius ?? th.radius),
      fill,
      stroke: sw > 0 ? stroke : 'none',
      ...(sw > 0 && { strokeWidth: sw }),
      ...(sw > 0 && th.dash && { strokeDasharray: th.dash }),
    },
  ];
  let title = text?.title;
  if (title) {
    const inset = th.titleInset;
    /* A title wider than its frame is cut to the longest measured cut that
       fits, so it never runs past the frame. */
    const room = box.w - 2 * inset;
    if (title.w > room + 0.01) {
      const cuts = text?.cuts ?? [];
      let cut = cuts[0];
      for (const c of cuts) if (c.w <= room + 0.01) cut = c;
      if (cut)
        title = {
          ...title,
          lines: [cut.text],
          widths: [cut.w],
          w: cut.w,
          h: title.lineHeight,
        };
    }
    const x = title.rtl ? box.x + box.w - inset : box.x + inset;
    const top = box.y + Math.round(inset * 0.6);
    /* The title is drawn above the edges, on a backing of the frame's own
       fill, so an edge that crosses it passes under it rather than through
       the letters. */
    const pad = 3;
    const left = title.rtl ? x - title.w : x;
    const titleItem: SceneItem = {
      kind: 'group',
      id: group.id,
      part: 'frame-title',
      elements: [
        {
          type: 'path',
          d: rectPath(
            round2(left - pad),
            round2(top),
            round2(title.w + 2 * pad),
            round2(title.h),
            ctx.theme.edge.labelRadius
          ),
          fill,
          stroke: 'none',
        },
        ...lines(
          title,
          x,
          top,
          anchorFor(title.rtl ? 'right' : 'left', title.rtl),
          titleColor(ctx, style, stroke)
        ),
      ],
    };
    return [
      { kind: 'group', id: group.id, part: 'frame', elements },
      titleItem,
    ];
  }
  return [{ kind: 'group', id: group.id, part: 'frame', elements }];
}

function collapsedItem(
  ctx: Ctx,
  group: DiagramGroup,
  box: Rect,
  text: GroupText | undefined
): SceneItem {
  const th = ctx.theme.frame;
  const style = group.style ?? {};
  const color: Color = style.color ?? th.color;
  const stroke = ctx.frame.solid(color);
  const fill = style.fill ? ctx.frame.solid(style.fill) : ctx.frame.soft(color);
  const sw = style.strokeWidth ?? th.strokeWidth;
  const r = style.radius ?? th.radius;
  const outline = (dx: number) => ({
    type: 'path' as const,
    d: rectPath(box.x + dx, box.y + dx, box.w, box.h, r),
    fill,
    stroke: sw > 0 ? stroke : 'none',
    ...(sw > 0 && { strokeWidth: sw }),
  });
  /* A second card peeking out behind the box says it holds more. */
  const elements: SceneElement[] = [outline(5), outline(0)];
  grow(ctx.extent, { ...box, w: box.w + 5, h: box.h + 5 });
  const title = text?.title;
  if (title)
    elements.push(
      ...lines(
        title,
        box.x + box.w / 2,
        box.y + (box.h - title.h) / 2,
        'middle',
        titleColor(ctx, style, stroke)
      )
    );
  return { kind: 'group', id: group.id, part: 'collapsed', elements };
}

function routingOf(doc: DiagramDoc, edge: DiagramEdge): Routing {
  if (edge.routing) return edge.routing;
  return doc.layout === 'radial' || (!doc.layout && doc.kind === 'mindmap')
    ? 'curved'
    : 'orthogonal';
}

function headsOf(edge: DiagramEdge): { from: ArrowHead; to: ArrowHead } {
  const message = edge.variant === 'message';
  const type = edge.messageType ?? 'sync';
  return {
    from: edge.fromHead ?? 'none',
    to: edge.toHead ?? (message && type !== 'sync' ? 'open' : 'solid'),
  };
}

function edgeItems(
  ctx: Ctx,
  edge: DiagramEdge,
  path: EdgePath,
  text: EdgeText | undefined,
  nodeColor: (id: Id) => Color | undefined
): SceneItem[] {
  const points = cleanPoints(path.points);
  if (points.length < 2) return [];
  const th = ctx.theme.edge;
  const style = edge.style ?? {};
  const message = edge.variant === 'message';
  const own = style.color ?? (message ? nodeColor(edge.from) : undefined);
  const color = own !== undefined ? ctx.edge.solid(own) : EDGE;
  const sw = style.strokeWidth ?? th.strokeWidth;
  const routing = routingOf(ctx.doc, edge);
  const dash = edge.dash ?? (message && edge.messageType === 'return');
  const heads = headsOf(edge);
  const scale = headScale(th.arrowScale, sw);
  const dirs = endDirections(points, routing);
  const line = insetEnds(
    points,
    dirs,
    headInset(heads.from, scale),
    headInset(heads.to, scale)
  );
  const first = points[0] as Point;
  const last = points[points.length - 1] as Point;
  for (const p of points)
    grow(ctx.extent, { x: p.x - 6, y: p.y - 6, w: 12, h: 12 });
  const elements: SceneElement[] = [
    {
      type: 'path',
      d: edgePathData(line, routing, th.cornerRadius),
      fill: 'none',
      stroke: color,
      strokeWidth: sw,
      ...(dash && { strokeDasharray: th.dash }),
      strokeLinejoin: 'round',
    },
    ...headPaths(
      heads.from,
      first,
      dirs.start,
      scale,
      color,
      behind(ctx, first),
      sw
    ),
    ...headPaths(heads.to, last, dirs.end, scale, color, behind(ctx, last), sw),
  ];
  const items: SceneItem[] = [
    { kind: 'edge', id: edge.id, part: 'edge', elements },
  ];
  const labels: SceneElement[] = [];
  for (const key of ['label', 'fromLabel', 'toLabel'] as const) {
    const block = text?.[key];
    if (!block) continue;
    const w = block.w + 2 * th.labelPadX;
    const h = block.h + 2 * th.labelPadY;
    let rect = path[key];
    if (!rect) {
      /* Layout gave no box: the middle label sits on the middle of the
         line, the end labels a little way along from each end, beside it. */
      const at =
        key === 'label'
          ? midpoint(points)
          : along(
              key === 'fromLabel' ? points : [...points].reverse(),
              18 * scale
            );
      const side = key === 'label' ? 0 : 1;
      const cx = at.p.x - at.dir.y * side * (w / 2 + 4);
      const cy = at.p.y + at.dir.x * side * (h / 2 + 4);
      rect = { x: cx - w / 2, y: cy - h / 2, w, h };
    }
    grow(ctx.extent, rect);
    const center = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
    labels.push({
      type: 'path',
      d: rectPath(
        round2(center.x - w / 2),
        round2(center.y - h / 2),
        round2(w),
        round2(h),
        th.labelRadius
      ),
      fill: behind(ctx, center),
      stroke: 'none',
    });
    labels.push(
      ...lines(
        block,
        center.x,
        center.y - block.h / 2,
        'middle',
        style.textColor ? ctx.edge.solid(style.textColor) : INK
      )
    );
  }
  if (labels.length)
    items.push({
      kind: 'edge',
      id: edge.id,
      part: 'edge-label',
      elements: labels,
    });
  return items;
}

function nodeItem(
  ctx: Ctx,
  node: DiagramNode,
  box: Rect,
  text: NodeText | undefined,
  messageY: (index: number) => number | undefined,
  bottom: number
): SceneItem {
  const th = ctx.theme.node;
  const style = node.style ?? {};
  const compartments = node.compartments !== undefined;
  /* Sizing decided what the node is drawn as (an `icon` node without its
     glyph is a rounded box); a node sizing never saw falls back to its own
     shape. */
  const def = ctx.shapes.get(
    compartments ? 'rect' : (text?.shape ?? node.shape)
  );
  const color: Color = style.color ?? th.color;
  const stroke = ctx.node.solid(color);
  const sw = style.strokeWidth ?? th.strokeWidth;
  const shape = shapeElements(def, node, box, {
    fill: style.fill ? ctx.node.solid(style.fill) : ctx.node.soft(color),
    stroke: sw > 0 ? stroke : 'none',
    strokeWidth: sw,
  });
  if (REGIONS.has(def.name) && shape.children[0]?.type === 'path')
    shape.children[0] = { ...shape.children[0], fill: 'none' };
  const elements: SceneElement[] = [];
  grow(ctx.extent, box);
  if (def.name === 'lifeline') {
    /* The dashed stem under a participant's header: as long as the node
       says, or to the bottom of the drawing. */
    const x = round2(box.x + box.w / 2);
    const y1 = box.y + box.h;
    const y2 = node.stem !== undefined ? y1 + node.stem : bottom;
    if (y2 > y1) {
      elements.push({
        type: 'line',
        x1: x,
        y1: round2(y1),
        x2: x,
        y2: round2(y2),
        stroke,
        strokeWidth: 1.4,
        strokeDasharray: '4 5',
      });
      grow(ctx.extent, { x, y: y1, w: 0, h: y2 - y1 });
    }
  }
  elements.push(shape);
  /* Text on an author's hex fill cannot follow the theme, because the fill
     does not: it takes whichever fixed ink reads better on that fill. */
  const fixed = fixedInk(ctx, style.textColor, style.fill);
  const ink = style.textColor
    ? ctx.node.solid(style.textColor)
    : (fixed?.ink ?? INK);
  /* Secondary text (stereotypes, key columns) is muted unless the author
     chose a text colour, which was chosen against the node's own fill. */
  const muted = style.textColor ? ink : (fixed?.muted ?? MUTED);
  const pad = resolvePadding(style.padding, th.padding);
  if (text?.compartments) {
    const tc = ctx.theme.compartment;
    let top = box.y + tc.padY;
    const cx = box.x + box.w / 2;
    if (text.stereotype) {
      elements.push(...lines(text.stereotype, cx, top, 'middle', muted));
      top += text.stereotype.h;
    }
    elements.push(...lines(text.label, cx, top, 'middle', ink));
    const left = box.x + pad.l;
    const right = box.x + box.w - pad.r;
    for (const comp of text.compartments) {
      const y = round2(box.y + comp.y);
      if (y >= box.y + box.h - 0.5) break;
      elements.push({
        type: 'line',
        x1: round2(box.x),
        y1: y,
        x2: round2(box.x + box.w),
        y2: y,
        stroke,
        strokeWidth: 1,
      });
      const keys = comp.rows.every(r =>
        KEY_CELL.test(r[0]?.lines.join(' ') ?? '')
      );
      let rowTop = y + tc.padY;
      for (const row of comp.rows) {
        if (rowTop >= box.y + box.h) break;
        row.forEach((cell, i) => {
          const key = keys && i === 0 && comp.rows.some(r => r.length > 1);
          const rtl = cell.rtl && row.length === 1;
          const x = rtl ? right : left + (comp.columns[i] ?? 0);
          elements.push(
            ...lines(
              cell,
              x,
              rowTop,
              anchorFor(rtl ? 'right' : 'left', cell.rtl),
              key ? muted : ink,
              key ? { fontWeight: 600 } : undefined
            )
          );
        });
        rowTop += row.reduce((m, c) => Math.max(m, c.h), 0);
      }
    }
  } else if (text) {
    const label = text.label;
    if (text.placement === 'below') {
      const top = box.y + box.h + th.besideGap;
      /* Below the mark the label sits on the canvas, not on the fill. */
      const onCanvas = style.textColor ? ink : INK;
      elements.push(
        ...lines(label, box.x + box.w / 2, top, 'middle', onCanvas)
      );
      grow(ctx.extent, {
        x: box.x + box.w / 2 - label.w / 2,
        y: top,
        w: label.w,
        h: label.h,
      });
    } else {
      const blockH = label.h + (text.stereotype?.h ?? 0);
      const c = contentBox(def, node, box.w, box.h, pad, text.iconRoom, blockH);
      const left = box.x + c.x;
      /* Text inside a curved or slanted outline is always centred: only
         there does it have the room it was fitted to. */
      const round = fitsOutline(def);
      const align = round ? 'center' : (style.align ?? 'center');
      const valign = round
        ? 'middle'
        : (style.valign ?? (text.iconRoom > 0 ? 'bottom' : 'middle'));
      let top = box.y + c.y;
      if (valign === 'middle') top += (c.h - blockH) / 2;
      else if (valign === 'bottom') top += c.h - blockH;
      const x =
        align === 'left'
          ? left
          : align === 'right'
            ? left + c.w
            : left + c.w / 2;
      if (text.stereotype) {
        elements.push(
          ...lines(
            text.stereotype,
            x,
            top,
            anchorFor(align, text.stereotype.rtl),
            muted
          )
        );
        top += text.stereotype.h;
      }
      elements.push(...lines(label, x, top, anchorFor(align, label.rtl), ink));
    }
    if (def.name === 'fragment')
      fragmentParts(ctx, node, box, text, stroke, messageY, elements);
  }
  return { kind: 'node', id: node.id, part: 'node', elements };
}

/** A fragment's guard beside its tab, and a dashed rule with its label
 *  above each later section, between the message before it and its first
 *  message. */
function fragmentParts(
  ctx: Ctx,
  node: DiagramNode,
  box: Rect,
  text: NodeText,
  stroke: string,
  messageY: (index: number) => number | undefined,
  out: SceneElement[]
): void {
  const def = ctx.shapes.get('fragment');
  const tab = labelBox(def, node, box.w, box.h);
  const right = tab.x > 0;
  const anchor = right ? 'end' : 'start';
  if (text.guard) {
    const x = right ? box.x + tab.x - 8 : box.x + tab.x + tab.w + 8;
    out.push(
      ...lines(text.guard, x, box.y + (tab.h - text.guard.h) / 2, anchor, MUTED)
    );
  }
  (node.branches ?? []).forEach((b, i) => {
    const at = messageY(b.at);
    if (at === undefined) return;
    const prev = messageY(b.at - 1);
    const y = round2(
      Math.max(
        box.y + tab.h + 4,
        Math.min(
          box.y + box.h - 4,
          prev !== undefined && prev < at ? (prev + at) / 2 : at - 16
        )
      )
    );
    out.push({
      type: 'line',
      x1: round2(box.x),
      y1: y,
      x2: round2(box.x + box.w),
      y2: y,
      stroke,
      strokeWidth: 1,
      strokeDasharray: '6 4',
    });
    const label = text.branches?.[i];
    if (label?.lines.some(l => l !== ''))
      out.push(
        ...lines(
          label,
          right ? box.x + box.w - 8 : box.x + 8,
          y + 2,
          anchor,
          MUTED
        )
      );
  });
}

/**
 * The scene of a document: what to draw, in paint order, from the document,
 * its measured text, and the geometry layout gave it.
 *
 * Every element is drawn from the box or path the geometry gives it, looked
 * up by id; an element the geometry leaves out, or that is hidden, is not
 * drawn. Labels use the line breaks made when the document was measured.
 */
export function buildScene(
  doc: DiagramDoc,
  measured: Measured,
  geometry: Geometry,
  options: SceneOptions
): Scene {
  const theme = options.theme ?? DEFAULT_THEME;
  const vis = visibility(doc);
  const ctx: Ctx = {
    doc,
    theme,
    shapes: options.shapes,
    node: colors(theme, theme.node.color),
    edge: colors(theme, theme.node.color),
    frame: colors(theme, theme.frame.color),
    fonts: theme.fonts,
    frames: [],
    background: BACKGROUND,
    extent: {
      x0: Number.POSITIVE_INFINITY,
      y0: Number.POSITIVE_INFINITY,
      x1: Number.NEGATIVE_INFINITY,
      y1: Number.NEGATIVE_INFINITY,
    },
  };
  if (doc.background) ctx.background = ctx.node.solid(doc.background);
  if (geometry.bounds.w > 0 || geometry.bounds.h > 0)
    grow(ctx.extent, geometry.bounds);

  const nodeBoxes = new Map(geometry.nodes.map(b => [b.id, b]));
  const groupBoxes = new Map(geometry.groups.map(b => [b.id, b]));
  const edgePaths = new Map(geometry.edges.map(p => [p.id, p]));
  const nodeTexts = new Map(measured.nodes.map(t => [t.id, t]));
  const edgeTexts = new Map(measured.edges.map(t => [t.id, t]));
  const groupTexts = new Map(measured.groups.map(t => [t.id, t]));
  const nodesById = new Map<Id, DiagramNode>();
  for (const n of doc.nodes) if (!nodesById.has(n.id)) nodesById.set(n.id, n);

  const items: SceneItem[] = [];
  const titles: SceneItem[] = [];
  const groups = (doc.groups ?? [])
    .map((g, i) => ({ g, i, depth: vis.depth.get(g.id) ?? 0 }))
    .sort((a, b) => a.depth - b.depth || a.i - b.i);
  const done = new Set<Id>();
  for (const { g, depth } of groups) {
    const box = groupBoxes.get(g.id);
    if (!box || done.has(g.id)) continue;
    done.add(g.id);
    if (vis.frames.has(g.id)) {
      const [frame, title] = frameItem(
        ctx,
        g,
        box,
        groupTexts.get(g.id),
        depth
      );
      items.push(frame);
      if (title) titles.push(title);
    } else if (vis.collapsed.has(g.id))
      items.push(collapsedItem(ctx, g, box, groupTexts.get(g.id)));
  }

  const edgeLines: SceneItem[] = [];
  const edgeLabels: SceneItem[] = [];
  const messages: (EdgePath | undefined)[] = [];
  for (const e of doc.edges) {
    if (e.variant === 'message') messages.push(edgePaths.get(e.id));
    const path = edgePaths.get(e.id);
    if (!path || !vis.edges.has(e.id) || done.has(e.id)) continue;
    done.add(e.id);
    const [line, label] = edgeItems(
      ctx,
      e,
      path,
      edgeTexts.get(e.id),
      id =>
        nodesById.get(id)?.style?.color ??
        (nodesById.has(id) ? theme.node.color : undefined)
    );
    if (line) edgeLines.push(line);
    if (label) edgeLabels.push(label);
  }
  const messageY = (index: number): number | undefined =>
    messages[index]?.points[0]?.y;

  const bottom =
    geometry.bounds.w > 0 || geometry.bounds.h > 0
      ? geometry.bounds.y + geometry.bounds.h
      : 0;
  const nodeItems: SceneItem[] = [];
  for (const n of doc.nodes) {
    const box = nodeBoxes.get(n.id);
    if (!box || !vis.nodes.has(n.id) || done.has(n.id)) continue;
    done.add(n.id);
    nodeItems.push(
      nodeItem(ctx, n, box, nodeTexts.get(n.id), messageY, bottom)
    );
  }

  const pad = theme.canvasPadding;
  const e = ctx.extent;
  const viewBox: Rect = Number.isFinite(e.x0)
    ? {
        x: round2(Math.floor(e.x0 - pad)),
        y: round2(Math.floor(e.y0 - pad)),
        w: round2(Math.ceil(e.x1 - e.x0 + 2 * pad)),
        h: round2(Math.ceil(e.y1 - e.y0 + 2 * pad)),
      }
    : { x: 0, y: 0, w: 2 * pad, h: 2 * pad };
  const background: SceneItem = {
    kind: 'background',
    part: 'background',
    elements: [
      {
        type: 'path',
        d: rectPath(viewBox.x, viewBox.y, viewBox.w, viewBox.h, 0),
        fill: ctx.background,
        stroke: 'none',
      },
    ],
  };
  const nodeCount = nodeItems.length;
  const edgeCount = edgeLines.length;
  return {
    viewBox,
    title: KIND_TITLES[doc.kind ?? 'free'] ?? 'Diagram',
    description: `${nodeCount} ${nodeCount === 1 ? 'node' : 'nodes'} and ${edgeCount} ${edgeCount === 1 ? 'connection' : 'connections'}`,
    items: [
      background,
      ...items,
      ...edgeLines,
      ...titles,
      ...edgeLabels,
      ...nodeItems,
    ],
  };
}
