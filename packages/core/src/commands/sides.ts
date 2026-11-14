/* Paint order with the lines in it. In a document that is not a sequence
   diagram the nodes are on two sides of the lines: ordinary nodes, painted
   above every line in `nodes` order whatever group holds them, and
   backdrops, painted beneath the lines with the frames, a paint layer per
   depth (the top level, then the members of the groups at each depth).
   The arrange commands move the selection within its side, as they always
   did; a press that finds the selection already at the edge of its side
   takes the nodes across the lines instead. */

import { backdropIds } from '../model/backdrop';
import type { DiagramDoc, DiagramGroup, Id } from '../model/types';
import type { Op } from '../ops/types';

/** Which of the four arrange commands: one step or all the way, back or
 *  front. */
export interface Arrange {
  front: boolean;
  /** All the way to the edge, rather than one step. */
  all: boolean;
}

/** One step of the chosen ids of `order`: each run of them trades places
 *  with the unchosen element next to it, so they keep their own order.
 *  @internal */
export function stepped(
  order: Id[],
  chosen: ReadonlySet<Id>,
  front: boolean
): Id[] {
  const out = order.slice();
  const n = out.length;
  for (let k = 0; k < n - 1; k++) {
    const i = front ? n - 2 - k : k + 1;
    const j = front ? i + 1 : i - 1;
    const a = out[i] as Id;
    const b = out[j] as Id;
    if (chosen.has(a) && !chosen.has(b)) {
      out[i] = b;
      out[j] = a;
    }
  }
  return out;
}

/** The chosen ids of `order` at one end, keeping their order.
 *  @internal */
export function stacked(
  order: Id[],
  chosen: ReadonlySet<Id>,
  front: boolean
): Id[] {
  const mine = order.filter(id => chosen.has(id));
  const rest = order.filter(id => !chosen.has(id));
  return front ? [...rest, ...mine] : [...mine, ...rest];
}

/** The ids of `full` in the slots `slots` replaced by `sub`, in order. */
function placed(full: Id[], slots: number[], sub: Id[]): void {
  slots.forEach((s, k) => {
    full[s] = sub[k] as Id;
  });
}

/** Moves the ids in `moving` (kept in their order) to `at(rest)`, an index
 *  into the list without them, or to where the first of them was when that
 *  gives undefined. */
function moveBlock(
  order: Id[],
  moving: readonly Id[],
  at: (rest: Id[], natural: number) => number
): Id[] {
  const set = new Set(moving);
  const first = order.findIndex(id => set.has(id));
  const rest = order.filter(id => !set.has(id));
  const natural = order.slice(0, first).filter(id => !set.has(id)).length;
  const to = at(rest, natural);
  rest.splice(to, 0, ...order.filter(id => set.has(id)));
  return rest;
}

/** What `nodesInOrder` gives: the new order and the nodes that crossed. */
export interface Arranged {
  order: Id[];
  /** Nodes sent behind the lines. */
  behind: Id[];
  /** Nodes brought in front of them. */
  front: Id[];
}

/**
 * The order of `doc.nodes` after an arrange command on `chosen` (the nodes
 * it moves, frames' contents included), with the nodes of `crossable` (those
 * chosen as themselves or through a group that is not drawn) taken across
 * the lines when their side's part of the selection is already at the edge.
 * Hidden nodes and nodes folded into a collapsed group are on the ordinary
 * side and move as before, but never cross and never keep the selection
 * from the edge.
 */
