// Moving the selection from element to element by key, as plain functions
// of the document and where things are drawn, so the rules are tested
// without a browser.
//
// The walk goes level by level, with the same units a click selects: at
// the top, each node, each drawn frame and each group that is not drawn
// is one stop; going inside a frame walks its members, and going inside a
// group that is not drawn enters it, as a double click does. An edge
// belongs to the innermost group holding both its ends. Within a level
// the stops come in reading order: rows from the top, each read left to
// right (right to left when the diagram runs that way), every edge just
// after the element it leaves; a sequence diagram reads its lifelines
// left to right and then everything else from the top, so messages come
// in time order; a mind map reads its tree from the root, each branch
// line just before the topic it leads to. A level is read by the diagram
// its members belong to, so a mind map or a sequence diagram that is a
// region of a free canvas is read inside as the whole diagram is. Only what is drawn is reached:
// hidden elements and the members of a collapsed frame are not. In a mind
// map the directions follow the tree as drawn: outwards to the nearest
// child, inwards to the parent, up and down to the nearest sibling drawn
// that way, and only then to whatever is nearest.

import type {
  DiagramDoc,
  DiagramEdge,
  Geometry,
  HostLayouts,
  Id,
  Point,
  Rect,
} from '@drawsmith/core';
import {
  ancestors,
  type EditingModel,
  editingOf,
  lookup,
  unitOf,
} from '@drawsmith/core/edit';
import { seatsMembers } from '@drawsmith/core/svg';

/** A way the selection can move. */
export type WalkMove =
  | 'next'
  | 'previous'
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'inside'
  | 'outside'
  | 'edge';

/** Where things are drawn, as the walk reads them: a `Picture` is one. */
export interface WalkPlaces {
  /** What is drawn: nodes, frames and edges. */
  readonly geometry: Geometry;
  /** The box of a node or of a group, whether its frame is drawn or not. */
  box(id: Id): Rect | undefined;
}

/** Where a walk ends. */
export interface WalkResult {
  selection: Id[];
  entered: Id | null;
  /** The element the walk is at, which the next move starts from. */
  at: Id;
}

/** The groups round an element, innermost first. An edge's are those
 *  round both its ends, starting with the innermost that holds both. */
function around(doc: DiagramDoc, id: Id): Id[] {
  const found = lookup(doc, id);
  if (found?.kind !== 'edge') return ancestors(doc, id);
  const chain = (end: Id): Id[] =>
    lookup(doc, end)?.kind === 'group'
      ? [end, ...ancestors(doc, end)]
      : ancestors(doc, end);
  const from = chain(found.el.from);
  const to = new Set(chain(found.el.to));
  const i = from.findIndex(g => to.has(g));
  return i < 0 ? [] : from.slice(i);
}

/** The level an element sits at: the group round it, or null for the
 *  top. */
function levelOf(doc: DiagramDoc, id: Id): Id | null {
  return around(doc, id)[0] ?? null;
}

/** The stop at `level` that holds `id` (the element itself when it sits
 *  there), or undefined when it is not inside `level`. */
function stopAt(doc: DiagramDoc, id: Id, level: Id | null): Id | undefined {
  const chain = [id, ...around(doc, id)];
  const i = level === null ? chain.length : chain.indexOf(level);
  return i > 0 ? chain[i - 1] : undefined;
}

interface Item {
  id: Id;
  x: number;
  y: number;
  w: number;
  h: number;
}

