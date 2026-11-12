/* The trees a radial layout draws, read from the visible graph.

   A mind map is a tree, but a document need not be one. The trees are read
   the same way every time: the roots are the nodes no edge points at, in
   document order, and each tree is walked breadth first from its root
   along its edges in document order, so a node joins the tree, and the
   parent, that reaches it first. A node left over after that sits on a
   cycle with no way in; the first such node in document order becomes a
   root too, and so on until every node is in a tree. Every edge that is not
   the one edge from a node's parent (a second parent, an edge back up a
   cycle, an edge to itself, an edge to or from a group) is an extra edge,
   drawn but not used to place anything. */

import type { DiagramEdge, Id } from '../../model/types';
import type { Prepared } from '../graph';

/** The forest of a document. */
export interface Forest {
  /** The root of each tree, in the order the trees are placed. */
  roots: Id[];
  /** Each node's children, in document order of their edges. */
  children: Map<Id, Id[]>;
  /** Each node's parent; roots have none. */
  parent: Map<Id, Id>;
  /** The edge from each node's parent to it. */
  treeEdge: Map<Id, DiagramEdge>;
  /** Every edge that does not join a parent to its child. */
  extra: DiagramEdge[];
}

/** Reads the forest of the visible nodes of `p`. */
export function readForest(p: Prepared): Forest {
  const ids = p.nodes.map(n => n.id);
  const isNode = new Set(ids);
  const out = new Map<Id, DiagramEdge[]>();
  const into = new Set<Id>();
  for (const e of p.edges) {
    if (!isNode.has(e.from) || !isNode.has(e.to) || e.from === e.to) continue;
    const list = out.get(e.from);
    if (list) list.push(e);
    else out.set(e.from, [e]);
    into.add(e.to);
  }

  const children = new Map<Id, Id[]>();
  const parent = new Map<Id, Id>();
  const treeEdge = new Map<Id, DiagramEdge>();
  const seen = new Set<Id>();
  const roots: Id[] = [];
  const grow = (root: Id) => {
    roots.push(root);
    seen.add(root);
    const queue = [root];
    for (let head = 0; head < queue.length; head++) {
      const at = queue[head] as Id;
      const kids: Id[] = [];
      for (const e of out.get(at) ?? []) {
        if (seen.has(e.to)) continue;
        seen.add(e.to);
        parent.set(e.to, at);
        treeEdge.set(e.to, e);
        kids.push(e.to);
        queue.push(e.to);
      }
      children.set(at, kids);
    }
  };
  for (const id of ids) if (!into.has(id)) grow(id);
  for (const id of ids) if (!seen.has(id)) grow(id);

  const used = new Set<DiagramEdge>(treeEdge.values());
  const extra = p.edges.filter(e => !used.has(e));
  return { roots, children, parent, treeEdge, extra };
}
