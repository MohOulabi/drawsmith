/* Making room round a shape that grew. When a person's edit makes a node
   taller (a longer label, a row added to a table), the shapes below it
   that a person placed are moved down by as much as it grew, so the gap
   each had to what is above it stays. When an edit makes a stack or a
   region larger (a card, a topic or a participant added), the shapes on
   each side it grew on are moved away the same way. This file works out
   which move and by how much, from the document and where everything was
   drawn, and changes nothing: the editing session applies the moves.

   The canvas is read as scopes: the canvas itself, and each group that a
   grown element sits in. Within a scope the units are its direct members,
   a group counting as one box that moves with all it holds. A group grows
   by as much as what it holds went out on each side, which pushes the
   members of the scope round it in turn. Each way is worked out as if it
   were down, on boxes turned so that it is. */

import {
  editingOf,
  isBackdrop,
  isSeated,
  lockedBy,
  seatsMembers,
} from '../document';
import type { Geometry, Rect } from '../geometry/types';
import type { DiagramDoc, DiagramGroup, Id, Point } from '../model/types';
import type { HostLayouts } from '../parts/layouts';
import { rotatedBounds } from '../svg';

/** An element drawn larger than it was: a node made taller, or a stack
 *  or region that grew, with its box before and after. */
export interface Grown {
  /** The node or group. */
  readonly id: Id;
  /** Where it was drawn before the edit. */
  readonly before: Rect;
  /** Where it is drawn after the edit. */
  readonly after: Rect;
}

/** One element moved to make room. */
export interface RoomMove {
  /** The node or group that moves, with all it holds. */
  readonly id: Id;
  /** How far it moves, right and down, in whole canvas units: down for
   *  room below, and any way for room beside a region. */
  readonly by: Point;
}

/** One frame made larger to keep holding what moved inside it, by how
 *  far each of its sides goes out, in whole canvas units. */
