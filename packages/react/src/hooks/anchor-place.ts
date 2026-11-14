/* Where a floating part goes beside a box, in plain numbers: the part's
   size, the box and the canvas, all in client pixels. No DOM and no React,
   so the rules can be tested as sums. */

/** Which side of a box a floating part sits on. `start` and `end` are the
 *  sides the part's own text starts and ends on: left and right in a
 *  left-to-right page, the other way round in a right-to-left one. */
export type AnchorSide = 'top' | 'bottom' | 'start' | 'end';

/** A rectangle in client pixels. */
export interface ClientRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Where a part was put: its top-left corner in client pixels and the
 *  side it took. */
export interface Placed {
  readonly x: number;
  readonly y: number;
  readonly side: AnchorSide;
}

const OPPOSITE: Record<AnchorSide, AnchorSide> = {
  top: 'bottom',
  bottom: 'top',
  start: 'end',
  end: 'start',
};

function clamp(v: number, lo: number, hi: number): number {
  // A part larger than the room keeps its start in view.
  return hi < lo ? lo : Math.min(Math.max(v, lo), hi);
}

/**
 * The place for a part of size `part` beside `box` inside `canvas`: on
 * `side`, `gap` away from the box, centred on it across that side. When
 * the part does not fit there it goes on the opposite side; when it fits
 * on neither (a box taller or wider than the view) it stays on `side`,
 * pushed inside the canvas. Either way it is kept `inset` inside the
 * canvas's edges along the other axis too.
 */
export function placeBeside(
  box: ClientRect,
  part: { readonly w: number; readonly h: number },
  canvas: ClientRect,
  side: AnchorSide,
  options: { gap: number; inset: number; rtl: boolean }
): Placed {
  const { gap, inset, rtl } = options;
  const left = canvas.x + inset;
  const top = canvas.y + inset;
  const right = canvas.x + canvas.w - inset;
  const bottom = canvas.y + canvas.h - inset;
  /** The physical side a logical one is. */
  const physical = (s: AnchorSide): 'top' | 'bottom' | 'left' | 'right' =>
    s === 'start'
      ? rtl
        ? 'right'
        : 'left'
      : s === 'end'
        ? rtl
          ? 'left'
          : 'right'
        : s;
  // Across the side, the part is centred on what is in view of the box,
  // so a box running out of the canvas keeps its part by what is seen.
  const x0 = Math.max(box.x, canvas.x);
  const x1 = Math.min(box.x + box.w, canvas.x + canvas.w);
  const y0 = Math.max(box.y, canvas.y);
  const y1 = Math.min(box.y + box.h, canvas.y + canvas.h);
  const midX = x0 <= x1 ? (x0 + x1) / 2 : box.x + box.w / 2;
  const midY = y0 <= y1 ? (y0 + y1) / 2 : box.y + box.h / 2;
  const at = (s: AnchorSide): { x: number; y: number; fits: boolean } => {
    const p = physical(s);
    if (p === 'top') {
      const y = box.y - gap - part.h;
      return { x: midX - part.w / 2, y, fits: y >= top };
    }
    if (p === 'bottom') {
      const y = box.y + box.h + gap;
      return { x: midX - part.w / 2, y, fits: y + part.h <= bottom };
    }
    if (p === 'left') {
      const x = box.x - gap - part.w;
      return { x, y: midY - part.h / 2, fits: x >= left };
    }
    const x = box.x + box.w + gap;
    return { x, y: midY - part.h / 2, fits: x + part.w <= right };
  };
  const first = at(side);
  const other = OPPOSITE[side];
  const second = first.fits ? first : at(other);
  const taken = first.fits || !second.fits ? side : other;
  const spot = first.fits || !second.fits ? first : second;
  return {
    x: Math.round(clamp(spot.x, left, right - part.w)),
    y: Math.round(clamp(spot.y, top, bottom - part.h)),
    side: taken,
  };
}
