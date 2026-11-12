/* Where a floating part (a menu, a tooltip) goes beside what it belongs
   to: on the side asked for when it fits, else on the opposite side, and
   always kept inside the window. */

/** A box in client pixels. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Below the anchor (`block-end`), or after it in the reading direction
 *  (`inline-end`). */
export type Side = 'block-end' | 'inline-end';

/** Room kept between a floating part and the window's edge. */
const MARGIN = 8;

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(value, Math.max(low, high)));
}

/**
 * The top-left corner for a part of `size` beside `anchor`, in a window
 * of `view`. Below the anchor it lines up with the anchor's start edge
 * (its right edge right to left) and flips above when there is no room;
 * after it, it lines up with the anchor's top and flips to the other side.
 */
export function place(
  anchor: Box,
  size: { readonly w: number; readonly h: number },
  side: Side,
  options: {
    readonly rtl: boolean;
    readonly view: { readonly w: number; readonly h: number };
    readonly gap?: number;
  }
): { x: number; y: number } {
  const { rtl, view } = options;
  const gap = options.gap ?? 4;
  let x: number;
  let y: number;
  if (side === 'block-end') {
    y = anchor.y + anchor.h + gap;
    const above = anchor.y - gap - size.h;
    if (y + size.h > view.h - MARGIN && above >= MARGIN) y = above;
    x = rtl ? anchor.x + anchor.w - size.w : anchor.x;
  } else {
    const after = rtl ? anchor.x - gap - size.w : anchor.x + anchor.w + gap;
    const before = rtl ? anchor.x + anchor.w + gap : anchor.x - gap - size.w;
    const fits = (at: number) => at >= MARGIN && at + size.w <= view.w - MARGIN;
    x = fits(after) || !fits(before) ? after : before;
    y = anchor.y;
  }
  return {
    x: clamp(x, MARGIN, view.w - size.w - MARGIN),
    y: clamp(y, MARGIN, view.h - size.h - MARGIN),
  };
}
