import type { DiagramNode, Padding } from '../../model/types';
import type { ShapeBox, ShapeDefinition, ShapeSize } from '../../shapes/types';

/** Insets on four sides. */
export interface Insets {
  t: number;
  r: number;
  b: number;
  l: number;
}

/** A node's padding, every side resolved: one number for all sides, or per
 *  side with `fallback` for the sides it leaves out. Negative values count
 *  as 0. */
export function resolvePadding(
  padding: number | Padding | undefined,
  fallback: number
): Insets {
  const v = (n: number | undefined): number => Math.max(0, n ?? fallback);
  if (typeof padding === 'number') {
    const p = Math.max(0, padding);
    return { t: p, r: p, b: p, l: p };
  }
  return {
    t: v(padding?.t),
    r: v(padding?.r),
    b: v(padding?.b),
    l: v(padding?.l),
  };
}

/** The padding round a text element's words, in canvas units: room for
 *  a caret and a selection outline, with no box to keep text off. */
export const TEXT_PADDING = 4;

/** A node's padding: its own, else the theme's, or `TEXT_PADDING` for
 *  the `text` shape, which has no box to keep its words in from. */
export function nodePadding(
  def: ShapeDefinition,
  padding: number | Padding | undefined,
  fallback: number
): Insets {
  return resolvePadding(padding, def.name === 'text' ? TEXT_PADDING : fallback);
}

/*
 * Shapes whose outline curves or slants across the whole box: the room a
 * block of text has inside them depends on how tall the block is. A single
 * line across the middle of a diamond has nearly its full width; a tall
 * block has much less. Each function gives the outline's width at height
 * `y` of a box `w` by `h`, in the node's own coordinates.
 */
const OUTLINE_WIDTH: Record<
  string,
  (w: number, h: number, y: number) => number
> = {
  diamond: (w, h, y) => w * Math.max(0, 1 - Math.abs((2 * y) / h - 1)),
  ellipse: (w, h, y) => {
    const t = (2 * y) / h - 1;
    return w * Math.sqrt(Math.max(0, 1 - t * t));
  },
  circle: (w, h, y) => {
    const r = Math.min(w, h) / 2;
    const d = y - h / 2;
    return 2 * Math.sqrt(Math.max(0, r * r - d * d));
  },
  /* A stadium's ends are half circles as tall as the box. */
  stadium: (w, h, y) => {
    const r = Math.min(w, h) / 2;
    const d = Math.min(r, Math.abs(y - h / 2));
    return w - 2 * (r - Math.sqrt(Math.max(0, r * r - d * d)));
  },
};

/** Whether a shape's text room depends on the height of the text block.
 *  Text in these shapes is always centred, across and down. */
export function fitsOutline(def: ShapeDefinition): boolean {
  return Object.hasOwn(OUTLINE_WIDTH, def.name);
}

/** The outline's width at height `y`, for the shapes `fitsOutline` names;
 *  the whole width for any other. */
export function outlineWidth(
  def: ShapeDefinition,
  w: number,
  h: number,
  y: number
): number {
  const f = Object.hasOwn(OUTLINE_WIDTH, def.name)
    ? OUTLINE_WIDTH[def.name]
    : undefined;
  return f ? f(w, h, y) : w;
}

/** The shape's label box at a size, or the whole box when the shape has
 *  none or its function throws. */
export function labelBox(
  def: ShapeDefinition,
  node: DiagramNode,
  w: number,
  h: number
): ShapeBox {
  if (fitsOutline(def)) return { x: 0, y: 0, w, h };
  if (def.label) {
    try {
      const b = def.label(w, h, node);
      if (
        b &&
        [b.x, b.y, b.w, b.h].every(Number.isFinite) &&
        b.w >= 0 &&
        b.h >= 0
      )
        return b;
    } catch {
      // A host shape's label function failed: lay the label out in the box.
    }
  }
  return { x: 0, y: 0, w, h };
}

/**
 * Where a node's text goes, in its own coordinates: the label box less the
 * padding, and less `top` at the top (room kept for an icon). Width and
 * height may come out negative for a box too small for any text.
 *
 * For a diamond, an ellipse or a circle the width is the room a block
 * `blockH` tall has when centred in the box: the outline's width at the
 * block's top and bottom, where it is narrowest across the block, less the
 * padding on each side. So every line keeps at least the padding from the
 * outline, measured across, and the block keeps it from the top and bottom
 * of the box.
 */
export function contentBox(
  def: ShapeDefinition,
  node: DiagramNode,
  w: number,
  h: number,
  pad: Insets,
  top = 0,
  blockH = 0
): ShapeBox {
  const lb = labelBox(def, node, w, h);
  const y = Math.max(lb.y + pad.t, top);
  const height = lb.y + lb.h - pad.b - y;
  if (!fitsOutline(def))
    return { x: lb.x + pad.l, y, w: lb.w - pad.l - pad.r, h: height };
  const mid = y + height / 2;
  const y0 = mid - blockH / 2;
  const y1 = mid + blockH / 2;
  const room =
    y0 < y - 0.01 || y1 > y + height + 0.01
      ? 0
      : Math.min(outlineWidth(def, w, h, y0), outlineWidth(def, w, h, y1));
  const width = room - pad.l - pad.r;
  return { x: (w - width) / 2, y, w: width, h: height };
}

/**
 * The smallest box, no smaller than `start`, whose content box holds `need`.
 * Only the free sides grow: a width or height the author fixed stays as it
 * is. Label boxes are functions of the whole box, often with caps (a hexagon
 * cuts in by at most 22), so this steps towards the answer using the slope
 * of the content box near the current size, then checks.
 */
export function growToFit(
  content: (w: number, h: number) => ShapeBox,
  need: ShapeSize,
  start: ShapeSize,
  free: { w: boolean; h: boolean }
): ShapeSize {
  let w = start.w;
  let h = start.h;
  const step = 16;
  for (let i = 0; i < 24; i++) {
    const c = content(w, h);
    const dw = free.w ? need.w - c.w : 0;
    const dh = free.h ? need.h - c.h : 0;
    if (dw <= 0.001 && dh <= 0.001) break;
    /* A side that does not widen the content on its own (a cross's arm is
       as thick as the box's shorter side) grows with the other one. */
    let stuck = false;
    if (dw > 0.001) {
      const slope = (content(w + step, h).w - c.w) / step;
      if (slope > 0.05) w += dw / slope;
      else stuck = true;
    }
    if (dh > 0.001) {
      const slope = (content(w, h + step).h - c.h) / step;
      if (slope > 0.05) h += dh / slope;
      else stuck = true;
    }
    if (stuck) {
      if (free.w) w *= 1.2;
      if (free.h) h *= 1.2;
    }
  }
  return { w: Math.ceil(w - 0.001), h: Math.ceil(h - 0.001) };
}

/** Whether the content box at a size holds `need`. */
export function holds(c: ShapeBox, need: ShapeSize): boolean {
  return c.w + 0.01 >= need.w && c.h + 0.01 >= need.h;
}
