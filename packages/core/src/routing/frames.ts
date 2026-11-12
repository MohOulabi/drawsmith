/* How a frame leaves room for its members and its title. Layout uses it to
   fit frames, and label placement to keep labels off the corners where a
   frame's title is drawn, so both live here where each can reach them. */

import type { Rect, Size } from '../geometry/types';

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
 *  top-right for right-to-left text, so both are kept clear. */
export function titleCorners(frame: Rect, title: Size): [Rect, Rect] {
  const w = Math.min(frame.w, title.w + 2 * FRAME_PADDING);
  const h = frameInsets(title)[0];
  return [
    { x: frame.x, y: frame.y, w, h },
    { x: frame.x + frame.w - w, y: frame.y, w, h },
  ];
}