function edgeBox(id: Id, points: readonly Point[]): Item {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { id, x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Boxes in rows from the top, two boxes sharing a row when their
 *  middles are closer than half the shorter of them, each row read left
 *  to right, or right to left with `rtl`. */
function inRows(items: Item[], rtl: boolean): Id[] {
  const mid = (b: Item) => b.y + b.h / 2;
  const sorted = items.slice().sort((a, b) => mid(a) - mid(b) || a.x - b.x);
  const out: Id[] = [];
  let row: Item[] = [];
  const flush = () => {
    row.sort((a, b) => (rtl ? b.x + b.w - (a.x + a.w) : a.x - b.x));
    for (const b of row) out.push(b.id);
    row = [];
  };
  for (const b of sorted) {
    const first = row[0];
    if (first && mid(b) - mid(first) > Math.min(first.h, b.h) / 2) flush();
    row.push(b);
  }
  flush();
  return out;
}

/** The stops at `level` in reading order (see the top of this file). */
export function readingOrder(
  doc: DiagramDoc,
  places: WalkPlaces,
  level: Id | null,
  host?: HostLayouts
): Id[] {
  const g = places.geometry;
  const rtl = doc.direction === 'RL';
  const boxOf = boxesOf(places);
  const item = (id: Id): Item => ({
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    ...boxOf(id),
    id,
  });
  const edges = new Map(doc.edges.map(e => [e.id, e]));
  const once = (ids: Iterable<Id>): Id[] => {
    const out = new Set<Id>();
    for (const id of ids) {
      const stop = stopAt(doc, id, level);
      if (stop !== undefined) out.add(stop);
    }
    return [...out];
  };
  const stops = once([...g.nodes, ...g.groups, ...g.edges].map(b => b.id));
  const model = modelAt(doc, level, stops, host);
  if (model === 'sequence') {
    const heads = new Set(
      doc.nodes.filter(n => n.shape === 'lifeline').map(n => n.id)
    );
    return [
      ...inRows(
        stops
          .filter(id => heads.has(id))
          .map(id => ({ ...item(id), y: 0, h: 0 })),
        rtl
      ),
      ...inRows(stops.filter(id => !heads.has(id)).map(item), rtl),
    ];
  }
  if (model === 'mindmap') {
    // The tree from each root, as the radial layout reads it, along the
    // lines drawn at this level: a line from outside a map region does
    // not make the topic it ends on a branch.
    const drawn = new Set(g.edges.map(e => e.id));
    const leaving = new Map<Id, DiagramEdge[]>();
    const pointed = new Set<Id>();
    for (const e of doc.edges)
      if (drawn.has(e.id) && levelOf(doc, e.id) === level) {
        leaving.set(e.from, [...(leaving.get(e.from) ?? []), e]);
        if (e.from !== e.to) pointed.add(e.to);
      }
    const out: Id[] = [];
    const seen = new Set<Id>();
    const visit = (id: Id): void => {
      if (seen.has(id)) return;
      seen.add(id);
      out.push(id);
      for (const e of leaving.get(id) ?? [])
        if (!seen.has(e.to)) {
          out.push(e.id);
          visit(e.to);
        }
    };
    for (const b of g.nodes) if (!pointed.has(b.id)) visit(b.id);
    for (const b of g.nodes) visit(b.id);
    return once([...out, ...stops]);
  }
  // Boxes in rows, each edge just after the stop it leaves.
  const after = new Map<Id, Id[]>();
  const lone: Id[] = [];
  for (const id of stops) {
    const e = edges.get(id);
    if (!e) continue;
    const at = stopAt(doc, e.from, level) ?? stopAt(doc, e.to, level);
    if (at === undefined) lone.push(id);
    else after.set(at, [...(after.get(at) ?? []), id]);
  }
  const boxes = stops.filter(id => !edges.has(id)).map(item);
  return [
    ...inRows(boxes, rtl).flatMap(id => [id, ...(after.get(id) ?? [])]),
    ...lone,
  ];
}

/**
 * The model of editing the stops at `level` are read by: the canvas's at
 * the top, else the one the members there answer to, so a mind map or a
 * sequence diagram that is a region of a free canvas is walked as the
 * whole diagram would be.
 */
function modelAt(
  doc: DiagramDoc,
  level: Id | null,
  stops: readonly Id[],
  host: HostLayouts | undefined
): EditingModel | null {
  if (level === null) return editingOf(doc, null, host).model;
  const member = stops.find(id => lookup(doc, id)?.kind === 'node');
  return member === undefined ? null : editingOf(doc, member, host).model;
}

/** The box of each element as drawn: a node's or a group's, or the box
 *  round an edge's line. */
export function boxesOf(places: WalkPlaces): (id: Id) => Rect | undefined {
  const edges = new Map(places.geometry.edges.map(e => [e.id, e.points]));
  return id => {
    const points = edges.get(id);
    return points ? edgeBox(id, points) : places.box(id);
  };
}

/**
 * In a mind map, where a move in direction `way` from node `here` goes by
 * the tree: away from its parent to the child drawn nearest level with
 * it, towards its parent to the parent, and up or down to the nearest
 * sibling drawn that way on the same side. Undefined when the tree has
 * nowhere that way, so the move goes to whatever is nearest.
 */
function treeStep(
  doc: DiagramDoc,
  places: WalkPlaces,
  here: Id,
  way: readonly [number, number]
): Id | undefined {
  const drawn = new Set(places.geometry.edges.map(e => e.id));
  const nodes = new Set(places.geometry.nodes.map(n => n.id));
  const kids = new Map<Id, Id[]>();
  const up = new Map<Id, Id>();
  const level = levelOf(doc, here);
  for (const e of doc.edges) {
    if (!drawn.has(e.id) || e.from === e.to || !nodes.has(e.to)) continue;
    // Only the tree's own lines: one from outside its region is no branch.
    if (levelOf(doc, e.id) !== level) continue;
    if (up.has(e.to) || !nodes.has(e.from)) continue;
    up.set(e.to, e.from);
    kids.set(e.from, [...(kids.get(e.from) ?? []), e.to]);
  }
  const parent = up.get(here);
  const children = kids.get(here) ?? [];
  const box = (id: Id) => places.box(id);
  const a = box(here);
  if (!a) return undefined;
  const cx = (r: Rect) => r.x + r.w / 2;
  const cy = (r: Rect) => r.y + r.h / 2;
  const pb = parent === undefined ? undefined : box(parent);
  const nearest = (ids: readonly Id[], keep: (b: Rect) => boolean) => {
    let best: Id | undefined;
    let d = Number.POSITIVE_INFINITY;
    for (const id of ids) {
      const b = box(id);
      if (!b || !keep(b)) continue;
      // The nearest level with it; of two as near, the first in order.
      const dist = Math.abs(cy(b) - cy(a));
      if (dist < d - 0.5) {
        d = dist;
        best = id;
      }
    }
    return best;
  };
  if (way[0] !== 0) {
    if (pb && Math.sign(cx(pb) - cx(a)) === way[0]) return parent;
    return nearest(children, b => Math.sign(cx(b) - cx(a)) === way[0]);
  }
  if (parent === undefined || !pb) return undefined;
  const side = Math.sign(cx(a) - cx(pb));
  const sibs = (kids.get(parent) ?? []).filter(id => id !== here);
  return nearest(
    sibs,
    b => Math.sign(cx(b) - cx(pb)) === side && (cy(b) - cy(a)) * way[1] > 0
  );
}

const DIRECTIONS: Partial<Record<WalkMove, [number, number]>> = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1],
};

