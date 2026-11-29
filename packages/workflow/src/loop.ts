import type { DiagramDoc, DiagramNode, Id } from '@drawsmith/core';
import { readGraph } from '@drawsmith/core/graph';

/**
 * The nodes on the loop that an edge from `from` to `to` would close: a
 * way from `to` back to `from` along the edges `readGraph` reads, from
 * `to` to `from`, or undefined when there is none. The shortest such way
 * is given, edges in document order breaking ties. `without` is an edge
 * left out, such as the one being moved. `passes` is asked about every
 * node on the way, both ends included, and false blocks the walk there.
 */
export function findLoop(
  doc: DiagramDoc,
  from: Id,
  to: Id,
  options: {
    without?: Id;
    passes?: (node: DiagramNode) => boolean;
  } = {}
): readonly Id[] | undefined {
  const nodes = new Map(doc.nodes.map(n => [n.id, n]));
  const asked = new Map<Id, boolean>();
  const passes = (id: Id): boolean => {
    let yes = asked.get(id);
    if (yes === undefined) {
      const node = nodes.get(id);
      yes = node !== undefined && (options.passes?.(node) ?? true);
      asked.set(id, yes);
    }
    return yes;
  };
  if (!passes(from) || !passes(to)) return undefined;
  if (from === to) return [from];
  const graph = readGraph(doc);
  const before = new Map<Id, Id>();
  const seen = new Set<Id>([to]);
  const queue: Id[] = [to];
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i] as Id;
    for (const link of graph.outgoing(at)) {
      const next = link.node;
      if (link.edge === options.without || seen.has(next)) continue;
      if (!passes(next)) continue;
      seen.add(next);
      before.set(next, at);
      if (next === from) {
        const way: Id[] = [from];
        let back = before.get(from);
        while (back !== undefined) {
          way.push(back);
          back = before.get(back);
        }
        return way.reverse();
      }
      queue.push(next);
    }
  }
  return undefined;
}
