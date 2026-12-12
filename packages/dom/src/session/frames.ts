// Group frames while things move. Layout fits a frame round its members
// with room for its title; a drag moves members a frame at a time, so the
// frames that hold them are fitted again here, by the same rule, without
// laying anything out.

import type { DiagramDoc, Id, Padding, Rect, Size } from '@drawsmith/core';
import { seatsMembers, stackOf } from '@drawsmith/core/document';
import { frameLeast, frameRoom } from '@drawsmith/core/layout';
import { rotatedBounds, round2 } from '@drawsmith/core/svg';

/** Which group holds what, read once per document. */
export interface FrameTree {
  /** The group each node or group sits in directly. */
  parent: ReadonlyMap<Id, Id>;
  /** The nodes and groups each group holds directly; for a group with
   *  `stack`, only its members, so a backdrop in it takes no part in its
   *  frame, as when layout seats it. */
  members: ReadonlyMap<Id, readonly Id[]>;
  /** Groups whose author gave the frame its bounds. */
  bounded: ReadonlySet<Id>;
  /** The title size of each group that has one. */
  titles: ReadonlyMap<Id, Size>;
  /** The padding of each group that gives its own (`style.padding`), or
   *  the theme's for every group when it gives one. */
  padding: ReadonlyMap<Id, number | Padding>;
  /** The stacks fitted from their right side, as layout seats them in a
   *  document that reads right to left: a frame wider than what it holds
   *  grows to the left. Empty when the document reads left to right. */
  fromRight: ReadonlySet<Id>;
}

/** Reads the nesting of `doc` and the title sizes from its measured
 *  sizes, with the theme's padding for frames (`Sizes.framePadding`)
 *  where a group gives none of its own. */
export function frameTree(
  doc: DiagramDoc,
  titles: readonly (Size & { id: Id })[],
  framePadding?: number | Padding
): FrameTree {
  const parent = new Map<Id, Id>();
  const members = new Map<Id, Id[]>();
  const stacks = new Set<Id>();
  const padding = new Map<Id, number | Padding>();
  for (const g of doc.groups ?? []) {
    if (g.layout?.name === 'stack') stacks.add(g.id);
    const pad = g.style?.padding ?? framePadding;
    if (pad !== undefined) padding.set(g.id, pad);
  }
  const add = (group: Id | undefined, id: Id) => {
    if (group === undefined) return;
    parent.set(id, group);
    if (stacks.has(group) && !stackOf(doc, id)) return;
    const list = members.get(group);
    if (list) list.push(id);
    else members.set(group, [id]);
  };
  for (const g of doc.groups ?? []) add(g.group, g.id);
  for (const n of doc.nodes) add(n.group, n.id);
  return {
    parent,
    members,
    bounded: boundedFrames(doc),
    titles: new Map(titles.map(t => [t.id, { w: t.w, h: t.h }])),
    padding,
    fromRight: doc.direction === 'RL' ? stacks : new Set(),
  };
}

/** The groups of `doc` whose frame has bounds of its own. A group with
 *  `stack` is never one: its bounds say only where it stands, and its
 *  frame is fitted round its seated members. Nor is a region whose rule
 *  places its members: its `x` and `y` are where its rule's frame starts,
 *  and its box is the one its rule draws. */
export function boundedFrames(doc: DiagramDoc): Set<Id> {
  const bounded = new Set<Id>();
  for (const g of doc.groups ?? [])
    if (
      g.x !== undefined &&
      g.y !== undefined &&
      g.w !== undefined &&
      g.h !== undefined &&
      g.layout?.name !== 'stack' &&
      !seatsMembers(g.layout?.name)
    )
      bounded.add(g.id);
  return bounded;
}

/** The groups holding `id`, innermost first. */
export function groupsAround(tree: FrameTree, id: Id): Id[] {
  const out: Id[] = [];
  for (let g = tree.parent.get(id); g !== undefined; g = tree.parent.get(g)) {
    // A valid document has no nesting loop; this only stops a bad one.
    if (out.includes(g)) break;
    out.push(g);
  }
  return out;
}

/**
 * The frame of a group fitted round its members as they are in `boxes`,
 * as layout fits it: the members' bounds (a turned node's, the box it is
 * drawn in), the padding and title room
 * round them, and at least wide enough for the title, a stack in
 * `fromRight` growing to the left for it. Undefined when it
 * holds nothing that has a box.
 */
export function fitFrame(
  tree: FrameTree,
  id: Id,
  boxes: ReadonlyMap<Id, Rect>
): Rect | undefined {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const m of tree.members.get(id) ?? []) {
    const given = boxes.get(m);
    if (!given) continue;
    const b = rotatedBounds(given);
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  if (!Number.isFinite(x0)) return undefined;
  const title = tree.titles.get(id);
  const pad = tree.padding.get(id);
  const [t, r, b, l] = frameRoom(title, pad);
  const w = Math.max(x1 + r - (x0 - l), frameLeast(title, pad));
  const x = tree.fromRight.has(id) ? x1 + r - w : x0 - l;
  const y = y0 - t;
  return {
    x: round2(x),
    y: round2(y),
    w: round2(w),
    h: round2(y1 + b - y),
  };
}

/** The groups round the elements in `moved`, deepest first, so a frame is
 *  fitted after every frame it holds. */
export function framesToFit(tree: FrameTree, moved: Iterable<Id>): Id[] {
  const depth = new Map<Id, number>();
  for (const id of moved) {
    const around = groupsAround(tree, id);
    around.forEach((g, i) => {
      // The outermost group is at depth 0.
      depth.set(g, around.length - 1 - i);
    });
  }
  return [...depth.keys()].sort(
    (a, b) => (depth.get(b) ?? 0) - (depth.get(a) ?? 0)
  );
}