/** The group a selection at `level` has entered: the innermost group
 *  that is not drawn, from `level` outwards. */
function enteredAt(doc: DiagramDoc, level: Id | null): Id | null {
  if (level === null) return null;
  for (const g of [level, ...ancestors(doc, level)]) {
    const found = lookup(doc, g);
    if (found?.kind === 'group' && found.el.frame === false) return g;
  }
  return null;
}

/**
 * Where the selection goes on `move` from `at` (the element the last
 * walk reached, or else the last selected): to the next or previous stop
 * at its level in reading order, going round at the ends; to the nearest
 * stop in a direction, by the middles of their boxes, within about 60
 * degrees either side of it, a stop off to the side counting twice its
 * distance; inside a frame or a group that is not
 * drawn, to its first stop; outside, to the group round it (from a
 * member of a region, to the region, and from a region on the canvas, to
 * the canvas, with nothing selected); or along an
 * edge, from an edge to its end, and from anything else along the edges
 * it has (leaving first, then arriving, in document order), the next one
 * each time (`turns` keeps count per element). With nothing selected,
 * every move but `outside` selects the first stop (`previous`, the last).
 * With `extend`, the stop is added to the selection. Null when the
 * selection would not move. `host` is what the host says about layout
 * (the store's state), which decides whether the diagram is walked as a
 * mind map.
 */
