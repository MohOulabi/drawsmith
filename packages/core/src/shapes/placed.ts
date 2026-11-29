/* A shape's outline where it is drawn on the page.

   Routing, end clipping, the scene's backdrops and hit testing all read a
   node's outline as polygons in canvas units. They ask here, so the outline
   is flattened and placed by one piece of code and every reader sees the
   same points. A box with an angle gets its outline turned as it is drawn,
   about the box's centre. */

import { type Rotated, rotatedPolygons } from '../geometry/angle';
import type { DiagramNode } from '../model/types';
import { flattenPath, type OutlinePolygon } from './outline';
import type { ShapeDefinition } from './types';

/** Flattened path data by the path data, for readers that place the same
 *  outline many times. */
export type OutlineCache = Map<string, OutlinePolygon[]>;

/**
 * Path data `d`, in a box's own coordinates, flattened to polygons and
 * placed at `box`, turned with it. None when the path cannot be read. With
 * `cache`, each distinct path is flattened once.
 */
export function placedPath(
  d: string,
  box: Rotated,
  cache?: OutlineCache
): OutlinePolygon[] {
  let local = cache?.get(d);
  if (!local) {
    local = flattenPath(d);
    cache?.set(d, local);
  }
  const placed = local.map(poly =>
    poly.map(p => ({ x: p.x + box.x, y: p.y + box.y }))
  );
  return rotatedPolygons(placed, box);
}

/**
 * The outline `def` draws for `node` placed at `box`, as polygons in canvas
 * units, turned as the box is; none when its path cannot be read. A shape that fails to give an
 * outline throws, and the caller decides what stands in for it.
 */
export function placedOutline(
  def: ShapeDefinition,
  node: DiagramNode,
  box: Rotated,
  cache?: OutlineCache
): OutlinePolygon[] {
  return placedPath(def.outline(box.w, box.h, node), box, cache);
}
