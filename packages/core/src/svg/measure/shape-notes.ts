import type { DiagramNode, Id } from '../../model/types';
import type { ShapeRegistry } from '../../shapes/registry';
import { idList } from './icon-notes';
import type { MeasureNote } from './not-drawn';

/**
 * A `shape-not-drawn` note for each `custom:<name>` shape that `nodes` use
 * and `shapes` has no definition for, in the order first met, with the
 * first node that names it as `id`. Such a node is drawn as a rectangle,
 * which looks like a node that asked for one, so without the note nothing
 * says a definition was not given or a name is misspelt.
 */
export function shapeNotes(
  nodes: readonly DiagramNode[],
  shapes: ShapeRegistry
): MeasureNote[] {
  const missing = new Map<string, Id[]>();
  for (const node of nodes) {
    const name = node.shape;
    if (!name?.startsWith('custom:') || shapes.has(name)) continue;
    const ids = missing.get(name) ?? [];
    ids.push(node.id);
    missing.set(name, ids);
  }
  const notes: MeasureNote[] = [];
  for (const [name, ids] of missing)
    notes.push({
      code: 'shape-not-drawn',
      severity: 'warning',
      message: `No shape definition was given for "${name}" (${idList(ids)}), so its nodes are drawn as rectangles.`,
      id: ids[0] as Id,
    });
  return notes;
}