export function walkSelection(
  doc: DiagramDoc,
  places: WalkPlaces,
  state: { selection: readonly Id[]; entered: Id | null },
  at: Id | null,
  move: WalkMove,
  extend: boolean,
  turns: Map<Id, number>,
  host?: HostLayouts
): WalkResult | null {
  const from =
    at !== null && state.selection.includes(at)
      ? at
      : (state.selection.at(-1) ?? null);
  let to: Id | undefined;
  let level: Id | null;
  if (from === null || !lookup(doc, from)) {
    if (move === 'outside') return null;
    level = state.entered;
    const stops = readingOrder(doc, places, level, host);
    to = move === 'previous' ? stops.at(-1) : stops[0];
  } else if (move === 'inside') {
    level = from;
    to = readingOrder(doc, places, from, host)[0];
  } else if (move === 'outside') {
    to = levelOf(doc, from) ?? undefined;
    level = to === undefined ? null : levelOf(doc, to);
    // A region on the canvas is a diagram of its own: out of it is the
    // canvas, with nothing selected.
    const found = lookup(doc, from);
    if (
      to === undefined &&
      found?.kind === 'group' &&
      seatsMembers(found.el.layout?.name)
    )
      return { selection: [], entered: null, at: from };
  } else if (move === 'edge') {
    const found = lookup(doc, from);
    if (found?.kind === 'edge') to = found.el.to;
    else {
      const drawn = new Set(places.geometry.edges.map(e => e.id));
      const edges = [
        ...doc.edges.filter(e => e.from === from && drawn.has(e.id)),
        ...doc.edges.filter(
          e => e.to === from && e.from !== from && drawn.has(e.id)
        ),
      ];
      const turn = turns.get(from) ?? 0;
      const e = edges[turn % edges.length];
      if (e) {
        turns.set(from, turn + 1);
        to = e.from === from ? e.to : e.from;
      }
    }
    if (to !== undefined) to = unitOf(doc, to, state.entered);
    level = to === undefined ? null : levelOf(doc, to);
  } else {
    level = levelOf(doc, from);
    const stops = readingOrder(doc, places, level, host);
    const here = stopAt(doc, from, level) ?? from;
    const i = stops.indexOf(here);
    const way = DIRECTIONS[move];
    if (!way) {
      const n = stops.length;
      to = stops[(i + (move === 'next' ? 1 : n - 1)) % n];
    } else {
      const boxOf = boxesOf(places);
      const a = boxOf(here);
      if (
        editingOf(doc, here, host).model === 'mindmap' &&
        lookup(doc, here)?.kind === 'node'
      )
        to = treeStep(doc, places, here, way);
      let best = to === undefined ? Number.POSITIVE_INFINITY : -1;
      for (const id of stops) {
        const b = id === here || !a ? undefined : boxOf(id);
        if (!a || !b) continue;
        const dx = b.x + b.w / 2 - (a.x + a.w / 2);
        const dy = b.y + b.h / 2 - (a.y + a.h / 2);
        const ahead = dx * way[0] + dy * way[1];
        const aside = Math.abs(dx * way[1] - dy * way[0]);
        const score = ahead + 2 * aside;
        if (ahead > 0 && aside <= 2 * ahead && score < best) {
          best = score;
          to = id;
        }
      }
    }
  }
  if (to === undefined || (to === from && !extend)) return null;
  const selection = extend
    ? state.selection.includes(to)
      ? state.selection.slice()
      : [...state.selection, to]
    : [to];
  return {
    selection,
    entered: extend ? state.entered : enteredAt(doc, level),
    at: to,
  };
}
