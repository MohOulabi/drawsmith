/* Cycle breaking, done before ELK sees the graph.

   A layered layout needs an acyclic graph, so some edges of every cycle are
   drawn against the flow. Which ones decides the order of whole groups:
   ELK's own breakers pick edges that put, say, the services tier before the
   client tier in a client -> edge -> services -> data diagram whose
   notifications edge loops back to the client. This pass picks them the way
   a reader of the source would:

   1. Every edge is looked at on one level of the group tree: between the
      two siblings, under the innermost group holding both ends, that
      contain its ends. An edge between members of two groups is an edge
      between the two groups.
   2. Each level's graph is split into strongly connected components. Edges
      that are not in a cycle are never reversed.
   3. Inside a cycle, the walk starts where the flow enters it: the target
      of the first edge, in document order, that comes from outside the
      cycle; with none, the first member in document order.
   4. A depth-first walk from there, following edges in document order,
      reverses the edges that close a loop.

   The level graphs become acyclic, and so does the whole graph. ELK's own
   breaker then has nothing to do, as long as it is one that leaves an
   acyclic graph alone (GREEDY does; MODEL_ORDER does not). */

import type { Id } from '../model/types';

/** An edge as the pass sees it. */
export interface CycleEdge {
  id: Id;
  from: Id;
  to: Id;
}

interface LevelEdge {
  id: Id;
  a: Id;
  b: Id;
}

/**
 * The ids of the edges to hand to the layout engine reversed.
 *
 * `chain(id)` gives the groups holding `id`, outermost first, ending with
 * `id` itself; `orderOf(id)` gives its position in document order.
 */
export function edgesToReverse(
  edges: readonly CycleEdge[],
  chain: (id: Id) => Id[],
  orderOf: (id: Id) => number
): Set<Id> {
  const levels = new Map<string, LevelEdge[]>();
  for (const e of edges) {
    if (e.from === e.to) continue;
    const ca = chain(e.from);
    const cb = chain(e.to);
    let i = 0;
    while (i < ca.length && i < cb.length && ca[i] === cb[i]) i++;
    // One end holds the other: the edge stays inside a single sibling.
    if (i === ca.length || i === cb.length) continue;
    // Level keys are prefixed so a group id can never equal the root key.
    const key = i === 0 ? '' : `#${ca[i - 1]}`;
    let list = levels.get(key);
    if (!list) {
      list = [];
      levels.set(key, list);
    }
    list.push({ id: e.id, a: ca[i] as Id, b: cb[i] as Id });
  }
  const out = new Set<Id>();
  for (const list of levels.values()) reverseInLevel(list, orderOf, out);
  return out;
}

function reverseInLevel(
  list: LevelEdge[],
  orderOf: (id: Id) => number,
  out: Set<Id>
): void {
  const comp = components(list);
  const members = new Map<number, Id[]>();
  for (const [v, c] of comp) {
    const m = members.get(c);
    if (m) m.push(v);
    else members.set(c, [v]);
  }
  const byOrder = (p: Id, q: Id) => orderOf(p) - orderOf(q) || cmp(p, q);
  for (const [c, vs] of members) {
    if (vs.length < 2) continue;
    const inside = list.filter(x => comp.get(x.a) === c && comp.get(x.b) === c);
    const sorted = [...vs].sort(byOrder);
    const entry =
      list.find(x => comp.get(x.a) !== c && comp.get(x.b) === c)?.b ??
      (sorted[0] as Id);
    const next = new Map<Id, Id[]>();
    for (const x of inside) {
      const n = next.get(x.a);
      if (n) n.push(x.b);
      else next.set(x.a, [x.b]);
    }
    // 1: on the walk's stack; 2: finished.
    const state = new Map<Id, 1 | 2>();
    const back = new Set<string>();
    for (const start of [entry, ...sorted]) {
      if (state.has(start)) continue;
      const stack: { v: Id; i: number }[] = [{ v: start, i: 0 }];
      state.set(start, 1);
      while (stack.length > 0) {
        const top = stack[stack.length - 1] as { v: Id; i: number };
        const out = next.get(top.v) ?? [];
        if (top.i >= out.length) {
          state.set(top.v, 2);
          stack.pop();
          continue;
        }
        const w = out[top.i++] as Id;
        const s = state.get(w);
        if (s === 1) back.add(pairKey(top.v, w));
        else if (s === undefined) {
          state.set(w, 1);
          stack.push({ v: w, i: 0 });
        }
      }
    }
    for (const x of inside) if (back.has(pairKey(x.a, x.b))) out.add(x.id);
  }
}

function pairKey(a: Id, b: Id): string {
  return JSON.stringify([a, b]);
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Tarjan's strongly connected components, without recursion so long
 *  chains cannot overflow the stack. The component index of each vertex. */
function components(list: LevelEdge[]): Map<Id, number> {
  const next = new Map<Id, Id[]>();
  for (const { a, b } of list) {
    if (!next.has(a)) next.set(a, []);
    if (!next.has(b)) next.set(b, []);
    next.get(a)?.push(b);
  }
  let index = 0;
  let count = 0;
  const idx = new Map<Id, number>();
  const low = new Map<Id, number>();
  const onStack = new Set<Id>();
  const stack: Id[] = [];
  const comp = new Map<Id, number>();
  for (const root of next.keys()) {
    if (idx.has(root)) continue;
    const work: { v: Id; i: number }[] = [{ v: root, i: 0 }];
    idx.set(root, index);
    low.set(root, index++);
    stack.push(root);
    onStack.add(root);
    while (work.length > 0) {
      const top = work[work.length - 1] as { v: Id; i: number };
      const out = next.get(top.v) ?? [];
      if (top.i < out.length) {
        const w = out[top.i++] as Id;
        if (!idx.has(w)) {
          idx.set(w, index);
          low.set(w, index++);
          stack.push(w);
          onStack.add(w);
          work.push({ v: w, i: 0 });
        } else if (onStack.has(w))
          low.set(top.v, Math.min(low.get(top.v) ?? 0, idx.get(w) ?? 0));
        continue;
      }
      work.pop();
      const parent = work[work.length - 1];
      if (parent)
        low.set(
          parent.v,
          Math.min(low.get(parent.v) ?? 0, low.get(top.v) ?? 0)
        );
      if (low.get(top.v) === idx.get(top.v)) {
        let w: Id | undefined;
        do {
          w = stack.pop();
          if (w === undefined) break;
          onStack.delete(w);
          comp.set(w, count);
        } while (w !== top.v);
        count++;
      }
    }
  }
  return comp;
}
