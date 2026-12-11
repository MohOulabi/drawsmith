// Resizing several elements together with one box of eight handles round
// them, as in draw.io, Figma and tldraw. A drag on a handle runs core's
// `resizeSelection` once a frame inside one live edit, always from where
// the drag started (the boxes and bends as they were then), so rounding
// never builds up; the edges re-route and the frames refit as they go, and
// the whole drag is one undo step that Escape takes back. The modifiers
// are one node's: the moving edges of the box snap as one node's do (Cmd,
// Ctrl elsewhere, turns it off, the grid too), Shift keeps the box's
// proportions and Alt sizes from its centre, with no snapping.
//
// The box never makes a part smaller than its least size: along each axis
// it stops at the first part to reach its own, so the arrangement keeps
// its shape. Least sizes are measured lazily, once per part and drag, and
// only for parts that shrink below a size known to be safe: see `Least`.

import {
  type DiagramDoc,
  type DiagramNode,
  type Id,
  minSizeOf,
  type Point,
  type Rect,
} from '@drawsmith/core';
import {
  lookup,
  type ResizeParts,
  type ResizeSelectionArgs,
  resizeParts,
  resizeSelection,
} from '@drawsmith/core/edit';
import { rotatedBounds } from '@drawsmith/core/svg';
import type { Feel } from '../feel';
import { frameLimits, type Limits, nodeLimits } from '../limits';
import type { ResizeHandle } from '../overlay';
import type { Picture } from '../picture';
import { boxesBox } from '../rects';
import { alone, askedFrame, handleGesture, handlesOf, sides } from './handles';
import type { GestureContext, GestureFactory } from './types';

/** What the box of handles is drawn round. */
interface Shown {
  /** The first unit, which handle targets name. */
  id: Id;
  parts: ResizeParts;
  box: Rect;
}

/**
 * The box round several selected elements, when the handles go round
 * them: two or more nodes, frames and groups (lines aside), or one group
 * that is not drawn, which stands for what it holds, round the boxes
 * they are drawn in. Null for one node or frame, which have handles of
 * their own, when nothing selected can be resized, and while a node
 * among them is turned off a quarter turn, which a box stretched along
 * the page cannot scale and keep a rectangle.
 */
function shownFor(
  picture: Picture,
  doc: DiagramDoc,
  selection: readonly Id[]
): Shown | null {
  const one = alone(doc, selection);
  if (one !== null) {
    const found = lookup(doc, one);
    if (found?.kind !== 'group' || found.el.frame !== false) return null;
  }
  const parts = resizeParts(doc, selection);
  const first = parts.units[0];
  if (first === undefined) return null;
  const boxes: Rect[] = [];
  for (const id of [...parts.scaled, ...parts.fitted]) {
    const n = picture.node(id);
    if (n?.angle && n.angle % 90 !== 0) return null;
    const b = n ? rotatedBounds(n) : picture.group(id);
    if (b) boxes.push(b);
  }
  const box = boxesBox(boxes);
  if (!box || !(box.w > 0 && box.h > 0)) return null;
  return {
    id: first,
    parts,
    box: { x: box.x, y: box.y, w: box.w, h: box.h },
  };
}

/** The handles of a box seen at `zoom`: side handles that would overlap a
 *  corner's, along an axis thinner on screen than a handle's reach, are
 *  left out. */
function handlesFor(
  box: Rect,
  zoom: number,
  feel: Feel['resize']
): ResizeHandle[] {
  const narrow = box.w * zoom < feel.hit;
  const low = box.h * zoom < feel.hit;
  return handlesOf(box, feel.offset / zoom).filter(
    m =>
      !(narrow && (m.handle === 'n' || m.handle === 's')) &&
      !(low && (m.handle === 'e' || m.handle === 'w'))
  );
}

/** One part whose box is scaled, with its least size worked out only
 *  when it is asked for. */
interface Part {
  id: Id;
  /** Its box when the drag started. */
  box: Rect;
  node: DiagramNode | null;
  /** True for a node turned a quarter or three quarters, whose width on
   *  the page is its own height. */
  across?: boolean;
  /** The width at and above which its label is whole, measured once: a
   *  width no shrink below which needs its least width measured. */
  natural?: number;
  limits?: Limits;
  /** Its least height at its least width, the most any width needs. */
  tallest?: number;
}

