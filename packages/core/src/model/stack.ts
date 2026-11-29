/* Which group stacks an element. Layout, the scene's editor, the commands
   that write places and the gestures all ask here, so a member's place is
   layout's by one answer. */

import { backdropIds } from './backdrop';
import { membersOf, seatsMembers } from './region';
import type { DiagramDoc, DiagramGroup, Id } from './types';

const KNOWN = new WeakMap<DiagramDoc, ReadonlyMap<Id, DiagramGroup>>();

const NONE: ReadonlyMap<Id, DiagramGroup> = new Map();

/** Whether `group` is a stack: its `layout` is the `stack` rule. False
 *  for no group.
 *  @internal */
export function isStack(group: DiagramGroup | undefined): boolean {
  return group?.layout?.name === 'stack';
}

/** For each element held directly by a stack, that group.
 *  Backdrops are never members. Read once per document object, which is
 *  never changed in place. */
function stackMembers(doc: DiagramDoc): ReadonlyMap<Id, DiagramGroup> {
  const known = KNOWN.get(doc);
  if (known) return known;
  const stacks = new Map<Id, DiagramGroup>();
  for (const g of doc.groups ?? []) if (isStack(g)) stacks.set(g.id, g);
  let out = NONE;
  if (stacks.size > 0) {
    const members = new Map<Id, DiagramGroup>();
    const backdrops = backdropIds(doc);
    for (const n of doc.nodes) {
      const g = n.group === undefined ? undefined : stacks.get(n.group);
      if (g && !backdrops.has(n.id)) members.set(n.id, g);
    }
    for (const c of doc.groups ?? []) {
      const g = c.group === undefined ? undefined : stacks.get(c.group);
      if (g) members.set(c.id, g);
    }
    out = members;
  }
  KNOWN.set(doc, out);
  return out;
}

/**
 * The stack (a group whose `layout` is the `stack` rule) that directly holds the node or group `id` in
 * `doc`, or undefined when there is none. Such a member's place is the
 * stack's to give: its own `x` and `y` are ignored. A backdrop is never a
 * member.
 */
export function stackOf(doc: DiagramDoc, id: Id): DiagramGroup | undefined {
  return stackMembers(doc).get(id);
}

/**
 * Whether the node or group `id` of `doc` is seated: its place is given by
 * a rule, never its own, so a place it stores is ignored and none is
 * written for it. That is a direct member of a stack (`stackOf`), whose
 * place is the stack's, and a member of a region whose rule seats its
 * members (`seatsMembers`: a mind map topic, a lifeline). A node in a
 * plain frame inside a stack is not seated: it keeps its place and moves
 * with the frame.
 * @internal
 */
export function isSeated(doc: DiagramDoc, id: Id): boolean {
  if (stackOf(doc, id)) return true;
  const plan = membersOf(doc);
  if (plan.regions.length === 0) return false;
  return seatsMembers(plan.at.get(id)?.rule);
}
