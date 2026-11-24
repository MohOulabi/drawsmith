// Which frame something let go of over the canvas joins. Moving and
// placing share the one rule, so a node dragged in and a node dragged
// about land in the same frame.

import type { Id, Point } from '@drawsmith/core';
import { holds } from '@drawsmith/core/edit';
import type { Picture } from '../picture';

/** The innermost of the drawn frames `targets` under `p`: the most deeply
 *  nested, then the smallest. `depth` says how deep each is nested. */
export function frameUnder(
  picture: Picture,
  targets: Iterable<Id>,
  depth: ReadonlyMap<Id, number>,
  p: Point
): Id | undefined {
  let best: Id | undefined;
  let rank: [number, number] = [-1, 0];
  for (const id of targets) {
    const b = picture.box(id);
    if (!b || !holds(b, p)) continue;
    // Deepest first, then smallest.
    const r: [number, number] = [depth.get(id) ?? 0, -b.w * b.h];
    if (r[0] > rank[0] || (r[0] === rank[0] && r[1] > rank[1])) {
      best = id;
      rank = r;
    }
  }
  return best;
}
