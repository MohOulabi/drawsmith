import { normalAngle } from '../../geometry/angle';
import { placesOwnNodes } from '../../model/angle';
import type { DiagramDoc, DiagramNode, Id } from '../../model/types';
import { idList } from './icon-notes';
import type { MeasureNote } from './not-drawn';

/**
 * The `angle-not-drawn` notes for the turned nodes among `shown` (the
 * visible nodes of `doc`, which names its layout) that are drawn
 * unturned: one for the document when it places its own nodes (a
 * sequence diagram, a radial layout), with the first such node as
 * `id`, and otherwise one for each fork or join bar. A member of a stack
 * gets none: its angle is kept and comes back when it leaves the stack,
 * as its place does.
 */
export function angleNotes(
  doc: DiagramDoc,
  shown: readonly DiagramNode[]
): MeasureNote[] {
  const turned = shown.filter(
    n => n.angle !== undefined && normalAngle(n.angle) !== 0
  );
  if (turned.length === 0) return [];
  if (placesOwnNodes(doc)) {
    const ids: Id[] = turned.map(n => n.id);
    return [
      {
        code: 'angle-not-drawn',
        message: `This diagram places its own nodes, so they are drawn unturned (${idList(ids)}).`,
        id: ids[0] as Id,
      },
    ];
  }
  return turned
    .filter(n => n.shape === 'bar')
    .map(n => ({
      code: 'angle-not-drawn',
      message: `A fork or join bar is drawn unturned, so the angle on ${n.id} is not drawn.`,
      id: n.id,
    }));
}
