/* @drawsmith/dom/make-room: room round a shape that grew. When a person's
   edit makes a node taller (a longer label from the canvas field or the
   inspector, a row added to a table, an icon or a text setting), the
   shapes below it that a person placed move down by as much, as part of
   the same undo step. When an edit makes a stack or a region larger (a
   card, a topic, a participant or a message added, a label in it grown),
   the shapes on each side it grew on move away by as much. It is an ordinary extension, off unless a host
   passes it in `extensions`, and an entry of its own, so an editor that
   does not make room never loads it.

   It uses only what every extension is given: it keeps the last picture
   shown while no gesture was open, and when the next one shows a
   person's change it compares the two, asks `makeRoomPlan` what moves,
   and joins the moves to the step that made the change. Nothing is worked
   out while a drag or a typed edit is still open, so the work is done
   once per edit, when it ends. */

import type {
  DiagramDoc,
  DiagramGroup,
  Geometry,
  Id,
  Point,
  Rect,
} from '@drawsmith/core';
import { isSeated, seatsMembers } from '@drawsmith/core/document';
import {
  applyOps,
  type Command,
  moveBy,
  type Op,
  policyAllows,
} from '@drawsmith/core/edit';
import {
  type Grown,
  makeRoomPlan,
  type RoomPlan,
} from '@drawsmith/core/make-room';
import type { EditorExtension, ShownPicture } from './session/extension';

/** A picture kept as it was shown, with its boxes by id. */
interface Kept {
  doc: DiagramDoc;
  geometry: Geometry;
  nodes: Map<Id, Rect>;
  groups: Map<Id, Rect>;
}

/** Fields that place, size, turn or mirror a node and say nothing of
 *  what it holds. */
const PLACE_FIELDS: ReadonlySet<string> = new Set([
  'x',
  'y',
  'w',
  'h',
  'angle',
  'flipX',
  'flipY',
  'group',
]);

const EPS = 0.01;
const bottom = (r: Rect): number => r.y + r.h;

/** A copy of the picture shown, which the session goes on changing. */
function keep(shown: ShownPicture): Kept {
  const g = shown.geometry;
  const geometry: Geometry = {
    nodes: g.nodes.slice(),
    groups: g.groups.slice(),
    edges: [],
    ...(g.regions ? { regions: g.regions.slice() } : {}),
    bounds: g.bounds,
  };
  const nodes = new Map<Id, Rect>(geometry.nodes.map(b => [b.id, b]));
  const groups = new Map<Id, Rect>();
  for (const b of geometry.groups) groups.set(b.id, b);
  for (const r of geometry.regions ?? []) {
    const f = groups.get(r.id);
    groups.set(r.id, f ? around(f, r) : r);
  }
  return { doc: shown.doc, geometry, nodes, groups };
}

function around(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  };
}

/** Whether two elements differ in a field other than `fields`. */
function changedBeyond(
  a: object,
  b: object,
  fields: ReadonlySet<string>
): boolean {
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  for (const k of new Set([...Object.keys(ra), ...Object.keys(rb)]))
    if (!fields.has(k) && ra[k] !== rb[k]) return true;
  return false;
}

/** Whether a node changed in what it holds or how it looks, not only in
 *  where it is or how big it was made. */
const contentChanged = (a: object, b: object): boolean =>
  changedBeyond(a, b, PLACE_FIELDS);

/** Whether a group places what it holds: a stack, or a region whose rule
 *  seats its members. */
const places = (g: DiagramGroup): boolean =>
  g.layout?.name === 'stack' || seatsMembers(g.layout?.name);

/** The groups round each element of `doc`, by id. */
function parentsOf(doc: DiagramDoc): Map<Id, Id> {
  const parent = new Map<Id, Id>();
  for (const el of [...doc.nodes, ...(doc.groups ?? [])])
    if (el.group !== undefined) parent.set(el.id, el.group);
  return parent;
}

/** Whether `id` lies in `group`, at any depth. */
function inside(parent: Map<Id, Id>, id: Id, group: Id): boolean {
  for (let at = parent.get(id); at !== undefined; at = parent.get(at))
    if (at === group) return true;
  return false;
}

/** The box a group is drawn in: its frame or region, else the box round
 *  what it holds. */
function groupBox(k: Kept, parent: Map<Id, Id>, id: Id): Rect | undefined {
  const own = k.groups.get(id);
  if (own) return own;
  let out: Rect | undefined;
  for (const [el, b] of [...k.nodes, ...k.groups])
    if (inside(parent, el, id)) out = out ? around(out, b) : b;
  return out;
}