/**
 * The least scales the parts allow. A node's least width is somewhere
 * between its shape's least and its label's natural width, and its least
 * height at a width no more than its least height at its least width; so
 * a part is measured only when the box would take it below the bound that
 * is known to be safe (its natural width, its tallest least height), each
 * answer is kept for the rest of the drag, and a box that grows measures
 * nothing at all. Frames with bounds of their own need only their title,
 * which is read once.
 */
class Least {
  private readonly ctx: GestureContext;
  private readonly picture: Picture;
  private readonly parts: Part[];
  constructor(ctx: GestureContext, picture: Picture, parts: Part[]) {
    this.ctx = ctx;
    this.picture = picture;
    this.parts = parts;
  }

  private limits(p: Part): Limits {
    if (!p.limits)
      p.limits = p.node
        ? nodeLimits(this.ctx, p.node)
        : frameLimits(this.picture, p.id);
    return p.limits;
  }

  private naturalOf(p: Part): number {
    if (p.natural === undefined) {
      if (!p.node) p.natural = this.limits(p).w;
      else {
        const { w: _w, h: _h, ...free } = p.node;
        const m = this.ctx.measureNode(free);
        const min = minSizeOf(
          this.ctx.shapes.get(m?.text.shape ?? p.node.shape)
        );
        p.natural = m
          ? Math.max(Math.ceil(min.w), Math.ceil(m.size.w))
          : this.limits(p).w;
      }
    }
    return p.natural;
  }

  /** Its least height at its least width, the most any width needs. */
  private tallest(p: Part): number {
    if (p.tallest === undefined) {
      const lim = this.limits(p);
      p.tallest = lim.h(lim.w);
    }
    return p.tallest;
  }

  /** The least scale across that keeps every part at its least width,
   *  given the scale `k` asked for. */
  x(k: number): number {
    let out = 0;
    for (const p of this.parts) {
      if (p.across) {
        out = Math.max(out, this.tallest(p) / p.box.h);
        continue;
      }
      const w = p.box.w * k;
      if (w >= p.box.w || w >= this.naturalOf(p)) continue;
      out = Math.max(out, this.limits(p).w / p.box.w);
    }
    return out;
  }

  /** The least scale down that keeps every part at its least height when
   *  the scale across is `kx`, given the scale `k` asked for. */
  y(k: number, kx: number): number {
    let out = 0;
    for (const p of this.parts) {
      if (p.across) {
        out = Math.max(out, this.limits(p).w / p.box.w);
        continue;
      }
      const h = p.box.h * k;
      if (h >= p.box.h && kx >= 1) continue;
      const lim = this.limits(p);
      if (p.tallest === undefined) p.tallest = lim.h(lim.w);
      if (h >= p.tallest) continue;
      const at = Math.max(lim.w, Math.round(p.box.w * kx));
      out = Math.max(out, lim.h(at) / p.box.h);
    }
    return out;
  }
}

/** What a drag needs: the boxes and bends when it started, and the least
 *  sizes of the parts. */
interface Start {
  boxes: Record<Id, Rect>;
  waypoints: Record<Id, readonly Point[]>;
  least: Least;
}

