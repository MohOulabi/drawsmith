/* A kind's things read as a tree, for a kind whose lines hang its things
   one under another: a mind map, an outline, a family tree. */

import type { DiagramDoc, DiagramEdge, Id } from '../model/types';

/** A unit read as a tree: what `treeOf` gives. */
export interface KindTree {
  /** Each node's parent. A root has none. */
  readonly parent: ReadonlyMap<Id, Id>;
  /** The line from each node's parent to it. */
  readonly line: ReadonlyMap<Id, DiagramEdge>;
  /** Each node's children, in the document's order of their lines. */
  readonly children: ReadonlyMap<Id, readonly Id[]>;
  /** The nodes with no parent, in the document's order. */
  readonly roots: readonly Id[];
}

/**
 * The tree the lines of `doc` make: a node's parent is the start of its
 * first line in the document's order. Hidden nodes, a line from a node to
 * itself, a message, and a line that would close a loop are passed over,
 * so a second parent or a line back up the tree never takes a node from
 * the parent written first. Given `drawn`, only the nodes it holds count,
 * for a move that reads the tree as the picture shows it.
 */
export function treeOf(
  doc: DiagramDoc,
  drawn?: ReadonlyMap<Id, unknown>
): KindTree {
  const shown = new Set<Id>();
  for (const n of doc.nodes)
    if (!n.hidden && (!drawn || drawn.has(n.id))) shown.add(n.id);
  // Which tree each node is in so far, by one node that stands for it.
  const link = new Map<Id, Id>();
  const top = (id: Id): Id => {
    let at = id;
    for (let up = link.get(at); up !== undefined; up = link.get(at)) at = up;
    let walk = id;
    while (walk !== at) {
      const next = link.get(walk) as Id;
      link.set(walk, at);
      walk = next;
    }
    return at;
  };
  const parent = new Map<Id, Id>();
  const line = new Map<Id, DiagramEdge>();
  const children = new Map<Id, Id[]>();
  for (const e of doc.edges) {
    if (e.variant === 'message' || e.from === e.to) continue;
    if (!shown.has(e.from) || !shown.has(e.to) || parent.has(e.to)) continue;
    // `e.to` has no parent yet, so it tops its own tree: the line closes
    // a loop exactly when `e.from` is in that tree.
    if (top(e.from) === top(e.to)) continue;
    parent.set(e.to, e.from);
    line.set(e.to, e);
    const kids = children.get(e.from);
    if (kids) kids.push(e.to);
    else children.set(e.from, [e.to]);
    link.set(top(e.to), top(e.from));
  }
  const roots: Id[] = [];
  for (const id of shown) if (!parent.has(id)) roots.push(id);
  return { parent, line, children, roots };
}

/** The part a node plays in a tree: a root, a branch straight under a
 *  root, a leaf deeper down with nothing under it, or a node between. */
export type TreeRole = 'root' | 'branch' | 'leaf' | 'inner';

/** The part each node of `tree` plays, as a mind map's look reads it: a
 *  branch under a root is a branch whether or not anything hangs under
 *  it. */
export function rolesIn(tree: KindTree): Map<Id, TreeRole> {
  const out = new Map<Id, TreeRole>();
  for (const root of tree.roots) {
    out.set(root, 'root');
    const queue = [...(tree.children.get(root) ?? [])];
    for (const id of queue) out.set(id, 'branch');
    for (let head = 0; head < queue.length; head++) {
      for (const c of tree.children.get(queue[head] as Id) ?? []) {
        out.set(
          c,
          (tree.children.get(c)?.length ?? 0) === 0 ? 'leaf' : 'inner'
        );
        queue.push(c);
      }
    }
  }
  return out;
}
