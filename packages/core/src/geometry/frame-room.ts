/* The room a frame leaves round its members, with a group's own
   `style.padding` over the theme's, and either over the default room.
   Layout, the stacks, the layout keeper, routing's title corners, tidying
   and the editor's fitting all ask here, so a frame is fitted the same
   wherever it is fitted. */

import type { DiagramGroup, Id, Padding } from '../model/types';
import {
  FRAME_PADDING,
  FRAME_TITLE_GAP,
  frameInsets,
  frameMinWidth,
} from '../routing/frames';
import type { Size, Sizes } from './types';

/**
 * The room a frame leaves round its members, `[top, right, bottom,
 * left]`: the default room (`frameInsets`) where the group gives no
 * padding, else its padding on each side it names, the top being the room
 * below the title when it has one.
 * @internal
 */
export function frameRoom(
  title: Size | undefined,
  padding: number | Padding | undefined
): [number, number, number, number] {
  if (padding === undefined) return frameInsets(title);
  const side = (k: keyof Padding, given: number): number =>
    typeof padding === 'number' ? padding : (padding[k] ?? given);
  const top = title
    ? FRAME_TITLE_GAP + title.h + side('t', FRAME_TITLE_GAP)
    : side('t', FRAME_PADDING);
  return [
    top,
    side('r', FRAME_PADDING),
    side('b', FRAME_PADDING),
    side('l', FRAME_PADDING),
  ];
}

/**
 * The smallest width a frame may have: room for its title where it has
 * one (`frameMinWidth`), and never less than its padding either side.
 * @internal
 */
export function frameLeast(
  title: Size | undefined,
  padding: number | Padding | undefined
): number {
  if (padding === undefined) return frameMinWidth(title);
  const [, r, , l] = frameRoom(title, padding);
  return title ? Math.max(frameMinWidth(title), l + r) : l + r;
}

/**
 * The padding each of `groups` is fitted with: its own `style.padding`,
 * else `fallback` (the theme's, as `Sizes.framePadding` carries it). A
 * group with neither is left out, and gets the default room.
 * @internal
 */
export function framePaddings(
  groups: readonly DiagramGroup[],
  fallback: number | Padding | undefined
): Map<Id, number | Padding> {
  const out = new Map<Id, number | Padding>();
  for (const g of groups) {
    const pad = g.style?.padding ?? fallback;
    if (pad !== undefined) out.set(g.id, pad);
  }
  return out;
}

/**
 * `Sizes.framePadding` alone, to carry into sizes cut from `sizes`: empty
 * when the theme gives none, so those sizes stay as they were.
 * @internal
 */
export function framePaddingOf(
  sizes: Pick<Sizes, 'framePadding'>
): Pick<Sizes, 'framePadding'> {
  return sizes.framePadding === undefined
    ? {}
    : { framePadding: sizes.framePadding };
}
