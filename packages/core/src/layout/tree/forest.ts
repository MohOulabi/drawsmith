/* The trees a tree layout draws, read from the visible graph.

   A node's parent is the one its first edge in document order comes from,
   so a second line into a node (a dotted report, a second parent) does not
   take it away from the parent written first, whatever order the parents
   themselves come in. An edge that would close a cycle is passed over, so
   every node keeps at most one parent and the parents never go round. The
   roots are the nodes left with no parent, in document order; each node's
   children are in the order of the edges to them. Every other edge (a
   second parent, an edge back up a cycle, an edge to itself, an edge to or
   from a group) is an extra edge, drawn but not used to place anything.

   Union and find over the trees keep the cycle test near-linear: a new edge
   from `a` to `b`, which has no parent yet and so is the root of its tree,
   closes a cycle exactly when `b` is the root of the tree `a` is in. */

import type { DiagramEdge, Id } from '../../model/types';
import type { Prepared } from '../graph';
import type { Forest } from '../radial/tree';

/** Reads the forest of the visible nodes of `p`. */
export function readTree(p: Prepared): Forest {
  const isNode = new Set(p.nodes.map(n => n.id));
  const link = new Map<Id, Id>();
  const top = new Map<Id, Id>();
  const find = (id: Id): Id => {
    let at = id;
    for (let up = link.get(at); up !== undefined; up = link.get(at)) at = up;
    // Point everything on the way straight at the set's representative.
    let walk = id;
    while (walk !== at) {
      const next = link.get(walk) as Id;
      link.set(walk, at);
      walk = next;
    }
    return at;
  };

  const parent = new Map<Id, Id>();
  const treeEdge = new Map<Id, DiagramEdge>();
  const children = new Map<Id, Id[]>();
  for (const id of isNode) children.set(id, []);
  for (const e of p.edges) {
    if (!isNode.has(e.from) || !isNode.has(e.to) || e.from === e.to) continue;
    if (parent.has(e.to)) continue;
    const a = find(e.from);
    if ((top.get(a) ?? a) === e.to) continue;
    parent.set(e.to, e.from);
    treeEdge.set(e.to, e);
    (children.get(e.from) as Id[]).push(e.to);
    const b = find(e.to);
    link.set(b, a);
    top.set(a, top.get(a) ?? a);
  }
  const roots = p.nodes.map(n => n.id).filter(id => !parent.has(id));
  const used = new Set<DiagramEdge>(treeEdge.values());
  const extra = p.edges.filter(e => !used.has(e));
  return { roots, children, parent, treeEdge, extra };
}
