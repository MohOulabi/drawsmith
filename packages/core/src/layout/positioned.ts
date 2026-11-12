/* Geometry for a document whose visible nodes all have positions. Nothing
   is laid out: nodes sit where the document says, each frame takes the
   author's bounds or is fitted around its members with room for its title,
   and edges get a plain route. No layout engine is loaded. */

import type {
  EdgePath,
  Geometry,
  GroupBox,
  NodeBox,
  Rect,
} from '../geometry/types';
import type { DiagramDoc, Id } from '../model/types';
import type { ShapeRegistry } from '../shapes/registry';
import { outlinesFor } from './clip-ends';
import { frameInsets, frameMinWidth, type Prepared } from './graph';
import { type LayoutNote, layoutNote } from './notes';
import { placeLabelsOn } from './place-labels';
import { routeEdge } from './route-edge';

/** Whether every visible node has a position. */
export function allPlaced(doc: DiagramDoc): boolean {
  return doc.nodes.every(
    n => n.hidden || (n.x !== undefined && n.y !== undefined)
  );
}

/** Geometry from the positions in the document, before rounding. */
export function placeAsGiven(
  doc: DiagramDoc,
  p: Prepared,
  shapes: ShapeRegistry,
  notes: LayoutNote[]
): Omit<Geometry, 'bounds'> {
  const boxes = new Map<Id, Rect>();
  const nodes: NodeBox[] = [];
  for (const n of p.nodes) {
    const s = p.nodeSize.get(n.id) as { w: number; h: number };
    const box = { x: n.x ?? 0, y: n.y ?? 0, w: s.w, h: s.h };
    boxes.set(n.id, box);
    nodes.push({ id: n.id, ...box });
  }

  const groups = fitFrames(p, boxes, notes);

  const vertical = doc.direction !== 'LR' && doc.direction !== 'RL';
  const nodeById = new Map(p.nodes.map(n => [n.id, n]));
  const outlineOf = outlinesFor(nodeById, shapes);
  const edges: EdgePath[] = [];
  for (const e of p.edges) {
    if (e.hidden) continue;
    const path = routeEdge(
      e,
      boxes,
      nodeById,
      shapes,
      vertical,
      p.labels.get(e.id),
      nodes,
      outlineOf
    );
    if (path) edges.push(path);
  }
  const placed = { nodes, groups, edges };
  placeLabelsOn(placed, p);
  return placed;
}

/**
 * The frame of every group that takes part in layout, given the boxes of
 * the nodes in `boxes`: the group's own bounds when it has all four, or
 * fitted around its members with room for its title. Frames are added to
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
      g.h !== undefined
    )
      box = { x: g.x, y: g.y, w: g.w, h: g.h };
    else {
      const inner = (content.get(id) ?? [])
        .map(m => boxes.get(m) ?? frame(m))
        .filter((r): r is Rect => r !== undefined);
      if (inner.length > 0) {
        const title = p.titles.get(id);
        const [t, r, b, l] = frameInsets(title);
        const x0 = Math.min(...inner.map(q => q.x)) - l;
        const y0 = Math.min(...inner.map(q => q.y)) - t;
        const x1 = Math.max(...inner.map(q => q.x + q.w)) + r;
        const y1 = Math.max(...inner.map(q => q.y + q.h)) + b;
        box = {
          x: x0,
          y: y0,
          w: Math.max(x1 - x0, frameMinWidth(title)),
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
