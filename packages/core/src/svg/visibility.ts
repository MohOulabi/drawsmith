import type { DiagramDoc, DiagramGroup, Id } from '../model/types';

/**
 * What of a document is drawn. Sizing and the scene both read this, so they
 * agree on what exists.
 *
 * - A node is drawn unless it is hidden or sits, at any depth, inside a
 *   collapsed group.
 * - A group is drawn as a frame unless it is hidden, has `frame: false`, is
 *   collapsed or sits inside a collapsed group. A collapsed group that is
 *   not itself inside another collapsed one is drawn as one box.
 * - An edge is drawn unless it is hidden, one of its ends names nothing or a
 *   hidden node, or both of its ends fold into the same collapsed group.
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

/** Works out what of `doc` is drawn.
 *  @internal */
export function visibility(doc: DiagramDoc): Visibility {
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
  for (const n of doc.nodes) {
    if (nodeIds.has(n.id)) continue;
    nodeIds.set(n.id, n.hidden === true);
    const fold = outerCollapsed(ancestors(n.group, groups));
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
    const from = folds.get(e.from) ?? e.from;
    const to = folds.get(e.to) ?? e.to;
    if (from === to && e.from !== e.to) continue;
    edges.add(e.id);
  }
  return { nodes, frames, collapsed, edges, depth };
}
