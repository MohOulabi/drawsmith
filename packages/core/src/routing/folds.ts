/* Collapsed groups and folded branches: what a collapsed frame holds, or
   a folded node of a tree document hides, is not drawn, and edges to it
   end on the frame's box or on the folded node instead. */

import { foldedInto } from '../model/tree-doc';
import type { DiagramDoc, Id } from '../model/types';

/** For every node and group inside a collapsed group, the outermost
 *  collapsed group round it; and for every node a folded branch of a tree
 *  document hides, the folded node. */
export function foldsOf(doc: DiagramDoc): Map<Id, Id> {
  const groups = new Map((doc.groups ?? []).map(g => [g.id, g]));
  const out = foldedInto(doc);
  if (!(doc.groups ?? []).some(g => g.collapsed)) return out;
  const outer = (start: Id | undefined): Id | undefined => {
    let found: Id | undefined;
    const seen = new Set<Id>();
    for (let id = start; id !== undefined && !seen.has(id); ) {
      seen.add(id);
      const g = groups.get(id);
      if (!g) break;
      if (g.collapsed) found = g.id;
      id = g.group;
    }
    return found;
  };
  for (const n of doc.nodes) {
    const f = outer(n.group);
    if (f !== undefined) out.set(n.id, f);
  }
  // A node folded into a folded node in a collapsed group goes to the group.
  for (const [id, into] of out) {
    const f = out.get(into);
    if (f !== undefined && groups.has(f)) out.set(id, f);
  }
  for (const g of groups.values()) {
    const f = outer(g.group);
    if (f !== undefined) out.set(g.id, f);
  }
  return out;
}
