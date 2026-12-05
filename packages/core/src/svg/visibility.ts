import { foldedInto } from '../model/tree-doc';
import type { DiagramDoc, DiagramGroup, DiagramNode, Id } from '../model/types';
import type { HostLayouts } from '../parts/layouts';

/**
 * What of a document is drawn. Sizing and the scene both read this, so they
 * agree on what exists.
 *
 * - A node is drawn unless it is hidden, sits, at any depth, inside a
 *   collapsed group, or is below a folded node in a tree document (see
 *   `foldedInto`).
 * - A group is drawn as a frame unless it is hidden, has `frame: false`, is
 *   collapsed or sits inside a collapsed group. A collapsed group that is
 *   not itself inside another collapsed one is drawn as one box.
 * - An edge is drawn unless it is hidden, one of its ends names nothing or a
 *   hidden node, or both of its ends fold into the same collapsed group or
 *   folded node.
 */
export interface Visibility {
  /** Nodes that are drawn. */
  nodes: ReadonlySet<Id>;
  /** Groups drawn as a frame. */
  frames: ReadonlySet<Id>;
  /** Groups drawn as one collapsed box. */
  collapsed: ReadonlySet<Id>;
  /** Edges that are drawn. */
  edges: ReadonlySet<Id>;
  /** How deep each group is nested: 0 for a top-level group. */
  depth: ReadonlyMap<Id, number>;
}

/** The group chain above a group or node, innermost first, stopping at a
 *  cycle or a parent that does not exist. */
function ancestors(
  start: Id | undefined,
  groups: ReadonlyMap<Id, DiagramGroup>
): DiagramGroup[] {
  const out: DiagramGroup[] = [];
  const seen = new Set<Id>();
  let id = start;
  while (id !== undefined && !seen.has(id)) {
    seen.add(id);
    const g = groups.get(id);
    if (!g) break;
    out.push(g);
    id = g.group;
  }
  return out;
}

/** Works out what of `doc` is drawn, under the host's default layout and
 *  kinds when `host` gives them (they decide whether a document's folded
 *  branches are a tree's).
 *  @internal */
export function visibility(
  doc: DiagramDoc,
  host?: Pick<HostLayouts, 'defaultLayout' | 'kinds'>
): Visibility {
  const groups = new Map<Id, DiagramGroup>();
  for (const g of doc.groups ?? []) if (!groups.has(g.id)) groups.set(g.id, g);
  const nodeIds = new Map<Id, boolean>();
  const nodes = new Set<Id>();
  /* The outermost collapsed group a node or group folds into, if any. */
  const folds = new Map<Id, Id>();
  const outerCollapsed = (chain: DiagramGroup[]): Id | undefined => {
    let found: Id | undefined;
    for (const g of chain) if (g.collapsed) found = g.id;
    return found;
  };
  const branches = foldedInto(doc, host);
  for (const n of doc.nodes) {
    if (nodeIds.has(n.id)) continue;
    nodeIds.set(n.id, n.hidden === true);
    const fold =
      outerCollapsed(ancestors(n.group, groups)) ?? branches.get(n.id);
    if (fold !== undefined) folds.set(n.id, fold);
    else if (!n.hidden) nodes.add(n.id);
  }
  const frames = new Set<Id>();
  const collapsed = new Set<Id>();
  const depth = new Map<Id, number>();
  for (const g of groups.values()) {
    const above = ancestors(g.group, groups);
    depth.set(g.id, above.length);
    const fold = outerCollapsed(above);
    if (fold !== undefined) {
      folds.set(g.id, fold);
      continue;
    }
    if (g.hidden) continue;
    if (g.collapsed) collapsed.add(g.id);
    else if (g.frame !== false) frames.add(g.id);
  }
  const edges = new Set<Id>();
  for (const e of doc.edges) {
    if (e.hidden) continue;
    const ends = [e.from, e.to];
    if (ends.some(id => (nodeIds.has(id) ? nodeIds.get(id) : !groups.has(id))))
      continue;
    // A folded node may itself be in a collapsed group: two steps reach
    // what is drawn.
    const end = (id: Id): Id => {
      const at = folds.get(id) ?? id;
      return folds.get(at) ?? at;
    };
    const from = end(e.from);
    const to = end(e.to);
    if (from === to && e.from !== e.to) continue;
    edges.add(e.id);
  }
  return { nodes, frames, collapsed, edges, depth };
}

/** One thing drawn beneath the edges: a group, or a backdrop node. */
export type Beneath =
  | { kind: 'group'; group: DiagramGroup }
  | { kind: 'node'; node: DiagramNode };

/**
 * The groups of `doc` and the nodes in `backdrops`, in the order they are
 * painted beneath the edges: by depth, outer first, and at each depth the
 * groups in `groups` order and then the backdrops in `nodes` order. A
 * backdrop's depth is that of the group it belongs to, so it lies on that
 * group's frame and beneath the frames inside it; a backdrop in no group
 * comes before every group. The scene and the diagram index both follow
 * this order.
 * @internal
 */
export function beneathEdges(
  doc: DiagramDoc,
  vis: Visibility,
  backdrops: ReadonlySet<Id>
): Beneath[] {
  const keyed: { b: Beneath; depth: number; rank: number; i: number }[] = (
    doc.groups ?? []
  ).map((group, i) => ({
    b: { kind: 'group', group },
    depth: vis.depth.get(group.id) ?? 0,
    rank: 0,
    i,
  }));
  if (backdrops.size > 0)
    doc.nodes.forEach((node, i) => {
      if (!backdrops.has(node.id)) return;
      const at =
        node.group === undefined ? undefined : vis.depth.get(node.group);
      keyed.push({
        b: { kind: 'node', node },
        depth: at ?? -1,
        rank: 1,
        i,
      });
    });
  return keyed
    .sort((a, b) => a.depth - b.depth || a.rank - b.rank || a.i - b.i)
    .map(k => k.b);
}
