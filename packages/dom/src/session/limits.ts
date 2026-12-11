// How small a node or a frame may be made: a node never smaller than its
// label needs at its width, nor than its shape's least size; a frame never
// smaller than its title or the members it holds. Resizing by handles and
// by keys both ask here.

import {
  type DiagramNode,
  type Id,
  minSizeOf,
  type Rect,
  type ShapeRegistry,
} from '@drawsmith/core';
import { frameLeast, frameRoom } from '@drawsmith/core/layout';
import type { NodeText } from '@drawsmith/core/svg';
import type { MeasureNode, Picture } from './picture';

/** What measuring a node's least size needs from the session. */
export interface LimitsContext {
  readonly shapes: ShapeRegistry;
  measureNode: MeasureNode;
}

const ELLIPSIS = '…';

/** Whether a node's label is drawn whole: measuring cuts a label that
 *  does not fit with an ellipsis. */
function whole(text: NodeText, label: string): boolean {
  const count = (s: string) => s.split(ELLIPSIS).length - 1;
  return (
    text.label.lines.reduce((n, l) => n + count(l), 0) <=
    count(label.replace(/\s+/g, ''))
  );
}

/** The smallest whole number in [lo, hi] for which `ok` holds, given that
 *  it holds for every number above one for which it holds; hi when none
 *  in range does. */
function least(lo: number, hi: number, ok: (v: number) => boolean): number {
  let a = lo;
  let b = hi;
  while (a < b) {
    const mid = Math.floor((a + b) / 2);
    if (ok(mid)) b = mid;
    else a = mid + 1;
  }
  return b;
}

/** How small a box may be: its least width, and its least height at a
 *  given width. */
export interface Limits {
  w: number;
  h(w: number): number;
  /** A box the result must hold, for a frame with members. */
  holds?: Rect;
}

/** The least box a node may take at about width `w`: as narrow as its
 *  label and its shape allow, and as short as its label needs at the width
 *  it gets. For resizing by keys, where the command takes the least sizes
 *  from the session. */
export function leastSize(
  ctx: LimitsContext,
  node: DiagramNode,
  w: number
): { w: number; h: number } {
  const lim = nodeLimits(ctx, node);
  return { w: lim.w, h: lim.h(Math.max(lim.w, w)) };
}

/** How small node `node` may be, each answer measured once. */
export function nodeLimits(ctx: LimitsContext, node: DiagramNode): Limits {
  const { w: _w, h: _h, ...free } = node;
  const label = node.label ?? '';
  const own = ctx.measureNode(free);
  const min = minSizeOf(ctx.shapes.get(own?.text.shape ?? node.shape));
  const natural = own?.size ?? { w: min.w, h: min.h };
  const fits = (n: DiagramNode): boolean => {
    const m = ctx.measureNode(n);
    return !m || whole(m.text, label);
  };
  const minW = least(
    Math.ceil(min.w),
    Math.max(Math.ceil(min.w), Math.ceil(natural.w)),
    w => fits({ ...free, w })
  );
  const heights = new Map<number, number>();
  return {
    w: minW,
    h(w) {
      const at = Math.max(minW, Math.ceil(w));
      let h = heights.get(at);
      if (h === undefined) {
        const tall = Math.ceil(
          ctx.measureNode({ ...free, w: at })?.size.h ?? min.h
        );
        // Rows of a class or entity box are never cut, so the height they
        // are fitted to is the least.
        h = node.compartments
          ? tall
          : least(Math.ceil(min.h), Math.max(Math.ceil(min.h), tall), v =>
              fits({ ...free, w: at, h: v })
            );
        heights.set(at, h);
      }
      return h;
    },
  };
}

/** How small frame `id` may be: its title, and the members it holds. */
export function frameLimits(picture: Picture, id: Id): Limits {
  const title = picture.title(id);
  const pad = picture.padding(id);
  const [t, , b] = frameRoom(title, pad);
  const holds = picture.fitted(id);
  const minW = Math.ceil(frameLeast(title, pad));
  const minH = Math.ceil(t + b);
  return holds ? { w: minW, h: () => minH, holds } : { w: minW, h: () => minH };
}
