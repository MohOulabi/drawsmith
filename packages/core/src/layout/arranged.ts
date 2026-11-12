/* Boxes for a graph document where some visible nodes have a place and
   some do not. Nodes with a position in the document never move; nodes
   with a place from an earlier layout keep it unless they must make room;
   the rest are placed beside their neighbours by the layout keeper in
   `packages/core/src/arrange`. Frames are fitted round their members and
   pushed apart when they would overlap. No layout engine is loaded.

   This file is its own entry, `@drawsmith/core/layout/arranged`, which
   layout-doc.ts loads on demand, so a page that only lays documents out
   afresh or draws positions as given never loads the keeper. */

import { type ArrangeBox, type ArrangeFrame, arrange } from '../arrange';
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
import { frameInsets, frameMinWidth, type Prepared, prepare } from './graph';
import type { LayoutDocOptions, LayoutOutcome } from './layout-doc';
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
 * a position in the document is pinned there; one in `earlier` (boxes from
 * an earlier layout of this diagram) starts where it was and makes room if
 * it grew; any other node is new. Also gives the document to route, with
 * the waypoints dropped from edges whose ends were placed or moved.
 */
export function placeKept(
  doc: DiagramDoc,
  p: Prepared,
  earlier: ReadonlyMap<Id, Rect>,
  notes: LayoutNote[]
): PlacedBoxes & Arranged & { doc: DiagramDoc } {
  const boxes: ArrangeBox[] = p.nodes.map(n => {
    const s = p.nodeSize.get(n.id) as { w: number; h: number };
    const frame = p.nodeGroup.get(n.id);
    const box: ArrangeBox = { id: n.id, w: s.w, h: s.h };
    if (frame !== undefined) box.frame = frame;
    const was = earlier.get(n.id);
    if (n.x !== undefined && n.y !== undefined) {
      box.x = n.x;
      box.y = n.y;
      box.pinned = true;
    } else if (was) {
      box.x = was.x;
      box.y = was.y;
      box.was = { w: was.w, h: was.h };
    }
    return box;
  });
  const frames: ArrangeFrame[] = p.groups.map(g => {
    const title = p.titles.get(g.id);
    const f: ArrangeFrame = {
      id: g.id,
      pad: frameInsets(title),
      minW: frameMinWidth(title),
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
  const out = arrange(
    {
      boxes,
      frames,
      links: p.edges.map(e => ({ from: e.from, to: e.to })),
      flow: doc.direction ?? 'TB',
    },
    { gap: GAP, rankGap: RANK_GAP }
  );

  const nodes: NodeBox[] = out.boxes.map(({ id, x, y, w, h }) => ({
    id,
    x,
    y,
    w,
    h,
  }));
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
  // Waypoints belong to where an edge's ends were; an end that was just
  // placed or moved makes them meaningless.
  const fresh = (id: Id) => placed.has(id) || moved.has(id);
  const result = {
    doc: {
      ...doc,
      edges: doc.edges.map(e => {
        if (!e.waypoints || !(fresh(e.from) || fresh(e.to))) return e;
        const { waypoints: _w, ...rest } = e;
        return rest;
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

function count(n: number): string {
  return `${n} node${n === 1 ? '' : 's'}`;
}

/** Lays out a graph document where some visible nodes have a place, in
 *  the document or in `o.previous`: boxes from `placeKept`, edges from
 *  `route` (layout's call into routing, which is loaded on demand), every
 *  number rounded. Undefined when no visible node has a place, so the
 *  caller lays the document out afresh. */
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
): Promise<LayoutOutcome | undefined> {
  const earlier = new Map((o.previous?.nodes ?? []).map(n => [n.id, n]));
  if (
    !doc.nodes.some(
      n =>
        !n.hidden &&
        ((n.x !== undefined && n.y !== undefined) || earlier.has(n.id))
    )
  )
    return undefined;
  const p = prepare(doc, sizes, shapes, notes);
  const placed = placeKept(doc, p, earlier, notes);
  const edges = await route(
    placed.doc,
    placed.nodes,
    placed.ends,
    sizes,
    shapes
  );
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
