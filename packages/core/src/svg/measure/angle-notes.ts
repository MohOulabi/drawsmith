import { normalAngle } from '../../geometry/angle';
import {
  type FlipShapes,
  flipOf,
  mayTurn,
  placesOwnNodes,
} from '../../model/angle';
import { stackOf } from '../../model/stack';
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
        severity: 'warning',
        message: `This diagram places its own nodes, so they are drawn unturned (${idList(ids)}).`,
        id: ids[0] as Id,
      },
    ];
  }
  return turned
    .filter(n => n.shape === 'bar')
    .map(n => ({
      code: 'angle-not-drawn',
      severity: 'warning',
      message: `A fork or join bar is drawn unturned, so the angle on ${n.id} is not drawn.`,
      id: n.id,
    }));
}

/**
 * The `flip-not-drawn` notes for the mirrored nodes among `shown` (the
 * visible nodes of `doc`) that are drawn unmirrored: one for the document
 * when it places its own nodes, with the first such node as `id`, and
 * otherwise one for each fork or join bar and each node a mirror would
 * show nothing of (words alone, an icon, a box with compartments, a shape
 * whose definition in `shapes` says `flips: false`). A member of a stack
 * gets none, as with an angle.
 */
export function flipNotes(
  doc: DiagramDoc,
  shown: readonly DiagramNode[],
  shapes: FlipShapes
): MeasureNote[] {
  const flipped = shown.filter(n => n.flipX === true || n.flipY === true);
  if (flipped.length === 0) return [];
  if (placesOwnNodes(doc)) {
    const ids: Id[] = flipped.map(n => n.id);
    return [
      {
        code: 'flip-not-drawn',
        severity: 'warning',
        message: `This diagram places its own nodes, so they are drawn unmirrored (${idList(ids)}).`,
        id: ids[0] as Id,
      },
    ];
  }
  const out: MeasureNote[] = [];
  for (const n of flipped) {
    if (stackOf(doc, n.id) !== undefined) continue;
    if (n.shape === 'bar')
      out.push({
        code: 'flip-not-drawn',
        severity: 'warning',
        message: `A fork or join bar is drawn unmirrored, so the flip on ${n.id} is not drawn.`,
        id: n.id,
      });
    // A member of a region whose rule places it is left to that rule, as
    // its angle is.
    else if (mayTurn(doc, n) && flipOf(doc, n, undefined, shapes) === undefined)
      out.push({
        code: 'flip-not-drawn',
        severity: 'warning',
        message: `A mirror would show nothing of ${n.id}, so its flip is not drawn.`,
        id: n.id,
      });
  }
  return out;
}
