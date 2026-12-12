/* Boxes for a document whose visible nodes all have positions, or are
   members of a stack. Nothing is laid out: nodes sit where the document
   says, stacks seat their members, and each frame takes the author's
   bounds or is fitted around its members with room for its title. Edges
   are routed afterwards, over these boxes, by `routing`, which layout
   loads only when it is needed. No layout engine is loaded. */

import { rotatedBounds } from '../geometry/angle';
import type { GroupBox, NodeBox, Rect } from '../geometry/types';
import { isSeated, isStack } from '../model/stack';
import type { DiagramDoc, Id } from '../model/types';
import { frameLeast, frameRoom, type Prepared, turned } from './graph';
import { type LayoutNote, layoutNote } from './notes';
import { seatStacks } from './stacks';

/** Whether every visible node has a position or is seated (`isSeated`):
 *  a member of a stack, or of a region whose rule places its members,
 *  whose place is that rule's to give. */
export function allPlaced(doc: DiagramDoc): boolean {
  return doc.nodes.every(
    n =>
      n.hidden ||
      (n.x !== undefined && n.y !== undefined) ||
      isSeated(doc, n.id)
  );
}

/** Boxes from the positions in the document, before rounding. */
export interface PlacedBoxes {
  /** Every visible node, in document order. */
  nodes: NodeBox[];
  /** The frames that are drawn, in document order. */
  groups: GroupBox[];
  /** Every group with a box, drawn or not, in document order: groups that
   *  are not drawn can still be the end of an edge. */
  ends: GroupBox[];
}

/** Node and frame boxes from the positions in the document. With `seat`,
 *  the document `p` was prepared from, its stacks seat their members. */
export function placeAsGiven(
  p: Prepared,
  notes: LayoutNote[],
  seat?: DiagramDoc
): PlacedBoxes {
  const boxes = new Map<Id, Rect>();
  const nodes: NodeBox[] = [];
  for (const n of p.nodes) {
    const s = p.nodeSize.get(n.id) as { w: number; h: number };
    const box = { x: n.x ?? 0, y: n.y ?? 0, w: s.w, h: s.h };
    boxes.set(n.id, box);
  }
  if (seat) seatStacks(seat, p, boxes);
  for (const n of p.nodes)
    nodes.push(turned(p, { id: n.id, ...(boxes.get(n.id) as Rect) }));
  const groups = fitFrames(p, boxes, notes);
  const ends: GroupBox[] = [];
  for (const g of p.groups) {
    const box = boxes.get(g.id);
    if (box) ends.push({ id: g.id, ...box });
  }
  return { nodes, groups, ends };
}

/**
 * The frame of every group that takes part in layout, given the boxes of
 * the nodes in `boxes`: the group's own bounds when it has all four and
 * does not stack its members (a stack's bounds say only where it stands),
 * or fitted around its members (a turned node by its bounds) with room for
 * its title, a stack in a document read right to left from its right side
 * (`Prepared.fromRight`), as `seatStacks` seats it. Frames are added to
 * `boxes` as they are found. Returns the frames that are drawn, in document
 * order; a drawn group with nothing to fit and no bounds gets a note.
 */
export function fitFrames(
  p: Prepared,
  boxes: Map<Id, Rect>,
  notes: LayoutNote[]
): GroupBox[] {
  const content = new Map<Id, Id[]>();
  const add = (group: Id, id: Id) => {
    const list = content.get(group);
    if (list) list.push(id);
    else content.set(group, [id]);
  };
  for (const [node, group] of p.nodeGroup) add(group, node);
  for (const [group, parent] of p.groupParent) add(parent, group);

  const byId = new Map(p.groups.map(g => [g.id, g]));
  const drawn = (id: Id): Rect | undefined => {
    const box = boxes.get(id);
    const angle = p.angles.get(id);
    return box && angle !== undefined ? rotatedBounds({ ...box, angle }) : box;
  };
  const fitting = new Set<Id>();
  const frame = (id: Id): Rect | undefined => {
    const done = boxes.get(id);
    if (done) return done;
    const g = byId.get(id);
    // A loop in the nesting: a valid document has none.
    if (!g || fitting.has(id)) return undefined;
    fitting.add(id);
    let box: Rect | undefined;
    if (
      g.x !== undefined &&
      g.y !== undefined &&
      g.w !== undefined &&
      g.h !== undefined &&
      !isStack(g)
    )
      box = { x: g.x, y: g.y, w: g.w, h: g.h };
    else {
      // A turned node is held by the box it is drawn in.
      const inner = (content.get(id) ?? [])
        .map(m => drawn(m) ?? frame(m))
        .filter((r): r is Rect => r !== undefined);
      if (inner.length > 0) {
        const title = p.titles.get(id);
        const pad = p.padding.get(id);
        const [t, r, b, l] = frameRoom(title, pad);
        const x0 = Math.min(...inner.map(q => q.x)) - l;
        const y0 = Math.min(...inner.map(q => q.y)) - t;
        const x1 = Math.max(...inner.map(q => q.x + q.w)) + r;
        const y1 = Math.max(...inner.map(q => q.y + q.h)) + b;
        const w = Math.max(x1 - x0, frameLeast(title, pad));
        // A stack read from the right keeps its right side where its
        // members start, and grows to the left for its title.
        box = {
          x: p.fromRight && isStack(g) ? x1 - w : x0,
          y: y0,
          w,
          h: y1 - y0,
        };
      }
    }
    if (box) boxes.set(id, box);
    return box;
  };

  const groups: GroupBox[] = [];
  for (const g of p.groups) {
    const box = frame(g.id);
    if (!box) {
      if (p.drawn.has(g.id))
        notes.push(
          layoutNote(
            'empty-group',
            `Group ${JSON.stringify(g.id)} has no members and no bounds, so it was not drawn.`,
            g.id
          )
        );
      continue;
    }
    if (p.drawn.has(g.id)) groups.push({ id: g.id, ...box });
  }

  return groups;
}
