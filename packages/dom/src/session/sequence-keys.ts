// The arrow keys on a sequence diagram, whose places are its layout's:
// with one message selected, Up and Down move it a place earlier or later
// in time (`moveMessage`), Left and Right move its arrowhead's end to the
// next lifeline that way as drawn, and Shift with Left or Right moves the
// end it starts from (`reconnect`); with one lifeline selected, Left and
// Right move it a place along the lifelines as they are drawn
// (`moveLifeline`). This is the way the arrows give a member of a stack
// another turn. The chord that grows a node (`resizeBy`) makes a selected
// lifeline's tail longer with Down and shorter with Up, stopping at the
// last thing on it, and its header wider with Right and narrower with
// Left (`resize`).

import type { DiagramDoc, DiagramNode, Id, Point } from '@drawsmith/core';
import {
  lookup,
  type MoveLifelineArgs,
  type MoveMessageArgs,
  moveLifeline,
  moveMessage,
  type ReconnectArgs,
  type ResizeArgs,
  reconnect,
  sequenceOf,
  sequenceSnap,
} from '@drawsmith/core/edit';
import { drawnOn, tailOf } from './gestures/tail';
import type { Picture } from './picture';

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

/** What the grow chord does to the one selected lifeline of a sequence
 *  diagram, `by` in canvas units: down makes its tail longer and up
 *  shorter, never past the last thing on it; right makes its header wider
 *  and left narrower, never narrower than `least` gives for a width. Null
 *  when the selection is not one lifeline, or nothing changes. */
export function sequenceResize(
  picture: Picture | null,
  doc: DiagramDoc,
  selection: readonly Id[],
  by: Point,
  least: (node: DiagramNode, w: number) => { w: number; h: number }
): ResizeArgs | null {
  const t = tailOf(picture, doc, selection);
  if (!t || !picture) return null;
  // The document's own numbers first: a run of presses is faster than
  // the drawing.
  const node = lookup(doc, t.id)?.el as DiagramNode;
  if (by.y !== 0) {
    const was = node.stem ?? t.length;
    const { length } = sequenceSnap(
      doc,
      { kind: 'tail', id: t.id, length: was + by.y },
      drawnOn(picture, doc, t.id)
    );
    return length === was ? null : { id: t.id, stem: length };
  }
  const w0 = node.w ?? t.head.w;
  const h0 = node.h ?? t.head.h;
  const low = least(node, w0 + by.x);
  const w = Math.max(Math.ceil(low.w), w0 + by.x);
  if (by.x === 0 || w === w0) return null;
  return { id: t.id, box: { ...t.head, w, h: Math.max(h0, Math.ceil(low.h)) } };
}
