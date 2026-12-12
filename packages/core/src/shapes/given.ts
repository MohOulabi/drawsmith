/* Shapes as the drawing steps take them: a registry, or a host's plain
   list of definitions. Only the steps import this, so the main entry
   stays as it was. */

import { type ShapeRegistry, shapeRegistry } from './registry';
import type { ShapeDefinition } from './types';

/** The registry for `shapes` given to a drawing step: a registry as it
 *  is, a list made into one by `shapeRegistry` (once per array), nothing
 *  the built-ins'. Throws as `shapeRegistry` does for a list that cannot
 *  be used. */
export function registryOf(
  shapes: ShapeRegistry | readonly ShapeDefinition[] | undefined
): ShapeRegistry {
  return shapes === undefined || Array.isArray(shapes)
    ? shapeRegistry(shapes as readonly ShapeDefinition[] | undefined)
    : (shapes as ShapeRegistry);
}
