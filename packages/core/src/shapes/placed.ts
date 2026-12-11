/* A shape's outline where it is drawn on the page.

   Routing, end clipping, the scene's backdrops and hit testing all read a
   node's outline as polygons in canvas units. They ask here, so the outline
   is flattened and placed by one piece of code and every reader sees the
   same points. A box with an angle gets its outline turned as it is drawn,
   about the box's centre, and a box with flips (a `NodeBox` of a flipped
   node) gets it mirrored about that centre first. */

import { type Rotated, rotatedPolygons } from '../geometry/angle';
import { type Flips, isFlipped, mirrorPoint } from '../geometry/flip';
import type { DiagramNode } from '../model/types';
import { flattenPath, type OutlinePolygon } from './outline';
import type { ShapeDefinition } from './types';

/** Flattened path data by the path data, for readers that place the same
 *  outline many times. */
export type OutlineCache = Map<string, OutlinePolygon[]>;

/**
 * Path data `d`, in a box's own coordinates, flattened to polygons and
 * placed at `box`, mirrored as its flips say and turned with it. None when
 * the path cannot be read. With `cache`, each distinct path is flattened
 * once.
 */
export function placedPath(
  d: string,
  box: Rotated & Flips,
  cache?: OutlineCache
): OutlinePolygon[] {
  let local = cache?.get(d);
  if (!local) {
    local = flattenPath(d);
    cache?.set(d, local);
  }
  const flipped = isFlipped(box);
  const placed = local.map(poly =>
    poly.map(p => {
      const at = { x: p.x + box.x, y: p.y + box.y };
      return flipped ? mirrorPoint(box, box, at) : at;
    })
  );
  return rotatedPolygons(placed, box);
}

/**
 * The outline `def` draws for `node` placed at `box`, as polygons in canvas
 * units, mirrored and turned as the box is; none when its path cannot be
 * read. A shape that fails to give an outline throws, and the caller
 * decides what stands in for it.
 */
export function placedOutline(
  def: ShapeDefinition,
  node: DiagramNode,
  box: Rotated & Flips,
  cache?: OutlineCache
): OutlinePolygon[] {
  return placedPath(def.outline(box.w, box.h, node), box, cache);
}