/** Whether anything `group` holds, or the lines between what it holds,
 *  changed from `was` to `now` in more than its place. */
function heldChanged(
  was: DiagramDoc,
  now: DiagramDoc,
  group: Id,
  before: Map<Id, Id>,
  after: Map<Id, Id>
): boolean {
  const mine = (doc: DiagramDoc, parent: Map<Id, Id>) => {
    const out = new Map<Id, object>();
    for (const el of [...doc.nodes, ...(doc.groups ?? [])])
      if (el.id === group || inside(parent, el.id, group)) out.set(el.id, el);
    for (const e of doc.edges)
      if (out.has(e.from) || out.has(e.to)) out.set(`edge:${e.id}`, e);
    return out;
  };
  const a = mine(was, before);
  const b = mine(now, after);
  if (a.size !== b.size) return true;
  for (const [id, el] of b) {
    const o = a.get(id);
    if (!o || (o !== el && contentChanged(o, el))) return true;
  }
  return false;
}

/** The shapes a change from `was` to `now` made larger: each node made
 *  taller by what it holds, and each outermost stack or region (one no
 *  rule seats) whose drawn box grew on any side because what it holds
 *  changed, while it stayed where it was. */
function grownBetween(was: Kept, now: Kept): Grown[] {
  const before = new Map(was.doc.nodes.map(n => [n.id, n]));
  const out = new Map<Id, Grown>();
  for (const n of now.doc.nodes) {
    const o = before.get(n.id);
    if (!o || o === n || o.x !== n.x || o.y !== n.y || o.w !== n.w) continue;
    if (isSeated(now.doc, n.id) || !contentChanged(o, n)) continue;
    const b0 = was.nodes.get(n.id);
    const b1 = now.nodes.get(n.id);
    if (!b0 || !b1 || bottom(b1) <= bottom(b0) + EPS) continue;
    out.set(n.id, { id: n.id, before: b0, after: b1 });
  }
  const groupsBefore = new Map((was.doc.groups ?? []).map(g => [g.id, g]));
  const pBefore = parentsOf(was.doc);
  const pAfter = parentsOf(now.doc);
  for (const g of now.doc.groups ?? []) {
    const o = groupsBefore.get(g.id);
    if (!o || !places(g) || isSeated(now.doc, g.id)) continue;
    // A stack or region moved is not one that grew.
    if (o.x !== g.x || o.y !== g.y) continue;
    if (!heldChanged(was.doc, now.doc, g.id, pBefore, pAfter)) continue;
    const b0 = groupBox(was, pBefore, g.id);
    const b1 = groupBox(now, pAfter, g.id);
    if (!b0 || !b1) continue;
    if (
      b1.x < b0.x - EPS ||
      b1.y < b0.y - EPS ||
      b1.x + b1.w > b0.x + b0.w + EPS ||
      bottom(b1) > bottom(b0) + EPS
    )
      out.set(g.id, { id: g.id, before: b0, after: b1 });
  }
  return [...out.values()];
}

/** Whether a change from `was` to `doc` only wrote the bounds of stacks
 *  and regions, as the session does when it draws one larger after an
 *  edit, so the edit it follows is still a person's own. */
function boundsOnly(was: DiagramDoc, doc: DiagramDoc): boolean {
  if (was.nodes !== doc.nodes && !sameItems(was.nodes, doc.nodes)) return false;
  if (was.edges !== doc.edges && !sameItems(was.edges, doc.edges)) return false;
  const a = was.groups ?? [];
  const b = doc.groups ?? [];
  if (a.length !== b.length) return false;
  return b.every((g, i) => {
    const o = a[i] as DiagramGroup;
    if (o === g) return true;
    return o.id === g.id && !!g.layout && !changedBeyond(o, g, BOUNDS);
  });
}

const BOUNDS: ReadonlySet<string> = new Set(['x', 'y', 'w', 'h']);