export const createResizeSelection: GestureFactory = ctx => {
  /** The last answer of `target`, kept while the picture, the document
   *  and the selection are the same. */
  let memo: {
    picture: Picture;
    doc: DiagramDoc;
    selection: readonly Id[];
    shown: Shown | null;
  } | null = null;

  return handleGesture<Shown, Start>(ctx, {
    target() {
      const picture = ctx.picture();
      if (!picture) return null;
      const { doc, selection } = ctx.store.getState();
      if (
        memo &&
        memo.picture === picture &&
        memo.doc === doc &&
        memo.selection === selection
      )
        return memo.shown;
      const shown = shownFor(picture, doc, selection);
      memo = { picture, doc, selection, shown };
      return shown;
    },
    handles: (t, zoom) => handlesFor(t.box, zoom, ctx.feel().resize),
    overlay: t => ({ resizeBox: t.box }),
    moving: t => t.parts.units,
    // The box round several elements is nobody's width or height, so it
    // takes no neighbour's.
    snapping: { sameSize: false },
    start(t, picture) {
      const doc = ctx.store.getState().doc;
      const boxes: Record<Id, Rect> = {};
      for (const id of [...t.parts.scaled, ...t.parts.fitted]) {
        const b = picture.node(id) ?? picture.group(id);
        if (b) boxes[id] = { x: b.x, y: b.y, w: b.w, h: b.h };
      }
      const waypoints: Record<Id, readonly Point[]> = {};
      for (const e of doc.edges) if (e.waypoints) waypoints[e.id] = e.waypoints;
      const parts: Part[] = [];
      for (const id of t.parts.scaled) {
        const box = boxes[id];
        if (!box) continue;
        const found = lookup(doc, id);
        // Across the page a node turned a quarter is as tall as it is
        // wide on its own: its least sizes are read the other way round,
        // its height kept to what its label needs at any width.
        const angle = picture.node(id)?.angle;
        parts.push({
          id,
          box,
          node: found?.kind === 'node' ? found.el : null,
          ...(angle === 90 || angle === 270 ? { across: true } : {}),
        });
      }
      return { boxes, waypoints, least: new Least(ctx, picture, parts) };
    },
    fit(t, { least }, asked, handle, { alt, shift }) {
      const b = t.box;
      const [sx, sy] = sides(handle);
      // Scales asked for; a side handle leaves the other axis alone unless
      // Shift keeps the proportions.
      let kx = sx === 0 ? 1 : Math.max(0, asked.r - asked.l) / b.w;
      let ky = sy === 0 ? 1 : Math.max(0, asked.b - asked.t) / b.h;
      if (shift) {
        const k = sx !== 0 && sy !== 0 ? Math.max(kx, ky) : sx !== 0 ? kx : ky;
        kx = k;
        ky = k;
      }
      // The least sizes stop the whole box; with Shift both axes stop
      // together, so the proportions hold.
      let heldX = false;
      let heldY = false;
      for (let i = 0; i < 3; i++) {
        let grew = false;
        const mx = least.x(kx);
        if (kx < mx) {
          kx = mx;
          if (shift) ky = Math.max(ky, mx);
          heldX = true;
          grew = true;
        }
        const my = least.y(ky, kx);
        if (ky < my) {
          ky = my;
          if (shift) kx = Math.max(kx, my);
          heldY = true;
          grew = true;
        }
        if (!grew) break;
      }
      // Whole units; a size held by a least size is rounded up, so the
      // parts stay at or above theirs.
      const held = heldX || heldY;
      const size = (k: number, s: number, up: boolean) =>
        Math.max(1, up ? Math.ceil(k * s - 1e-6) : Math.round(k * s));
      const w = kx === 1 ? b.w : size(kx, b.w, heldX || (shift && held));
      const h = ky === 1 ? b.h : size(ky, b.h, heldY || (shift && held));
      // The edges that hold stay; from the centre, or along an axis only
      // Shift changes, the box grows about its middle.
      const place = (side: number, start: number, end: number, s: number) => {
        const from = alt || side === 0 ? 0 : side;
        return from < 0
          ? Math.round(end) - s
          : from > 0
            ? Math.round(start)
            : Math.round((start + end) / 2 - s / 2);
      };
      return {
        x: w === b.w ? b.x : place(sx, b.x, b.x + b.w, w),
        y: h === b.h ? b.y : place(sy, b.y, b.y + b.h, h),
        w,
        h,
      };
    },
    apply(edit, t, start, box) {
      // Every frame runs from the press, so the host is asked about the
      // boxes as they were then.
      const args = askedFrame<ResizeSelectionArgs>(ctx, 'resizeSelection', {
        ids: t.parts.units,
        from: t.box,
        to: box,
        boxes: start.boxes,
        waypoints: start.waypoints,
      });
      if (!args) return false;
      edit.run(resizeSelection, args);
      return undefined;
    },
  });
};