export interface RoomStretch {
  /** A group that stores its own bounds. */
  readonly id: Id;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** What making room does: what moves, and which frames that keep their
 *  own size are made larger. Both empty when nothing needs to. */
export interface RoomPlan {
  /** The elements that move, in document order. A member of a group
   *  that moves is listed only with how far it moves within it. */
  readonly moves: readonly RoomMove[];
  /** The frames with bounds of their own that grow, in document order. */
  readonly stretches: readonly RoomStretch[];
}

/** Below this, two edges are the same. */
const EPS = 0.01;

/** The canvas, as a scope. */
const CANVAS = '';

/** How far each side of a box went out. */
interface Sides {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const NO_SIDES: Readonly<Sides> = { top: 0, right: 0, bottom: 0, left: 0 };

interface Unit {
  id: Id;
  /** The box before the edit. */
  box: Rect;
  /** The box it pushes over: a grown element's box before and after
   *  together. */
  span: Rect;
  /** How far it moves within its scope. */
  shift: Point;
  /** How far each side reaches out besides the shift. */
  grow: Sides;
  /** Whether it may move. One that may not holds back what lies beyond
   *  it. */
  movable: boolean;
}

/**
 * One way room is made, read as pushing down: `turn` gives a box as it is
 * seen with that way pointing down, `side` the side that pushes, and
 * `axis` and `sign` how a push seen as down is a move on the canvas.
 */
interface Way {
  turn(r: Rect): Rect;
  side: keyof Sides;
  axis: 'x' | 'y';
  sign: 1 | -1;
}

const WAYS: readonly Way[] = [
  { turn: r => r, side: 'bottom', axis: 'y', sign: 1 },
  {
    turn: r => ({ x: r.x, y: -(r.y + r.h), w: r.w, h: r.h }),
    side: 'top',
    axis: 'y',
    sign: -1,
  },
  {
    turn: r => ({ x: r.y, y: r.x, w: r.h, h: r.w }),
    side: 'right',
    axis: 'x',
    sign: 1,
  },
  {
    turn: r => ({ x: r.y, y: -(r.x + r.w), w: r.h, h: r.w }),
    side: 'left',
    axis: 'x',
    sign: -1,
  },
];

const bottom = (r: Rect): number => r.y + r.h;

/** Whether a group stacks its members. */
const isStack = (g: DiagramGroup): boolean => g.layout?.name === 'stack';

/** The rule a group lays its members out with, if any. */
const ruleOf = (g: DiagramGroup) => g.layout?.name;

/** A whole number of units at least `v`, ignoring rounding noise. */
const wholeUp = (v: number): number => Math.max(0, Math.ceil(v - EPS));

/** How far each side of `after` lies outside `before`. */
function grownSides(before: Rect, after: Rect): Sides {
  return {
    top: wholeUp(before.y - after.y),
    right: wholeUp(after.x + after.w - (before.x + before.w)),
    bottom: wholeUp(bottom(after) - bottom(before)),
    left: wholeUp(before.x - after.x),
  };
}

/**
 * Which elements move, and by how much, to make room round the elements
 * of `grown` that a person's edit made larger.
 *
 * `doc` is the document after the edit and `geometry` where everything
 * was drawn before it. A grown node makes room below itself only: every
 * node, frame and region whose box lies below its old bottom edge and
 * overlaps it from side to side moves down by as much as that edge moved,
 * and so in turn does whatever lies below those, so the gap each had is
 * kept. Things beside it stay. A grown stack or region (a group in
 * `grown`) makes room on each side that went out, the same way: what lies
 * beyond that side and overlaps the group across moves away by as much,
 * in a chain, and a side that did not go out pushes nothing. A group
 * moves with all it holds, and grows by as much as what it holds went out
 * on each side, which makes room round the group in turn; a frame that
 * stores its own bounds is made larger by that much, keeping the room it
 * had round what it holds.
 *
 * Only what a person places moves. A member of a stack or of a region
 * whose rule seats it, an element of a document a layout places, a node
 * with no place of its own, a backdrop and a hidden element never move;
 * a locked element (by itself or through a group round it) does not move
 * either, and what lies beyond it in the same column or row stays too.
 * Nothing moves back. `host` is what the host says about layout, as a
 * store's state holds it.
 */
export function makeRoomPlan(
  doc: DiagramDoc,
  geometry: Geometry,
  grown: readonly Grown[],
  host?: HostLayouts
): RoomPlan {
  const none: RoomPlan = { moves: [], stretches: [] };
  const groups = new Map<Id, DiagramGroup>(
    (doc.groups ?? []).map(g => [g.id, g])
  );
  // A node pushes only down; a stack or region every way it grew.
  const growing = new Map<Id, Grown & { sides: Sides }>();
  for (const g of grown) {
    const all = grownSides(g.before, g.after);
    const sides = groups.has(g.id) ? all : { ...NO_SIDES, bottom: all.bottom };
    if (sides.top + sides.right + sides.bottom + sides.left > 0)
      growing.set(g.id, { ...g, sides });
  }
  if (growing.size === 0) return none;

  const parent = new Map<Id, Id>();
  for (const el of [...doc.nodes, ...(doc.groups ?? [])])
    if (el.group !== undefined && groups.has(el.group))
      parent.set(el.id, el.group);

  /** A group whose members are placed by its rule, or hidden in it. */
  const closed = (g: DiagramGroup): boolean =>
    g.collapsed === true || isStack(g) || seatsMembers(ruleOf(g));

  // Only scopes on the way from a grown element to the canvas change.
  const open = new Set<Id>();
  for (const id of [...growing.keys()]) {
    const path: Id[] = [];
    let ok = !isSeated(doc, id);
    for (let at = parent.get(id); ok && at !== undefined; at = parent.get(at)) {
      const g = groups.get(at) as DiagramGroup;
      if (closed(g)) ok = false;
      else path.push(at);
    }
    if (ok) for (const at of path) open.add(at);
    else growing.delete(id);
  }
  if (growing.size === 0) return none;

  const nodeBoxes = new Map<Id, Rect>();
  for (const b of geometry.nodes) nodeBoxes.set(b.id, rotatedBounds(b));
  const frameBoxes = new Map<Id, Rect>();
  for (const b of geometry.groups) frameBoxes.set(b.id, b);
  for (const r of geometry.regions ?? []) {
    const f = frameBoxes.get(r.id);
    frameBoxes.set(r.id, f ? around(f, r) : r);
  }

  const members = new Map<Id, Id[]>();
  for (const el of [...doc.nodes, ...(doc.groups ?? [])]) {
    const at = parent.get(el.id) ?? CANVAS;
    const list = members.get(at);
    if (list) list.push(el.id);
    else members.set(at, [el.id]);
  }

  // A group's box as drawn: its frame or region, else round what it holds.
  const groupBoxes = new Map<Id, Rect | null>();
  const boxOf = (id: Id): Rect | null => {
    if (groups.has(id)) {
      const known = groupBoxes.get(id);
      if (known !== undefined) return known;
      groupBoxes.set(id, null);
      const own = frameBoxes.get(id);
      const box =
        own ??
        unite(
          (members.get(id) ?? [])
            .map(boxOf)
            .filter((b): b is Rect => b !== null)
        );
      groupBoxes.set(id, box);
      return box;
    }
    if (isBackdrop(doc, id)) return null;
    return nodeBoxes.get(id) ?? null;
  };

  const placesByHand = (id: Id): boolean => editingOf(doc, id, host).byPosition;
  const holdsLock = (id: Id): boolean =>
    lockedBy(doc, id) !== undefined || (members.get(id) ?? []).some(holdsLock);
  const placed = new Set(
    doc.nodes.filter(n => n.x !== undefined).map(n => n.id)
  );
  const hasPlace = (id: Id): boolean => {
    const g = groups.get(id);
    if (!g) return placed.has(id);
    if (g.x !== undefined) return true;
    if (seatsMembers(ruleOf(g)) || isStack(g)) return false;
    return (members.get(id) ?? []).some(hasPlace);
  };
  const movable = (id: Id): boolean =>
    !isSeated(doc, id) && placesByHand(id) && hasPlace(id) && !holdsLock(id);

  const moves = new Map<Id, Point>();
  const stretches = new Map<Id, Sides>();

  // Works out the moves inside one scope; gives how far its content went
  // out on each side.
  const settle = (scope: Id): Sides => {
    const units: Unit[] = [];
    for (const id of members.get(scope) ?? []) {
      const box = boxOf(id);
      if (!box) continue;
      const g = growing.get(id);
      units.push({
        id,
        box: g ? g.before : box,
        span: g ? around(g.before, g.after) : box,
        shift: { x: 0, y: 0 },
        grow: g ? { ...g.sides } : { ...NO_SIDES },
        movable: movable(id),
      });
    }
    for (const u of units)
      if (open.has(u.id)) {
        const grew = settle(u.id);
        const g = groups.get(u.id) as DiagramGroup;
        if (g.x !== undefined && grew !== NO_SIDES) {
          // A frame of its own size is made larger, unless it is locked,
          // when it stays as it is and holds back what is beyond it.
          if (lockedBy(doc, u.id) !== undefined) continue;
          stretches.set(u.id, grew);
        }
        for (const k of ['top', 'right', 'bottom', 'left'] as const)
          u.grow[k] = Math.max(u.grow[k], grew[k]);
      }
    for (const way of WAYS) push(units, way);
    for (const u of units)
      if (u.shift.x !== 0 || u.shift.y !== 0) moves.set(u.id, { ...u.shift });
    if (units.length === 0) return NO_SIDES;
    const was = unite(units.map(u => u.box)) as Rect;
    const now = unite(
      units.map(u => ({
        x: u.box.x + u.shift.x - u.grow.left,
        y: u.box.y + u.shift.y - u.grow.top,
        w: u.box.w + u.grow.left + u.grow.right,
        h: u.box.h + u.grow.top + u.grow.bottom,
      }))
    ) as Rect;
    const out = grownSides(was, now);
    return out.top + out.right + out.bottom + out.left > 0 ? out : NO_SIDES;
  };
  settle(CANVAS);

  const order = [...doc.nodes, ...(doc.groups ?? [])].map(el => el.id);
  const listed = <T>(from: Map<Id, T>) =>
    order
      .filter(id => from.has(id))
      .map(id => [id, from.get(id) as T] as const);
  return {
    moves: listed(moves).map(([id, by]) => ({ id, by })),
    stretches: listed(stretches).map(([id, s]) => ({ id, ...s })),
  };
}

/**
 * Pushes the units of one scope one way, as if that way were down: each
 * unit beyond a pusher's old edge that overlaps it across moves by the
 * pusher's own move and growth that way, the largest such push winning,
 * unless a unit that may not move lies between the two in their shared
 * column. Units are pushed in the order they lie that way, so a chain
 * keeps every gap.
 */
function push(units: readonly Unit[], way: Way): void {
  const seen = units.map(u => ({
    u,
    box: way.turn(u.box),
    span: way.turn(u.span),
    shift: 0,
  }));
  seen.sort((a, b) => a.box.y - b.box.y);
  const still = seen.filter(s => !s.u.movable);
  for (let i = 0; i < seen.length; i++) {
    const at = seen[i] as (typeof seen)[number];
    let need = 0;
    for (let j = 0; j < i; j++) {
      const p = seen[j] as (typeof seen)[number];
      const delta = p.shift + p.u.grow[way.side];
      if (delta <= need || bottom(p.box) > at.box.y + EPS) continue;
      const left = Math.max(p.span.x, at.span.x);
      const right = Math.min(p.span.x + p.span.w, at.span.x + at.span.w);
      if (right <= left + EPS) continue;
      // Something that stays, between the two in their shared column,
      // holds back what is beyond it.
      const held = still.some(
        s =>
          s !== at &&
          s !== p &&
          s.box.y >= bottom(p.box) - EPS &&
          bottom(s.box) <= at.box.y + EPS &&
          s.box.x < right - EPS &&
          s.box.x + s.box.w > left + EPS
      );
      if (!held) need = delta;
    }
    if (need > 0 && at.u.movable) {
      at.shift = need;
      at.u.shift[way.axis] = way.sign * need;
    }
  }
}

/** The box round `a` and `b`. */
function around(a: Rect, b: Rect): Rect {
  return unite([a, b]) as Rect;
}

/** The box round `boxes`, or null for none. */
function unite(boxes: readonly Rect[]): Rect | null {
  if (boxes.length === 0) return null;
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const b of boxes) {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
