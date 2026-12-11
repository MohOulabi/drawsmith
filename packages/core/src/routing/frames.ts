/* How a frame leaves room for its members and its title. Layout uses it to
   fit frames, and label placement to keep labels off the corners where a
   frame's title is drawn, so both live here where each can reach them. */

import type { Rect, Size } from '../geometry/types';
import type { Point } from '../model/types';
import { ROUTER_DEFAULTS } from '../router/types';

/** Space between a frame's edge and its members, on every side but the top
 *  when the frame has a title. */
export const FRAME_PADDING = 16;
/** Space above and below a frame's title. The title sits at
 *  `FRAME_PADDING` from the frame's left edge and `FRAME_TITLE_GAP` from its
 *  top; members start `FRAME_TITLE_GAP` below the title. */
export const FRAME_TITLE_GAP = 10;

/** The room a frame leaves around its members: `[top, right, bottom,
 *  left]`. */
export function frameInsets(
  title: Size | undefined
): [number, number, number, number] {
  const top = title ? FRAME_TITLE_GAP * 2 + title.h : FRAME_PADDING;
  return [top, FRAME_PADDING, FRAME_PADDING, FRAME_PADDING];
}

/** The smallest width a frame may have: wide enough for its title. */
export function frameMinWidth(title: Size | undefined): number {
  return title ? title.w + FRAME_PADDING * 2 : FRAME_PADDING * 2;
}

/** Where a titled frame's title may be drawn: its top-left corner, or its
 *  top-right for right-to-left text, so both are kept clear, as deep as
 *  the room `top` the frame leaves above its members (`frameRoom`). */
export function titleCorners(
  frame: Rect,
  title: Size,
  top: number
): [Rect, Rect] {
  const w = Math.min(frame.w, title.w + 2 * FRAME_PADDING);
  const h = top;
  return [
    { x: frame.x, y: frame.y, w, h },
    { x: frame.x + frame.w - w, y: frame.y, w, h },
  ];
}

/** How near a frame's border an edge may run alongside it: the router's
 *  own clearance round what it routes past. */
export const FRAME_CLEARANCE: number = ROUTER_DEFAULTS.margin;

/** What a unit of length run alongside a frame border costs the router on
 *  top of its length, when it is asked to keep off borders: a tenth, enough
 *  to choose between routes that are otherwise alike. A fresh layout tries
 *  it against none, and the editing router uses it wherever frames are
 *  drawn. */
export const FRAME_BORDER_COST = 0.1;

/** Whether the segment from a to b runs along a border of f, nearer than
 *  the clearance, for more than a unit. */
export function besideBorder(a: Point, b: Point, f: Rect): boolean {
  const near = FRAME_CLEARANCE - 0.5;
  for (const [u, v, lo, size] of [
    ['y', 'x', f.y, f.h],
    ['x', 'y', f.x, f.w],
  ] as const) {
    if (Math.abs(a[u] - b[u]) > 0.02) continue;
    const from = Math.max(Math.min(a[v], b[v]), f[v]);
    const to = Math.min(Math.max(a[v], b[v]), f[v] + (v === 'x' ? f.w : f.h));
    if (
      to - from > 1 &&
      (Math.abs(a[u] - lo) < near || Math.abs(a[u] - lo - size) < near)
    )
      return true;
  }
  return false;
}
