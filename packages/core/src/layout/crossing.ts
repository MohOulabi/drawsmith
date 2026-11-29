/* The lines that cross a region's edge: one end inside a region whose rule
   seats its members (or on the region itself), the other outside it. The
   rule round both ends drew such a line to the region's box, since it saw
   the region as one box. Once every box is final these lines are routed
   once more by the ordinary router, so they end on the member they name,
   with every node in the way and what each region's kind declares in the
   way inside it: a sequence region its body below the row of headers, so
   a line reaches a header from above or the side and never cuts through
   the messages; a mind map nothing. */

import type {
  EdgePath,
  Geometry,
  GroupBox,
  NodeBox,
  Rect,
  Sizes,
} from '../geometry/types';
import { type Region, regionsOf, seatsMembers } from '../model/region';
import type { DiagramDoc, DiagramEdge, DiagramNode, Id } from '../model/types';

/** Routes the lines of a document over boxes with the edge router. */
export type RouteLines = (
  doc: DiagramDoc,
  nodes: NodeBox[],
  groups: GroupBox[],
  sizes: Sizes
) => Promise<EdgePath[]>;

/**
 * The lines of `doc` that cross the edge of a region whose rule seats its
 * members (or of a region `apart` names, laid out on its own): a line with
 * an end inside such a region, or on its group, that is not the region's
 * own. In document order.
 */
export function crossingLines(
  doc: DiagramDoc,
  apart: (r: Region) => boolean = r => seatsMembers(r.rule)
): DiagramEdge[] {
  const plan = regionsOf(doc);
  /* Whether the end `id` lies inside, or is, a seating region that does
     not hold the line's owner. */
  const crosses = (id: Id, owner: Region | undefined): boolean => {
    for (
      let r: Region | undefined = plan.byId.get(id) ?? plan.at.get(id);
      r && r !== owner;
      r = r.parent
    )
      if (apart(r)) return true;
    return false;
  };
  return doc.edges.filter(e => {
    const owner = plan.at.get(e.id);
    return crosses(e.from, owner) || crosses(e.to, owner);
  });
}

/** The id a declared obstacle of the region `id` is routed under, which
 *  no element of a document is meant to have. */
function obstacleId(id: Id): Id {
  return `\u0000${id}`;
}

/**
 * What the region `id`, drawn at `box`, declares in the way of a line that
 * crosses its edge: for a sequence region its body, below the row of
 * lifeline headers (those not made by a message) and as wide as the
 * region; nothing for any other kind.
 */
function declared(
  region: Region,
  box: Rect,
  boxes: ReadonlyMap<Id, NodeBox>
): Rect | undefined {
  if (region.rule !== 'sequence') return undefined;
  let top = Number.NEGATIVE_INFINITY;
  for (const n of region.nodes) {
    if (n.shape !== 'lifeline' || n.createAt !== undefined) continue;
    const b = boxes.get(n.id);
    if (b) top = Math.max(top, b.y + b.h);
  }
  const bottom = box.y + box.h;
  if (!Number.isFinite(top) || top >= bottom) return undefined;
  return { x: box.x, y: top, w: box.w, h: bottom - top };
}

/** Whether two boxes share some area, not only an edge. */
function overlaps(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  );
}

/**
 * `geometry` with every line that crosses a region's edge routed again
 * over the final boxes by `route`, ending on the member it names (its
 * port, side and place honoured as on any node). Every drawn node is in
 * the way, and so is what each region declares, except for a line that
 * ends inside what is declared, which is routed without it. A line the
 * router leaves out keeps the path it had. Nothing else changes. `apart`
 * names the regions laid out on its own, as `crossingLines` takes it.
 */
export async function routeCrossing(
  doc: DiagramDoc,
  geometry: Geometry,
  sizes: Sizes,
  route: RouteLines,
  apart?: (r: Region) => boolean
): Promise<Geometry> {
  const lines = crossingLines(doc, apart);
  if (lines.length === 0) return geometry;
  const plan = regionsOf(doc);
  const nodeBoxes = new Map(geometry.nodes.map(n => [n.id, n]));
  const drawn = new Set(geometry.groups.map(g => g.id));
  const groups: GroupBox[] = [...geometry.groups];
  const ends = new Map<Id, Rect>(nodeBoxes);
  for (const g of geometry.groups) ends.set(g.id, g);
  const bodies: NodeBox[] = [];
  for (const r of geometry.regions ?? []) {
    const { origin: _o, ...box } = r;
    if (!drawn.has(r.id)) groups.push(box);
    ends.set(r.id, box);
    const region = plan.byId.get(r.id);
    const body = region && declared(region, box, nodeBoxes);
    if (body) bodies.push({ id: obstacleId(r.id), ...body });
  }

  /* Lines with an end inside a declared body go round no body. */
  const fenced: DiagramEdge[] = [];
  const open: DiagramEdge[] = [];
  for (const e of lines) {
    const inside = [e.from, e.to].some(id => {
      const b = ends.get(id);
      return b !== undefined && bodies.some(o => overlaps(b, o));
    });
    (inside ? open : fenced).push(e);
  }

  const paths = new Map<Id, EdgePath>();
  const pass = async (edges: DiagramEdge[], fences: NodeBox[]) => {
    if (edges.length === 0) return;
    const nodes: DiagramNode[] = [
      ...doc.nodes,
      ...fences.map(f => ({ id: f.id, shape: 'rect' as const })),
    ];
    const routed = await route(
      { ...doc, nodes, edges },
      [...geometry.nodes, ...fences],
      groups,
      sizes
    );
    for (const p of routed) paths.set(p.id, p);
  };
  await pass(fenced, bodies);
  await pass(open, []);
  if (paths.size === 0) return geometry;
  return {
    ...geometry,
    edges: geometry.edges.map(e => paths.get(e.id) ?? e),
  };
}
