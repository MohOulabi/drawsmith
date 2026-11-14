/* Collapsed groups: what a collapsed frame holds is not drawn, and edges
   to it end on the frame's box instead. */

import type { DiagramDoc, Id } from '../model/types';

/** For every node and group inside a collapsed group, the outermost
 *  collapsed group round it. */
export function foldsOf(doc: DiagramDoc): Map<Id, Id> {
  const groups = new Map((doc.groups ?? []).map(g => [g.id, g]));
  const out = new Map<Id, Id>();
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
  for (const g of groups.values()) {
    const f = outer(g.group);
    if (f !== undefined) out.set(g.id, f);
  }
  return out;
}
