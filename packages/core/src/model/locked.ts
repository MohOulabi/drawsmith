/* Who is locked. A lock on a group reaches everything it holds, at any
   depth, so the commands, the gestures, the hooks and the inspector ask
   this one reading, and a member inside a locked frame is refused as a
   locked node is. */

import { regionLines, regionsOf } from './region';
import type { DiagramDoc, Id } from './types';

const KNOWN = new WeakMap<DiagramDoc, ReadonlyMap<Id, Id>>();
const NONE: ReadonlyMap<Id, Id> = new Map();

/**
 * The element whose lock holds element `id` of `doc` still for a person:
 * `id` itself when it is locked, else the nearest group round it that is
 * locked, at any depth. A line is locked only by its own `locked`, or,
 * when a region whose rule places its members draws it (a mind map's
 * branch, a sequence diagram's message), by whatever locks that region. A
 * line between two locked nodes is not locked by them. Undefined when
 * nothing locks it, or when `id` names nothing. Read once per document
 * object, so asking for every element of a large drag costs a lookup.
 */
export function lockedBy(doc: DiagramDoc, id: Id): Id | undefined {
  return locksOf(doc).get(id);
}

/* Every locked element of `doc` with the element that locks it. */
function locksOf(doc: DiagramDoc): ReadonlyMap<Id, Id> {
  const known = KNOWN.get(doc);
  if (known) return known;
  const out = readLocks(doc);
  KNOWN.set(doc, out);
  return out;
}

function readLocks(doc: DiagramDoc): ReadonlyMap<Id, Id> {
  const groups = doc.groups ?? [];
  const anyGroup = groups.some(g => g.locked);
  if (
    !anyGroup &&
    !doc.nodes.some(n => n.locked) &&
    !doc.edges.some(e => e.locked)
  )
    return NONE;
  const out = new Map<Id, Id>();
  const byId = new Map(groups.map(g => [g.id, g]));
  // Each group's answer, worked out once and shared by all it holds;
  // null for a group nothing locks.
  const groupLock = new Map<Id, Id | null>();
  const lockOfGroup = (id: Id): Id | null => {
    const known = groupLock.get(id);
    if (known !== undefined) return known;
    // Set first, so a loop of groups, which a valid document cannot
    // have, ends here.
    groupLock.set(id, null);
    const g = byId.get(id);
    const by = !g
      ? null
      : g.locked
        ? id
        : g.group === undefined
          ? null
          : lockOfGroup(g.group);
    groupLock.set(id, by);
    return by;
  };
  if (anyGroup)
    for (const g of groups) {
      const by = lockOfGroup(g.id);
      if (by !== null) out.set(g.id, by);
    }
  for (const n of doc.nodes) {
    if (n.locked) out.set(n.id, n.id);
    else if (anyGroup && n.group !== undefined) {
      const by = lockOfGroup(n.group);
      if (by !== null) out.set(n.id, by);
    }
  }
  const drawn = anyGroup ? regionLines(doc) : undefined;
  for (const e of doc.edges) {
    if (e.locked) out.set(e.id, e.id);
    else if (drawn?.has(e.id)) {
      const region = regionsOf(doc).at.get(e.id)?.group;
      const by = region ? out.get(region.id) : undefined;
      if (by !== undefined) out.set(e.id, by);
    }
  }
  return out;
}
