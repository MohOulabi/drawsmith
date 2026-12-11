/* Boxes for a graph document where some visible nodes have a place and
   some do not. Nodes with a position in the document never move; nodes
   with a place from an earlier layout keep it unless they must make room;
   the rest are placed beside their neighbours by the layout keeper in
   `packages/core/src/arrange`. Frames are fitted round their members and
   pushed apart when they would overlap. No layout engine is loaded.

   This file is its own entry, `@drawsmith/core/internal/layout/arranged`, which
   layout-doc.ts loads on demand, so a page that only lays documents out
   afresh or draws positions as given never loads the keeper. Its
   functions are for layout, not hosts, so they are tagged @internal and
   left out of the declaration files. */

import { type ArrangeBox, type ArrangeFrame, arrange } from '../arrange';
import { rotatedBounds } from '../geometry/angle';
import { bendsAfter, keptBends, type MovedBox } from '../geometry/bends';
import type {
  EdgePath,
  GroupBox,
  NodeBox,
  Rect,
  Sizes,
} from '../geometry/types';
import type { DiagramDoc, Id } from '../model/types';
import type { ShapeRegistry } from '../shapes/registry';
import { finish } from './finish';
import { frameLeast, frameRoom, type Prepared, prepare, turned } from './graph';
import type { LayoutDocOptions, LayoutDocResult } from './layout-doc';
import { type LayoutNote, layoutNote } from './notes';
import type { PlacedBoxes } from './positioned';

/** The room the keeper leaves between boxes, and between a new node and
 *  the nodes it follows; the same as the layered layout's. */
const GAP = 40;
const RANK_GAP = 56;

/** Which nodes the keeper gave a place to and which it moved. */
export interface Arranged {
  /** Nodes that had no place and were given one, in document order. */
  placed: Id[];
  /** Nodes that had a place from an earlier layout and were moved to make
   *  room, in document order. Nodes with a position in the document never
   *  move. */
  moved: Id[];
}

/**
 * Node and frame boxes for a document laid out by the keeper. A node with
 * a position in the document is pinned there, unless `mayMove` holds it,
 * when it starts there as one in `earlier` does; one in `earlier` (boxes from
 * an earlier layout of this diagram) starts where it was and makes room if
 * it grew; any other node is new. Also gives the document to route, with
 * the waypoints dropped from edges with an end it placed, and from edges
 * with an end it moved those `keptBends` no longer keeps.
 * @internal
 */
