// The arrow keys on a sequence diagram, whose places are its layout's:
// with one message selected, Up and Down move it a place earlier or later
// in time (`moveMessage`), Left and Right move its arrowhead's end to the
// next lifeline that way as drawn, and Shift with Left or Right moves the
// end it starts from (`reconnect`); with one lifeline selected, Left and
// Right move it a place along the lifelines as they are drawn
// (`moveLifeline`). This is the way the arrows give a member of a stack
// another turn.

import type { DiagramDoc, Id, Point } from '@drawsmith/core';
import {
  lookup,
  type MoveLifelineArgs,
  type MoveMessageArgs,
  moveLifeline,
  moveMessage,
  type ReconnectArgs,
  reconnect,
  sequenceOf,
} from '@drawsmith/core/edit';

/** What an arrow key does to the selection in a sequence diagram, or null
 *  when the selection is not one message or one lifeline, or the key
 *  does not go its way. An arrow moves by one unit and Shift with it by
 *  more, which on a message picks the end it starts from. */
export function sequenceStep(
  doc: DiagramDoc,
  selection: readonly Id[],
  by: Point
):
  | { command: typeof moveMessage; args: MoveMessageArgs }
  | { command: typeof moveLifeline; args: MoveLifelineArgs }
  | { command: typeof reconnect; args: ReconnectArgs }
  | null {
  if (selection.length !== 1) return null;
  const id = selection[0] as Id;
  const found = lookup(doc, id);
  const seq = found ? sequenceOf(doc, id) : undefined;
  if (!found || !seq) return null;
  const direction =
    seq.region === null
      ? doc.direction
      : doc.groups?.find(g => g.id === seq.region)?.layout?.direction;
  if (found.kind === 'edge' && found.el.variant === 'message' && by.x !== 0) {
    const end = Math.abs(by.x) > 1 ? 'from' : 'to';
    const at = seq.lifelines.findIndex(n => n.id === found.el[end]);
    const step = Math.sign(by.x) * (direction === 'RL' ? -1 : 1);
    const target = seq.lifelines[at + step];
    if (at < 0 || !target) return null;
    return { command: reconnect, args: { id, end, target: target.id } };
  }
  if (found.kind === 'edge' && found.el.variant === 'message') {
    if (by.y === 0) return null;
    const at = seq.messages.findIndex(e => e.id === id);
    if (at < 0) return null;
    return {
      command: moveMessage,
      args: { id, index: Math.max(0, at + Math.sign(by.y)) },
    };
  }
  if (found.kind === 'node' && found.el.shape === 'lifeline') {
    if (by.x === 0) return null;
    const at = seq.lifelines.findIndex(n => n.id === id);
    if (at < 0) return null;
    const step = Math.sign(by.x) * (direction === 'RL' ? -1 : 1);
    return {
      command: moveLifeline,
      args: { id, index: Math.max(0, at + step) },
    };
  }
  return null;
}
