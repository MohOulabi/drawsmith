import { rotatedPolygons } from '../../geometry/angle';
import { flattenPath } from '../../shapes/outline';
import { fmt } from '../format';
import type { SceneRotation } from '../scene/types';
import { itemRotation } from './item';

/**
 * Path data `d` as drawn under the turn `rotation`, for a reader that
 * merges the paths of many items into one and so cannot give each its own
 * group: curves and arcs are flattened into short lines, as an outline is
 * (to 0.1 of a unit), each point turned about the rotation's point, and
 * written back to 0.01 of a unit, each subpath closed where `d` closed it.
 * `d` as it is when the rotation is no turn.
 * @internal
 */
export function rotatedPath(d: string, rotation: SceneRotation): string {
  if (itemRotation({ rotation }) === undefined) return d;
  const closed: boolean[] = [];
  const polys = rotatedPolygons(flattenPath(d, closed), {
    x: rotation.x,
    y: rotation.y,
    w: 0,
    h: 0,
    angle: rotation.angle,
  });
  let out = '';
  polys.forEach((poly, i) => {
    poly.forEach((p, k) => {
      out += `${k === 0 ? 'M' : 'L'}${fmt(p.x)} ${fmt(p.y)}`;
    });
    if (closed[i]) out += 'Z';
  });
  return out;
}
