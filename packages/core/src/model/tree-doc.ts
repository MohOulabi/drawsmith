/* A tree document read as a tree: which documents are trees, each node's
   parent, which branches are folded away, and the part each node plays in
   a mind map's look. Layout, sizing, the scene and the tree commands all
   read these, so they agree on what a branch is.

   A node's parent is the start of its first line in document order from
   another visible node, as the tree layout reads it, passing over a line
   that would close a cycle; so a second parent or a line back up the tree
   never takes a node away from the parent written first. */

import type { HostLayouts } from '../parts/layouts';
import { layoutOf } from './layout-of';
import type { DiagramDoc, DiagramEdge, DiagramNode, Id } from './types';

/** What the readers here take of a host: the layout it gives documents
 *  that name none, as `layoutOf` reads it. */
export type LayoutDefault = Pick<HostLayouts, 'defaultLayout'>;

/** Whether `doc` is drawn as a tree: a mind map round its root, or a tree
 *  in rows. Folding and the tree commands apply to these documents. */
export function isTreeDoc(doc: DiagramDoc, host?: LayoutDefault): boolean {
  const layout = layoutOf(doc, host);
  return layout === 'radial' || layout === 'tree';
}

/** Whether `doc` is drawn as a mind map, round its root. */
export function isRadialDoc(doc: DiagramDoc, host?: LayoutDefault): boolean {
  return layoutOf(doc, host) === 'radial';
}

/** Whether a line is one a tree is read from: a flow line between two
 *  different nodes. */
function treeLine(e: DiagramEdge, shown: ReadonlySet<Id>): boolean {
  return (
    e.variant !== 'message' &&
    e.from !== e.to &&
    shown.has(e.from) &&
    shown.has(e.to)
  );
}

/** The tree of a document: each node's parent and the line from it, and
 *  each node's children in the order of their lines. */
export interface DocTree {
  /** Each node's parent; roots have none. */
  parent: ReadonlyMap<Id, Id>;
  /** The line from each node's parent to it. */
  line: ReadonlyMap<Id, DiagramEdge>;
  /** Each node's children, in document order of their lines. */
  children: ReadonlyMap<Id, readonly Id[]>;
  /** The roots, in document order. */
  roots: readonly Id[];
}

/** Reads the tree of the nodes of `doc` that are not hidden. */
export function docTree(doc: DiagramDoc): DocTree {
  const shown = new Set<Id>();
  for (const n of doc.nodes) if (!n.hidden) shown.add(n.id);
  const link = new Map<Id, Id>();
  const find = (id: Id): Id => {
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
    if (!treeLine(e, shown) || parent.has(e.to)) continue;
    // `e.to` has no parent yet, so it is the root of its own tree: the line
    // closes a cycle exactly when `e.from` is in that tree.
    if (find(e.from) === find(e.to)) continue;
    parent.set(e.to, e.from);
    line.set(e.to, e);
    const kids = children.get(e.from);
    if (kids) kids.push(e.to);
    else children.set(e.from, [e.to]);
    link.set(find(e.to), find(e.from));
  }
  const roots: Id[] = [];
  for (const id of shown) if (!parent.has(id)) roots.push(id);
  return { parent, line, children, roots };
}

/** The nodes below `id` in `tree`, nearest first. */
export function descendantsOf(tree: DocTree, id: Id): Id[] {
  const out: Id[] = [];
  const queue = [id];
  for (let head = 0; head < queue.length; head++)
    for (const c of tree.children.get(queue[head] as Id) ?? []) {
      out.push(c);
      queue.push(c);
    }
  return out;
}

/**
 * For each node a folded branch hides, the outermost folded node it folds
 * into: in a tree document, every node below a node with `collapsed`. Empty
 * for any other document, and when nothing is folded.
 */
export function foldedInto(doc: DiagramDoc, host?: LayoutDefault): Map<Id, Id> {
  const out = new Map<Id, Id>();
  if (!doc.nodes.some(n => n.collapsed) || !isTreeDoc(doc, host)) return out;
  const tree = docTree(doc);
  const shown = new Set<Id>();
  for (const n of doc.nodes) if (!n.hidden) shown.add(n.id);
  // Outermost first: a root, then its children, so a folded node inside a
  // folded branch is itself folded into the outer one.
  const queue = [...tree.roots];
  const folded = new Set(
    doc.nodes.filter(n => n.collapsed && shown.has(n.id)).map(n => n.id)
  );
  for (let head = 0; head < queue.length; head++) {
    const at = queue[head] as Id;
    const into = out.get(at) ?? (folded.has(at) ? at : undefined);
    for (const c of tree.children.get(at) ?? []) {
      if (into !== undefined) out.set(c, into);
      queue.push(c);
    }
  }
  return out;
}

/** The part a node plays in a mind map's look: the root, a first-level
 *  branch, a leaf (no children), or a topic between. */
export type MindRole = 'root' | 'branch' | 'leaf' | 'inner';

/** The part each visible node plays in a mind map, for a document drawn
 *  round its root; empty for any other. A folded node keeps the part it
 *  plays open. */
export function mindRoles(
  doc: DiagramDoc,
  host?: LayoutDefault
): Map<Id, MindRole> {
  const out = new Map<Id, MindRole>();
  if (!isRadialDoc(doc, host)) return out;
  const tree = docTree(doc);
  for (const n of doc.nodes) {
    if (n.hidden || out.has(n.id)) continue;
    const up = tree.parent.get(n.id);
    out.set(
      n.id,
      up === undefined
        ? 'root'
        : !tree.parent.has(up)
          ? 'branch'
          : (tree.children.get(n.id)?.length ?? 0) === 0
            ? 'leaf'
            : 'inner'
    );
  }
  return out;
}

/** Each visible node's depth in its tree, the roots at 0. */
export function treeDepths(tree: DocTree): Map<Id, number> {
  const out = new Map<Id, number>();
  const queue = [...tree.roots];
  for (const r of tree.roots) out.set(r, 0);
  for (let head = 0; head < queue.length; head++) {
    const at = queue[head] as Id;
    const d = out.get(at) as number;
    for (const c of tree.children.get(at) ?? []) {
      out.set(c, d + 1);
      queue.push(c);
    }
  }
  return out;
}

/** The shape a mind map's lines meet a node at: its own, or a rounded box
 *  for a topic that names none, as the look draws every such topic but a
 *  leaf on a line (whose line its branch meets at the near end). */
export function radialShape(node: DiagramNode): DiagramNode {
  return node.shape === undefined ? { ...node, shape: 'round' } : node;
}
