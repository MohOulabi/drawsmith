/* How a node's content is mirrored.

   A flip mirrors a node's content about the centre of its box, before any
   turn: across (`flipX`, left to right) and down (`flipY`, top to bottom).
   The box itself maps onto itself, so a flip changes neither the box nor
   its bounds, and every function that reads a box (`toPage`, `toOwn`,
   `rotatedBounds`, `withBounds`, resizing) knows nothing of flips. Only
   what is placed inside the box is mirrored: the outline, a host shape's
   parts, named ports, the sides and places lines name, a self loop and
   the label box. Those are placed with `contentToPage`, and read back
   with `pageToContent`. */

import type { Point, Side } from '../model/types';
import { type Rotated, toOwn, toPage } from './angle';
import type { Rect } from './types';

/** Which ways a node's content is mirrored: a node, a `NodeBox`, or any
 *  record that carries the two fields. Absent or false: not mirrored that
 *  way. @internal */
export interface Flips {
  readonly flipX?: boolean;
  readonly flipY?: boolean;
}

/** Whether `f` mirrors anything. @internal */
export function isFlipped(f: Flips | undefined): boolean {
  return f?.flipX === true || f?.flipY === true;
}

/** Just the flips `f` sets, as fields to spread onto a box: `{}` when it
 *  sets none. @internal */
export function flipFields(f: Flips | undefined): {
  flipX?: true;
  flipY?: true;
} {
  return {
    ...(f?.flipX === true ? { flipX: true as const } : {}),
    ...(f?.flipY === true ? { flipY: true as const } : {}),
  };
}

/** Whether two records mirror the same ways. @internal */
export function sameFlips(a: Flips | undefined, b: Flips | undefined): boolean {
  return (
    (a?.flipX === true) === (b?.flipX === true) &&
    (a?.flipY === true) === (b?.flipY === true)
  );
}

/** `p`, a point of the box `r` as its content is drawn unmirrored, where
 *  the mirror puts it, still in the box's own frame. Its own inverse. */
export function mirrorPoint(r: Rect, f: Flips | undefined, p: Point): Point {
  return {
    x: f?.flipX === true ? 2 * r.x + r.w - p.x : p.x,
    y: f?.flipY === true ? 2 * r.y + r.h - p.y : p.y,
  };
}

/** `r`, a rectangle inside a box `w` by `h` with its corner at the origin,
 *  mirrored about the box's centre as a rectangle: the box a label is laid
 *  out in on a flipped node, its words still read as ever. Its own
 *  inverse. @internal */
export function mirrorRect<T extends Rect>(
  r: T,
  w: number,
  h: number,
  f: Flips | undefined
): T {
  if (!isFlipped(f)) return r;
  return {
    ...r,
    x: f?.flipX === true ? w - r.x - r.w : r.x,
    y: f?.flipY === true ? h - r.y - r.h : r.y,
  };
}

/** `v`, a direction in the content's frame, as a direction in the box's
 *  own frame: mirrored. Its own inverse. @internal */
export function mirrorWay(f: Flips | undefined, v: Point): Point {
  return {
    x: f?.flipX === true ? -v.x : v.x,
    y: f?.flipY === true ? -v.y : v.y,
  };
}

/** `side` of the content, as the side of the box it is drawn on: left and
 *  right swap on a flip across, top and bottom on a flip down. Its own
 *  inverse. @internal */
export function mirrorSide(side: Side, f: Flips | undefined): Side {
  if (f?.flipX === true) {
    if (side === 'left') return 'right';
    if (side === 'right') return 'left';
  }
  if (f?.flipY === true) {
    if (side === 'top') return 'bottom';
    if (side === 'bottom') return 'top';
  }
  return side;
}

/** A place along `side` of the content (0 at the side's start, the left
 *  or top end) as the place along the side it is drawn on. Its own
 *  inverse. @internal */
export function mirrorAt(side: Side, at: number, f: Flips | undefined): number {
  const across = side === 'top' || side === 'bottom';
  return (across ? f?.flipX : f?.flipY) === true ? 1 - at : at;
}

/** `p`, a point of the content of `box` as drawn unmirrored and unturned,
 *  where it is drawn on the page: mirrored about the box's centre, then
 *  turned. @internal */
export function contentToPage(
  box: Rotated,
  f: Flips | undefined,
  p: Point
): Point {
  return toPage(box, mirrorPoint(box, f, p));
}

/** `p`, a point on the page, in the content's own frame: the inverse of
 *  `contentToPage`. @internal */
export function pageToContent(
  box: Rotated,
  f: Flips | undefined,
  p: Point
): Point {
  return mirrorPoint(box, f, toOwn(box, p));
}
