/* Growing a selection along the edges: what is connected to it. */

import type { DiagramDoc, Id } from '../model/types';
import { lookup, withDescendants } from './model';

/**
 * The selection grown by one step along the edges: a selected node or
 * frame (standing for what it holds) brings the edges at it and the nodes
 * or frames at their other ends; a selected edge brings its two ends.
 * With `all`, the step is taken again until nothing more is reached, so
 * everything connected to the selection, whatever the direction of its
 * edges, is selected. Hidden elements are passed over. The selection
 * comes first, in its order, then what was reached, in document order.
 */
export function connectedSelection(
  doc: DiagramDoc,
  selection: readonly Id[],
  all = false
): Id[] {
  const at = new Map<Id, Id[]>();
  const edges = new Map<Id, { from: Id; to: Id }>();
  for (const e of doc.edges) {
    if (e.hidden) continue;
    edges.set(e.id, e);
    for (const end of [e.from, e.to]) {
      const list = at.get(end);
      if (list) list.push(e.id);
      else at.set(end, [e.id]);
    }
  }
  const chosen = new Set<Id>(selection);
  /** Where the next step starts: nodes and frames, members included. */
  let from = new Set<Id>();
  const reach = (id: Id, into: Set<Id>) => {
    for (const d of withDescendants(doc, [id]))
      if (lookup(doc, d)?.kind !== 'edge') into.add(d);
  };
  const take = (id: Id, into: Set<Id>) => {
    const found = lookup(doc, id);
    if (!found || chosen.has(id) || found.el.hidden) return;
    chosen.add(id);
    if (found.kind !== 'edge') reach(id, into);
  };
  // A selected edge's ends are its one step; with `all`, the walk goes on
  // from them.
  const ends = new Set<Id>();
  for (const id of selection) {
    const e = edges.get(id);
    if (e) {
      take(e.from, ends);
      take(e.to, ends);
    } else if (lookup(doc, id)) reach(id, from);
  }
  if (all) for (const id of ends) from.add(id);
  do {
    const next = new Set<Id>();
    for (const id of from)
      for (const eid of at.get(id) ?? []) {
        const e = edges.get(eid) as { from: Id; to: Id };
        take(eid, next);
        take(e.from === id ? e.to : e.from, next);
      }
    from = next;
  } while (all && from.size > 0);
  const selected = new Set(selection);
  const added = [
    ...doc.nodes.map(n => n.id),
    ...(doc.groups ?? []).map(g => g.id),
    ...doc.edges.map(e => e.id),
  ].filter(id => chosen.has(id) && !selected.has(id));
  return [...selection, ...added];
}

/**
 * Only the nodes, or only the lines, of the selection: a selected group
 * stands for what it holds, and lines are those selected and those whose
 * two ends the selection covers. With nothing selected, every node or
 * every line of the diagram. Hidden elements are passed over. In document
 * order.
 */
export function kindSelection(
  doc: DiagramDoc,
  selection: readonly Id[],
  kind: 'node' | 'edge'
): Id[] {
  const all = selection.length === 0;
  const covered = new Set(all ? [] : withDescendants(doc, selection));
  if (kind === 'node')
    return doc.nodes
      .filter(n => !n.hidden && (all || covered.has(n.id)))
      .map(n => n.id);
  return doc.edges
    .filter(
      e =>
        !e.hidden &&
        (all || covered.has(e.id) || (covered.has(e.from) && covered.has(e.to)))
    )
    .map(e => e.id);
}
