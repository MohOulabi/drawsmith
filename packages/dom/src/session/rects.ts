// Sums over boxes the editor needs beyond core's (`boundsOf`, `unionAll`,
// `holds`, `contains`, `grow` and `centre` in `@drawsmith/core/edit`),
// written once on top of them.

import type { Point, Rect } from '@drawsmith/core';
import { boundsOf, unionAll } from '@drawsmith/core/edit';

/** Whether `p` is on `r` or within `pad` of it. */
export function holdsNear(r: Rect, p: Point, pad: number): boolean {
  return (
    p.x >= r.x - pad &&
    p.x <= r.x + r.w + pad &&
    p.y >= r.y - pad &&
    p.y <= r.y + r.h + pad
  );
}

/** The box round `points`, or null when there are none. @internal */
export function pointsBox(points: readonly Point[]): Rect | null {
  return points.length > 0 ? boundsOf(points) : null;
}

/** The box round `boxes`, or null when there are none. @internal */
export function boxesBox(boxes: readonly Rect[]): Rect | null {
  return boxes.length > 0 ? unionAll(boxes) : null;
}
