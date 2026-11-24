import type { DiagramNode } from '../model/types';
import type { ShapeDefinition } from './types';

/** What a shape draws of a node's look, so an interface offers a setting
 *  only where it shows. */
export interface ShapeDraws {
  /** The node's fill: its outline is painted as a body, or a part is. */
  readonly fill: boolean;
  /** The node's stroke colour and width: its outline or any part is
   *  drawn. */
  readonly outline: boolean;
  /** A corner the node's `style.radius` rounds (`ShapeDefinition.radius`). */
  readonly radius: boolean;
  /** The node's icon with its label (`ShapeDefinition.icon` is not
   *  false). */
  readonly icon: boolean;
}

/**
 * What `definition` draws of a node's look, read from what the definition
 * says of itself: how its outline and its parts are painted, `radius` and
 * `icon`. A host's shape answers the same way a built-in does, so a panel
 * asks here before it offers a fill, an outline, a corner radius or an
 * icon. A shape whose parts cannot be read is taken to draw them.
 */
export function shapeDraws(definition: ShapeDefinition): ShapeDraws {
  const paint = definition.outlinePaint ?? 'body';
  let parts: readonly { type: string; paint?: string }[] = [];
  try {
    parts =
      definition.parts?.(definition.size.w, definition.size.h, {
        id: '',
        shape: definition.name,
      } as DiagramNode) ?? [];
  } catch {
    parts = [{ type: 'path', paint: 'body' }];
  }
  return {
    fill: paint === 'body' || parts.some(p => p.paint === 'body'),
    outline: paint !== 'none' || parts.length > 0,
    radius: definition.radius === true,
    icon: definition.icon !== false,
  };
}