export function placeKept(
  doc: DiagramDoc,
  p: Prepared,
  earlier: ReadonlyMap<Id, Rect>,
  notes: LayoutNote[],
  mayMove: ReadonlySet<Id> = new Set()
): PlacedBoxes & Arranged & { doc: DiagramDoc } {
  const filled = filledIn(p, earlier, mayMove);
  /* A turned node takes the room of its bounds, the box round it as drawn:
     the keeper is given that box, and the node's own box is put back in
     the middle of where it lands. `start` is where each node's room was,
     with its own box there, so a room the keeper leaves where it was gives
     back the own box exactly. */
  const start = new Map<Id, { room: Rect; own: Rect }>();
  const roomOf = (id: Id, own: Rect): Rect => {
    const angle = p.angles.get(id);
    if (angle === undefined) return own;
    const room = rotatedBounds({ ...own, angle });
    start.set(id, { room, own });
    return room;
  };
  const earlierRooms = new Map<Id, Rect>();
  for (const [id, b] of earlier) {
    const s = p.nodeSize.get(id);
    earlierRooms.set(
      id,
      p.angles.has(id) && s ? roomOf(id, { x: b.x, y: b.y, ...s }) : b
    );
  }
  /* `self`: a box filled in moves itself and the others hold still. */
  const boxesFor = (self: boolean): ArrangeBox[] =>
    p.nodes.map(n => {
      const own = p.nodeSize.get(n.id) as { w: number; h: number };
      const angle = p.angles.get(n.id);
      const s =
        angle === undefined
          ? own
          : rotatedBounds({ x: 0, y: 0, ...own, angle });
      const frame = p.nodeGroup.get(n.id);
      const box: ArrangeBox = { id: n.id, w: s.w, h: s.h };
      if (frame !== undefined) box.frame = frame;
      const was = earlierRooms.get(n.id);
      if (n.x !== undefined && n.y !== undefined && !mayMove.has(n.id)) {
        const room = roomOf(n.id, { x: n.x, y: n.y, ...own });
        box.x = room.x;
        box.y = room.y;
        box.pinned = true;
      } else if (was) {
        box.x = was.x;
        box.y = was.y;
        if (!self) box.was = { w: was.w, h: was.h };
        else if (!filled.has(n.id)) box.pinned = true;
      }
      return box;
    });
  const frames: ArrangeFrame[] = p.groups.map(g => {
    const title = p.titles.get(g.id);
    const pad = p.padding.get(g.id);
    const f: ArrangeFrame = {
      id: g.id,
      pad: frameRoom(title, pad),
      minW: frameLeast(title, pad),
    };
    const parent = p.groupParent.get(g.id);
    if (parent !== undefined) f.frame = parent;
    if (
      g.x !== undefined &&
      g.y !== undefined &&
      g.w !== undefined &&
      g.h !== undefined
    ) {
      f.bounds = { x: g.x, y: g.y, w: g.w, h: g.h };
      f.pinned = true;
    }
    return f;
  });
  const run = (self: boolean) =>
    arrange(
      {
        boxes: boxesFor(self),
        frames,
        links: p.edges.map(e => ({ from: e.from, to: e.to })),
        flow: doc.direction ?? 'TB',
      },
      { gap: GAP, rankGap: RANK_GAP }
    );
  /* A box filled in that would have to jump past another to fit makes
     room as any box that grew does. */
  let out = filled.size > 0 ? run(true) : undefined;
  if (!out || jumped(out.boxes, filled, earlierRooms)) out = run(false);

  const nodes: NodeBox[] = out.boxes.map(({ id, x, y, w, h }) => {
    const angle = p.angles.get(id);
    if (angle === undefined) return turned(p, { id, x, y, w, h });
    const at = start.get(id);
    if (at && at.room.x === x && at.room.y === y)
      return turned(p, { id, ...at.own });
    const s = p.nodeSize.get(id) as { w: number; h: number };
    return turned(p, {
      id,
      x: x + (w - s.w) / 2,
      y: y + (h - s.h) / 2,
      w: s.w,
      h: s.h,
    });
  });
  const frameBox = new Map(out.frames.map(f => [f.id, f]));
  const groups: GroupBox[] = [];
  const ends: GroupBox[] = [];
  for (const g of p.groups) {
    const box = frameBox.get(g.id);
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
    const { id, x, y, w, h } = box;
    ends.push({ id, x, y, w, h });
    if (p.drawn.has(g.id)) groups.push({ id, x, y, w, h });
  }

  const placed = new Set(out.placed);
  const moved = new Set(out.moved);
  // An end just placed had no place for bends to belong to; one moved to
  // make room keeps the bends it does not now turn back at, as a move by
  // hand does.
  const changes = new Map<Id, MovedBox>();
  const boxAt = new Map<Id, Rect>(nodes.map(b => [b.id, b]));
  for (const b of nodes) {
    const was = earlier.get(b.id);
    if (moved.has(b.id) && was) changes.set(b.id, { was, now: b });
  }
  const result = {
    doc: {
      ...doc,
      edges: doc.edges.map(e => {
        if (!e.waypoints) return e;
        const after = bendsAfter(
          e,
          placed.has(e.from) || placed.has(e.to)
            ? undefined
            : keptBends(e, changes, id => boxAt.get(id))
        );
        if (after === undefined) return e;
        const { waypoints: _w, ...rest } = e;
        return after ? { ...rest, waypoints: after } : rest;
      }),
    },
    nodes,
    groups,
    ends,
    placed: p.nodes.filter(n => placed.has(n.id)).map(n => n.id),
    moved: p.nodes.filter(n => moved.has(n.id)).map(n => n.id),
  };
  if (result.placed.length > 0 || result.moved.length > 0)
    notes.push(
      layoutNote(
        'nodes-placed',
        `${count(result.placed.length)} had no position and ${result.placed.length === 1 ? 'was' : 'were'} placed beside ${result.placed.length === 1 ? 'its' : 'their'} neighbours; ${count(result.moved.length)} moved to make room.`
      )
    );
  return result;
}

/**
 * The class and entity boxes drawn before without rows that have them now:
 * boxes named in a relation first and filled in later, as text arrives.
 * While one is filled in, the boxes drawn before hold still and it moves
 * itself, by as little as it can, to where it fits; otherwise every box
 * beyond it would be pushed again each time one more is filled in.
 */