function sameItems(a: readonly object[], b: readonly object[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/** What the room step is given. */
interface RoomArgs {
  plan: RoomPlan;
  /** The boxes as drawn now, by id, for the bends a move keeps. */
  boxes: Record<Id, Rect>;
}

/** Applies a plan: each frame that keeps its own size made larger, then
 *  each amount moved as a drag of that much moves it, lines and their
 *  bends following. */
const room: Command<RoomArgs> = (ctx, { plan, boxes }) => {
  let doc = ctx.doc;
  const ops: Op[] = [];
  const add = (more: readonly Op[]): boolean => {
    if (more.length === 0) return true;
    const r = applyOps(doc, more);
    if (!r.ok) return false;
    doc = r.doc;
    ops.push(...more);
    return true;
  };
  if (ctx.ignorePolicy || policyAllows(ctx.policy, 'resize'))
    for (const s of plan.stretches) {
      const g = doc.groups?.find(x => x.id === s.id);
      if (
        g?.x !== undefined &&
        g.y !== undefined &&
        g.w !== undefined &&
        g.h !== undefined &&
        !add([
          {
            op: 'update',
            id: s.id,
            set: {
              x: g.x - s.left,
              y: g.y - s.top,
              w: g.w + s.left + s.right,
              h: g.h + s.top + s.bottom,
            },
          },
        ])
      )
        return { ops: [] };
    }
  const byAmount = new Map<string, { by: Point; ids: Id[] }>();
  for (const m of plan.moves) {
    const key = `${m.by.x},${m.by.y}`;
    const same = byAmount.get(key);
    if (same) same.ids.push(m.id);
    else byAmount.set(key, { by: m.by, ids: [m.id] });
  }
  const parent = new Map<Id, Id>();
  for (const el of [...doc.nodes, ...(doc.groups ?? [])])
    if (el.group !== undefined) parent.set(el.id, el.group);
  const drawn = { ...boxes };
  const amounts = [...byAmount.values()].sort(
    (a, b) => a.by.y - b.by.y || a.by.x - b.by.x
  );
  for (const { by, ids } of amounts) {
    const r = moveBy({ ...ctx, doc }, { ids, by, boxes: drawn });
    if (!add(r.ops)) return { ops: [] };
    // What moved is drawn lower for the next amount's lines.
    const moved = new Set(ids);
    for (const id of Object.keys(drawn)) {
      let at: Id | undefined = id;
      while (at !== undefined && !moved.has(at)) at = parent.get(at);
      const b = drawn[id];
      if (at !== undefined && b)
        drawn[id] = { ...b, x: b.x + by.x, y: b.y + by.y };
    }
  }
  return { ops };
};

/** Moves the shapes below a node down when a person's edit makes it
 *  taller, as part of the same undo step: what lies below its old bottom
 *  edge and overlaps it from side to side, and in turn what lies below
 *  those, each by as much as keeps the gap it had (see `makeRoomPlan`).
 *  A stack or region an edit makes larger moves the shapes on each side
 *  it grew on away from it the same way. Nothing moves back when either
 *  gets smaller again. Pass it in `extensions` to turn it on. */
export const makeRoom: EditorExtension = (_element, store, ctx) => {
  let latest: ShownPicture | null = null;
  let settled: Kept | null = null;
  // Whether every change since the picture kept was a person's own.
  let byPerson = true;
  let pending = false;
  let off = false;

  function check(): void {
    const state = store.getState();
    const shown = latest;
    if (state.gesture || !shown || shown.doc !== state.doc) return;
    if (settled?.doc === state.doc) return;
    const was = settled;
    const person = byPerson;
    settled = keep(shown);
    byPerson = true;
    if (!was || !person) return;
    const grown = grownBetween(was, settled);
    if (grown.length === 0) return;
    const plan = makeRoomPlan(state.doc, was.geometry, grown, state);
    if (plan.moves.length === 0 && plan.stretches.length === 0) return;
    const boxes: Record<Id, Rect> = {};
    for (const [id, b] of settled.nodes) boxes[id] = b;
    for (const [id, b] of settled.groups) boxes[id] = b;
    const version = state.version;
    // Once the store and the session are done telling of this change.
    pending = true;
    queueMicrotask(() => {
      pending = false;
      if (off || store.getState().gesture) return;
      store.run(
        room,
        { plan, boxes },
        { merge: true, ifVersion: version, needs: ['move'] }
      );
    });
  }

  const offChange = store.onChange(event => {
    // The bounds the session writes on a stack or region it drew larger
    // after an edit are part of that edit.
    if (
      event.source !== 'user' &&
      !(event.source === 'layout' && boundsOnly(event.previous, event.doc))
    )
      byPerson = false;
  });
  const offStore = store.subscribe(check);
  const offShown = ctx.onShown(shown => {
    latest = shown;
    // The same document drawn again (routes settled, a new theme) is the
    // picture to compare with from now on.
    if (!pending && settled?.doc === shown.doc && !store.getState().gesture)
      settled = keep(shown);
    check();
  });
  return () => {
    off = true;
    offShown();
    offStore();
    offChange();
  };
};
