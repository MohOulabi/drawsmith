/* Layout and backdrops. A backdrop is left where it is: the document is
   laid out without its backdrops, by whichever layout it asks for, so none
   of them is a root, an obstacle, a box kept clear of or a box pushed off a
   frame, and the backdrops are put back at their own places afterwards.
   Frames that hold one are fitted round it too, and the edges that end on
   one are routed over the boxes laid out. */

import type {
  EdgePath,
  GroupBox,
  NodeBox,
  Rect,
  Sizes,
} from '../geometry/types';
import type { DiagramDoc, Id } from '../model/types';
import type { HostLayouts } from '../parts/layouts';
import type { ShapeRegistry } from '../shapes/registry';
import { finish } from './finish';
import { prepare, turned } from './graph';
import type { LayoutDocResult } from './layout-doc';
import { type LayoutNote, layoutNote } from './notes';
import { fitFrames } from './positioned';

/** Routes the edges of a document over placed boxes. */
export type RouteOver = (
  doc: DiagramDoc,
  nodes: NodeBox[],
  groups: GroupBox[]
) => Promise<EdgePath[]>;

/**
 * Lays `doc` out with its backdrops (`backdrops`, not empty) left out of
 * the layout by `layOut`, then puts each visible backdrop back at its own
 * position and size. One that has no position is put at the origin, with
 * one note for all of them. When a backdrop belongs to a group, every
 * frame is fitted again round what it holds and every edge routed again;
 * otherwise only the edges that end on a backdrop are routed, over the
 * boxes as laid out.
 */
export async function layOutAround(
  doc: DiagramDoc,
  sizes: Sizes,
  shapes: ShapeRegistry,
  backdrops: ReadonlySet<Id>,
  notes: LayoutNote[],
  layOut: (inner: DiagramDoc) => Promise<LayoutDocResult>,
  route: RouteOver,
  host?: HostLayouts
): Promise<LayoutDocResult> {
  const inner: DiagramDoc = {
    ...doc,
    nodes: doc.nodes.filter(n => !backdrops.has(n.id)),
  };
  const laid = await layOut(inner);
  if (!laid.ok) return laid;
  const p = prepare(doc, sizes, shapes, [], host);
  const boxes = new Map<Id, Rect>();
  for (const b of laid.geometry.nodes) boxes.set(b.id, b);
  let unplaced = 0;
  let grouped = false;
  for (const n of p.nodes) {
    if (!backdrops.has(n.id)) continue;
    const size = p.nodeSize.get(n.id) as { w: number; h: number };
    if (n.x === undefined || n.y === undefined) unplaced++;
    if (n.group !== undefined && p.nodeGroup.has(n.id)) grouped = true;
    boxes.set(n.id, { x: n.x ?? 0, y: n.y ?? 0, ...size });
  }
  if (unplaced > 0)
    notes.push(
      layoutNote(
        'backdrop-unplaced',
        `${unplaced} backdrop${unplaced === 1 ? ' has' : 's have'} no position and ${unplaced === 1 ? 'was' : 'were'} placed at the origin.`
      )
    );
  const placed = new Map(laid.geometry.nodes.map(b => [b.id, b]));
  const nodes: NodeBox[] = [];
  for (const n of p.nodes) {
    const box = placed.get(n.id) ?? boxes.get(n.id);
    if (box) nodes.push(turned(p, { ...box, id: n.id }));
  }
  const touching = doc.edges.filter(
    e => backdrops.has(e.from) || backdrops.has(e.to)
  );
  if (grouped) {
    // Frames take their own bounds or fit round their members, backdrops
    // among them; the edges follow the frames.
    const fitted = new Map<Id, Rect>();
    for (const b of nodes) fitted.set(b.id, b);
    const groups = fitFrames(p, fitted, []);
    const ends: GroupBox[] = [];
    for (const g of p.groups) {
      const box = fitted.get(g.id);
      if (box) ends.push({ id: g.id, ...box });
    }
    const edges = await route(doc, nodes, ends);
    return { ...laid, geometry: finish({ nodes, groups, edges }) };
  }
  if (touching.length === 0)
    return { ...laid, geometry: finish({ ...laid.geometry, nodes }) };
  const routed = await route(
    { ...doc, edges: touching },
    nodes,
    laid.geometry.groups
  );
  const byId = new Map(routed.map(e => [e.id, e]));
  const edges: EdgePath[] = [];
  const kept = new Map(laid.geometry.edges.map(e => [e.id, e]));
  for (const e of doc.edges) {
    const path = byId.get(e.id) ?? kept.get(e.id);
    if (path) edges.push(path);
  }
  return {
    ...laid,
    geometry: finish({ nodes, groups: laid.geometry.groups, edges }),
  };
}