function filledIn(
  p: Prepared,
  earlier: ReadonlyMap<Id, Rect>,
  mayMove: ReadonlySet<Id>
): Set<Id> {
  const out = new Set<Id>();
  for (const n of p.nodes) {
    const was = earlier.get(n.id);
    const s = p.nodeSize.get(n.id) as { w: number; h: number };
    if (
      was &&
      n.compartments &&
      (n.x === undefined || mayMove.has(n.id)) &&
      (s.w > was.w || s.h > was.h)
    )
      out.add(n.id);
  }
  return out;
}

/** Whether a box in `filled` went from one side of a box drawn before to
 *  the other, along either axis. */
function jumped(
  boxes: ReadonlyArray<Rect & { id: Id }>,
  filled: Set<Id>,
  earlier: ReadonlyMap<Id, Rect>
): boolean {
  const side = (a: number, aw: number, b: number, bw: number) =>
    a + aw <= b ? -1 : b + bw <= a ? 1 : 0;
  for (const f of boxes) {
    const was = filled.has(f.id) ? earlier.get(f.id) : undefined;
    if (!was) continue;
    for (const o of boxes) {
      const before = o.id === f.id ? undefined : earlier.get(o.id);
      if (!before) continue;
      if (
        side(was.x, was.w, before.x, before.w) * side(f.x, f.w, o.x, o.w) < 0 ||
        side(was.y, was.h, before.y, before.h) * side(f.y, f.h, o.y, o.h) < 0
      )
        return true;
    }
  }
  return false;
}

/** Whether two boxes share more than an edge. */
function crosses(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  );
}

function count(n: number): string {
  return `${n} node${n === 1 ? '' : 's'}`;
}

/** Lays out a graph document where some visible nodes have a place, in
 *  the document or in `o.previous`: boxes from `placeKept`, edges from
 *  `route` (layout's call into routing, which is loaded on demand), every
 *  number rounded. Undefined when no visible node has a place, so the
 *  caller lays the document out afresh.
 *  @internal */
export async function layoutKept(
  doc: DiagramDoc,
  sizes: Sizes,
  shapes: ShapeRegistry,
  o: LayoutDocOptions,
  notes: LayoutNote[],
  route: (
    doc: DiagramDoc,
    nodes: NodeBox[],
    groups: GroupBox[],
    sizes: Sizes,
    shapes: ShapeRegistry
  ) => Promise<EdgePath[]>
): Promise<LayoutDocResult | undefined> {
  const earlier = new Map<Id, Rect>(
    (o.previous?.nodes ?? []).map(n => [n.id, n])
  );
  // A node that may make room starts at its place in the document, at the
  // size it was drawn at. One that lies on a pinned node there, put back
  // under it by an undo, is placed again as a new node is.
  const mayMove = new Set<Id>();
  if (o.mayMove) {
    const size = new Map(sizes.nodes.map(z => [z.id, z]));
    const pins: Rect[] = [];
    for (const n of doc.nodes) {
      const s = size.get(n.id);
      if (s && n.x !== undefined && n.y !== undefined && !o.mayMove.has(n.id))
        pins.push({ x: n.x, y: n.y, w: s.w, h: s.h });
    }
    for (const n of doc.nodes) {
      const was = o.mayMove.get(n.id);
      if (!was || n.x === undefined || n.y === undefined) continue;
      mayMove.add(n.id);
      const at = { x: n.x, y: n.y, ...was };
      if (!pins.some(r => crosses(r, at))) earlier.set(n.id, at);
    }
  }
  if (
    !doc.nodes.some(
      n =>
        !n.hidden &&
        ((n.x !== undefined && n.y !== undefined) || earlier.has(n.id))
    )
  )
    return undefined;
  const p = prepare(doc, sizes, shapes, notes, o);
  const placed = placeKept(doc, p, earlier, notes, mayMove);
  // With `routes: 'none'` the caller routes the lines itself, round what
  // it drew before: none are routed here.
  const edges =
    o.routes === 'none'
      ? []
      : await route(placed.doc, placed.nodes, placed.ends, sizes, shapes);
  if (o.signal?.aborted) {
    notes.push(layoutNote('aborted', 'The layout was cancelled.'));
    return { ok: false, reason: 'aborted', notes };
  }
  return {
    ok: true,
    method: 'arranged',
    geometry: finish({ nodes: placed.nodes, groups: placed.groups, edges }),
    notes,
    arranged: { placed: placed.placed, moved: placed.moved },
  };
}