export function nodesInOrder(
  doc: DiagramDoc,
  chosen: ReadonlySet<Id>,
  crossable: ReadonlySet<Id>,
  how: Arrange
): Arranged {
  const order = doc.nodes.map(n => n.id);
  const groups = new Map<Id, DiagramGroup>();
  for (const g of doc.groups ?? []) if (!groups.has(g.id)) groups.set(g.id, g);
  const chain = (start: Id | undefined): DiagramGroup[] => {
    const out: DiagramGroup[] = [];
    const seen = new Set<Id>();
    for (let id = start; id !== undefined && !seen.has(id); ) {
      seen.add(id);
      const g = groups.get(id);
      if (!g) break;
      out.push(g);
      id = g.group;
    }
    return out;
  };
  const backdrops = backdropIds(doc);
  const drawn = new Set<Id>();
  /** The paint layer of each node: the depth of its group, -1 at the top. */
  const layer = new Map<Id, number>();
  for (const n of doc.nodes) {
    const up = chain(n.group);
    layer.set(n.id, up.length - 1);
    if (!n.hidden && !up.some(g => g.collapsed)) drawn.add(n.id);
  }
  const behind = (id: Id) => backdrops.has(id) && drawn.has(id);
  // The ordinary side, and the backdrops by layer, as slots of `order`.
  const ordinary: number[] = [];
  const layers = new Map<number, number[]>();
  order.forEach((id, i) => {
    if (!behind(id)) ordinary.push(i);
    else {
      const l = layer.get(id) as number;
      const list = layers.get(l);
      if (list) list.push(i);
      else layers.set(l, [i]);
    }
  });
  const next = order.slice();
  const move = how.all ? stacked : stepped;
  /** Whether the chosen drawn nodes of a side are at its edge already:
   *  nothing drawn and unchosen past them that way. */
  const atEdge = (ids: Id[], front: boolean): boolean => {
    const seq = front ? [...ids].reverse() : ids;
    let passed = false;
    for (const id of seq) {
      if (chosen.has(id)) {
        if (passed && drawn.has(id)) return false;
        continue;
      }
      if (drawn.has(id)) passed = true;
    }
    return true;
  };

  // The ordinary side.
  const o = ordinary.map(i => order[i] as Id);
  const oChosen = o.filter(id => chosen.has(id));
  const down: Id[] = [];
  if (!how.front && oChosen.length > 0 && atEdge(o, false))
    for (const id of oChosen)
      if (crossable.has(id) && drawn.has(id)) down.push(id);
  if (down.length === 0) placed(next, ordinary, move(o, chosen, how.front));

  // The backdrops, layer by layer.
  const up: Id[] = [];
  for (const slots of layers.values()) {
    const b = slots.map(i => order[i] as Id);
    if (!b.some(id => chosen.has(id))) continue;
    if (how.front && atEdge(b, true)) {
      const crossing = b.filter(id => chosen.has(id) && crossable.has(id));
      if (crossing.length > 0) {
        up.push(...crossing);
        continue;
      }
    }
    placed(next, slots, move(b, chosen, how.front));
  }

  let out = next;
  // Down: the front of the layer's backdrops for a step, its rear for all
  // the way.
  const byLayer = new Map<number, Id[]>();
  for (const id of down) {
    const l = layer.get(id) as number;
    const list = byLayer.get(l);
    if (list) list.push(id);
    else byLayer.set(l, [id]);
  }
  for (const [l, ids] of byLayer) {
    const same = (id: Id) => behind(id) && layer.get(id) === l;
    out = moveBlock(out, ids, (rest, natural) => {
      if (how.all) {
        const first = rest.findIndex(same);
        return first < 0 ? natural : Math.min(natural, first);
      }
      let last = -1;
      rest.forEach((id, i) => {
        if (same(id)) last = i;
      });
      return Math.max(natural, last + 1);
    });
  }
  // Up: the rear of the ordinary nodes for a step, their front for all
  // the way.
  if (up.length > 0) {
    const plain = (id: Id) => !behind(id) && drawn.has(id);
    out = moveBlock(out, up, (rest, natural) => {
      if (how.all) {
        let last = -1;
        rest.forEach((id, i) => {
          if (plain(id)) last = i;
        });
        return Math.max(natural, last + 1);
      }
      const first = rest.findIndex(plain);
      return first < 0 ? natural : Math.min(natural, first);
    });
  }
  return { order: out, behind: down, front: up };
}

/** The ops that set or clear the field of the nodes that crossed. */
export function crossingOps(a: Arranged): Op[] {
  return [
    ...a.behind.map(
      (id): Op => ({ op: 'update', id, set: { backdrop: true } })
    ),
    ...a.front.map((id): Op => ({ op: 'update', id, unset: ['backdrop'] })),
  ];
}
