/* Commands about what a frame holds and how it shows: moving elements into
   or out of a group, collapsing a frame to one box, and locking. */

import type { Rect } from '../geometry/types';
import { backdropIds } from '../model/backdrop';
import { LIMITS } from '../model/constants';
import { editingOf } from '../model/editing';
import { isStack, stackOf } from '../model/stack';
import { isTreeDoc, treeOf } from '../model/tree-doc';
import type {
  DiagramDoc,
  DiagramGroup,
  GroupLayout,
  Id,
  Point,
  StackAxis,
} from '../model/types';
import type { Op } from '../ops/types';
import { boxOf, type DrawnBoxesArgs, wholeBox } from './boxes';
import type { TargetArgs } from './elements';
import {
  ancestors,
  childrenOf,
  isLocked,
  lookup,
  parentOf,
  targets,
  withDescendants,
} from './model';
import { reorders } from './structure';
import type { Command, CommandContext, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** Arguments of `setGroup`. */
export interface SetGroupArgs extends TargetArgs, DrawnBoxesArgs {
  /** The group they go into, or null for none. */
  group: Id | null;
  /** Where they go among the members of a group with `stack`, counted
   *  over its members once they have left their places: 0 is first, and
   *  past the last (or absent) is after it. Members already there are
   *  moved to it too. Ignored for a group that does not stack. */
  index?: number;
  /** Bounds for groups this leaves holding nothing that have none of
   *  their own, by id. A group with no members and no bounds is not drawn,
   *  so a frame emptied by a drop takes these to stay on the canvas. */
  empty?: Readonly<Record<Id, Rect>>;
}

/**
 * Puts nodes and groups, or the selection, directly into a group that
 * exists, or out of every group with `group: null`, as dropping them on a
 * frame or on open canvas does. Nothing, when the group is locked
 * (`lockedBy`). Edges, locked elements, elements already
 * there, and a group asked to go into itself or into something it holds
 * are left as they are. Positions do not change, except that a group
 * left empty takes its bounds from `empty`.
 *
 * A group with `stack` places its members itself, in document order:
 * what goes into one loses its place (a group, its bounds), takes its
 * turn at `index`, and elements already there are moved to `index` as
 * well, in their document order. What leaves a stack for somewhere else
 * takes the place it is drawn at, from `boxes`: a node or a stacking
 * group its box, and a group that does not stack leaves everything in it
 * where it is drawn.
 *
 * A node or group moved from one stack into another that wears the colour
 * of the stack it leaves (its `style.color` the same as that stack's)
 * takes the colour of the stack it joins, or none when that stack has
 * none, as an event moved to another period of a timeline does
 * (`stackColour`). One that wears any other colour, or none, keeps it.
 */
export const setGroup: Command<SetGroupArgs> = (ctx, args) => {
  const doc = ctx.doc;
  const into = args.group;
  const target = into === null ? undefined : lookup(doc, into);
  if (into !== null && target?.kind !== 'group') return NOTHING;
  // A locked group takes nothing in and lets nothing out.
  if (into !== null && isLocked(ctx, into)) return NOTHING;
  const stacking =
    target?.kind === 'group' && isStack(target.el) ? target.el : undefined;
  const stack = stacking !== undefined;
  const around = into === null ? [] : [into, ...ancestors(doc, into)];
  const ops: Op[] = [];
  const moved = new Set<Id>();
  const left = new Set<Id>();
  const turned: Id[] = [];
  for (const id of targets(ctx, args.ids)) {
    const found = lookup(doc, id);
    const from = parentOf(doc, id);
    if (!found || found.kind === 'edge' || isLocked(ctx, id)) continue;
    if (around.includes(id)) continue;
    if (from === (into ?? undefined)) {
      // Already there: only a stack has a turn to give it.
      if (stack) turned.push(id);
      continue;
    }
    moved.add(id);
    turned.push(id);
    if (from !== undefined) left.add(from);
    ops.push(
      into === null
        ? { op: 'update', id, unset: ['group'] }
        : { op: 'update', id, set: { group: into } }
    );
    if (stacking) {
      ops.push(...unplaced(doc, id));
      ops.push(...stackColour(doc, id, stacking));
    } else if (stackOf(doc, id)) ops.push(...placedAsDrawn(doc, args, id));
  }
  for (const g of left) {
    const box = args.empty?.[g];
    const found = lookup(doc, g);
    if (!box || found?.kind !== 'group' || found.el.w !== undefined) continue;
    if (childrenOf(doc, g).every(c => moved.has(c)))
      ops.push({
        op: 'update',
        id: g,
        set: { x: box.x, y: box.y, w: box.w, h: box.h },
      });
  }
  if (stack && into !== null && turned.length > 0)
    ops.push(...turns(doc, into, turned, args.index));
  return { ops };
};

/**
 * The colour a member moved into stack `into` wears there: when it wears
 * the colour of the stack that holds it now, the one it was given as a
 * part of that stack (a timeline's reader and its template colour each
 * event as its period), it takes `into`'s colour, or none. A colour of
 * its own, or none, is kept. A member a person coloured by hand the very
 * colour of its stack cannot be told from one coloured by its stack, and
 * is read as the latter.
 */
function stackColour(doc: DiagramDoc, id: Id, into: DiagramGroup): Op[] {
  const worn = lookup(doc, id)?.el.style?.color;
  const next = into.style?.color;
  return worn === undefined ||
    worn === next ||
    worn !== stackOf(doc, id)?.style?.color
    ? []
    : [{ op: 'update', id, set: { style: { color: next ?? null } } }];
}

/** The direct members of stack `stack` in their turns: its nodes in
 *  `nodes` order, then its groups in `groups` order. */
function turnsOf(doc: DiagramDoc, stack: Id): Id[] {
  const out: Id[] = [];
  for (const n of doc.nodes)
    if (n.group === stack && stackOf(doc, n.id)) out.push(n.id);
  for (const g of doc.groups ?? [])
    if (g.group === stack && stackOf(doc, g.id)) out.push(g.id);
  return out;
}

/**
 * What an arrow key does to the selection (or `ids`) when it is made of
 * direct members of one stack, which have no place to be moved by: the
 * `setGroup` arguments that move them a turn the way `by` points. Along
 * the stack's axis they take the turn before or after; across it they go
 * to the same turn in the stack before or after theirs in the stack that
 * holds it (a card to the next column of its board). A row reads right to
 * left in a document whose direction is `RL`, so Left and Right are
 * mirrored there. Undefined when the members are of no one stack, any is
 * locked, or there is no turn or stack that way. @internal
 */
export function stackStep(
  ctx: CommandContext,
  by: Point,
  ids?: readonly Id[]
): SetGroupArgs | undefined {
  const doc = ctx.doc;
  const chosen = targets(ctx, ids);
  const first = chosen[0];
  if (first === undefined) return undefined;
  const stack = stackOf(doc, first);
  if (!stack) return undefined;
  for (const id of chosen)
    if (stackOf(doc, id) !== stack || isLocked(ctx, id)) return undefined;
  const mirrored = doc.direction === 'RL' ? -1 : 1;
  const down = (stack.layout?.axis ?? 'down') === 'down';
  const along = Math.sign(down ? by.y : by.x * mirrored);
  const across = Math.sign(down ? by.x * mirrored : by.y);
  if (along !== 0) return stackTurn(doc, stack.id, chosen, along);
  if (across === 0) return undefined;
  const turns = turnsOf(doc, stack.id);
  const picked = new Set(chosen);
  const at = turns.findIndex(id => picked.has(id));
  const holder = stackOf(doc, stack.id);
  if (!holder) return undefined;
  const stacks = turnsOf(doc, holder.id).filter(id => {
    const g = lookup(doc, id);
    return g?.kind === 'group' && isStack(g.el);
  });
  const next = stacks[stacks.indexOf(stack.id) + across];
  if (next === undefined || isLocked(ctx, next)) return undefined;
  return { ids: chosen, group: next, index: at };
}

/**
 * The `setGroup` arguments that move `ids`, direct members of stack
 * `stack`, one turn earlier (`along` -1) or later (1) in it, or undefined
 * at the end they would leave. @internal
 */
export function stackTurn(
  doc: DiagramDoc,
  stack: Id,
  ids: readonly Id[],
  along: number
): SetGroupArgs | undefined {
  const turns = turnsOf(doc, stack);
  const picked = new Set(ids);
  const at = turns.findIndex(id => picked.has(id));
  const rest = turns.filter(id => !picked.has(id));
  const index = at + along;
  if (at < 0 || index < 0 || index > rest.length) return undefined;
  return { ids: [...ids], group: stack, index };
}

/** The op that takes the place of `id` going into a stack: a node's
 *  `x` and `y`, a group's bounds. */
function unplaced(doc: DiagramDoc, id: Id): Op[] {
  const found = lookup(doc, id);
  if (!found || found.kind === 'edge') return [];
  const keys = (found.kind === 'node' ? ['x', 'y'] : ['x', 'y', 'w', 'h']) as (
    | 'x'
    | 'y'
    | 'w'
    | 'h'
  )[];
  const unset = keys.filter(k => found.el[k] !== undefined);
  return unset.length > 0 ? [{ op: 'update', id, unset }] : [];
}

/** The ops that give `id`, leaving a stack, the place it is drawn at:
 *  a node or a stacking group its box, in whole units; a group that does
 *  not stack, each node and group in it that has a place of its own
 *  (none is a stack member), where it is drawn. */
function placedAsDrawn(doc: DiagramDoc, args: DrawnBoxesArgs, id: Id): Op[] {
  const ops: Op[] = [];
  const place = (el: Id, bounds: boolean): void => {
    const b = boxOf(doc, args.boxes, el);
    if (!b) return;
    const x = Math.round(b.x);
    const y = Math.round(b.y);
    ops.push({
      op: 'update',
      id: el,
      set: bounds ? { x, y, w: Math.round(b.w), h: Math.round(b.h) } : { x, y },
    });
  };
  const found = lookup(doc, id);
  if (found?.kind === 'node') place(id, false);
  else if (found?.kind === 'group' && isStack(found.el)) place(id, true);
  else if (found?.kind === 'group')
    for (const d of withDescendants(doc, [id]).slice(1)) {
      const el = lookup(doc, d);
      if (!el || el.kind === 'edge' || stackOf(doc, d)) continue;
      if (el.kind === 'node' && el.el.x !== undefined) place(d, false);
      else if (el.kind === 'group' && el.el.x !== undefined) place(d, true);
    }
  return ops;
}

/**
 * The reorders that give `ids` (members of `stack` once the update ops
 * have run, in any order) their turn at `index` among its members:
 * nodes come before groups, each kind in its list's order, and each
 * kind's list is reordered on its own, the moved ones in their document
 * order.
 */
function turns(
  doc: DiagramDoc,
  stack: Id,
  ids: readonly Id[],
  index: number | undefined
): Op[] {
  const going = new Set(ids);
  const member = (el: { id: Id; group?: Id }) =>
    going.has(el.id) ||
    (el.group === stack && stackOf(doc, el.id) !== undefined);
  const lists: { id: Id; group?: Id }[][] = [doc.nodes, doc.groups ?? []];
  // The members once those going have left their turns, then those going
  // at `index`.
  const stay: Id[] = [];
  const go: Id[] = [];
  for (const list of lists)
    for (const el of list)
      if (member(el)) (going.has(el.id) ? go : stay).push(el.id);
  const at = Math.max(0, Math.min(index ?? stay.length, stay.length));
  const turn = [...stay.slice(0, at), ...go, ...stay.slice(at)];
  const ops: Op[] = [];
  for (const list of lists) {
    const ofList = new Set(list.map(el => el.id));
    const wanted = turn.filter(id => ofList.has(id));
    const moving = wanted.filter(id => going.has(id));
    if (moving.length === 0) continue;
    // Put those going just before the member that follows them, else
    // just after the one before them, else leave them where they are.
    const rest = list.map(el => el.id).filter(id => !going.has(id));
    const first = wanted.indexOf(moving[0] as Id);
    const next = wanted.slice(first).find(id => !going.has(id));
    const before = wanted.slice(0, first).at(-1);
    let order: Id[];
    if (next !== undefined) {
      const i = rest.indexOf(next);
      order = [...rest.slice(0, i), ...moving, ...rest.slice(i)];
    } else if (before !== undefined) {
      const i = rest.indexOf(before) + 1;
      order = [...rest.slice(0, i), ...moving, ...rest.slice(i)];
    } else continue;
    ops.push(...reorders(list, order));
  }
  return ops;
}

/** Arguments of `setStack`. */
export interface SetStackArgs extends TargetArgs, DrawnBoxesArgs {
  /** `down` or `across` to stack the groups that way, or `null` to stop
   *  them stacking. Absent: each keeps the way it stacks, and a group that
   *  does not stack is left as it is. */
  axis?: StackAxis | null;
  /** The space between one member and the next, in whole canvas units
   *  from 0 to 10,000, or `null` for the default (16). Absent: each keeps
   *  its own. It reaches only the groups that stack once this has run. */
  gap?: number | null;
}

/**
 * Makes groups and frames, or the selected ones, stack their members, or
 * stop, or changes the way they stack and the space between members.
 * Locked groups are left as they are, and so is everything in a diagram
 * whose layout sets every place itself (`editingOf(doc, id).byPosition`
 * false: a sequence diagram, a mind map), where a stack is not drawn, and
 * so is a region (a group with a `layout` of its own, as a mind map on a
 * free canvas), whose own rule places its members.
 *
 * A group that starts stacking takes its direct members in the order
 * they are drawn along the axis, read from `boxes`: top to bottom for
 * `down`, left to right for `across`, right to left when the document's
 * direction is `RL`. Its nodes come before its groups in every stack, so
 * each kind is put in that order among itself. Members lose their places
 * (a group its bounds), and a group with no bounds of its own that no
 * stack holds takes the box it is drawn at, so it stays where it was. A
 * group that stops stacking gives each direct member the place it is
 * drawn at and fits round them again, as a frame with no bounds does
 * (an empty one keeps the box it is drawn at), so nothing moves. Changing
 * the axis or the gap of a group that stacks keeps its order.
 */
export const setStack: Command<SetStackArgs> = (ctx, args) => {
  const doc = ctx.doc;
  const ops: Op[] = [];
  for (const id of targets(ctx, args.ids)) {
    const found = lookup(doc, id);
    if (found?.kind !== 'group' || isLocked(ctx, id)) continue;
    if (!editingOf(doc, id, ctx).byPosition) continue;
    // A region's own rule places its members: it is never made a stack.
    if (found.el.layout && !isStack(found.el)) continue;
    const was = isStack(found.el) ? found.el.layout : undefined;
    if (args.axis === null) {
      if (was) ops.push(...unstacked(doc, args, found.el));
      continue;
    }
    if (!was && args.axis === undefined) continue;
    const next = stackAfter(was ?? { name: 'stack' }, args);
    if (!was) ops.push(...stacked(doc, args, found.el, next));
    else if (!sameStack(was, next))
      ops.push({ op: 'update', id, set: { layout: next } });
  }
  return { ops };
};

/** The stack `was` becomes under `args`: `down`, the default, is left
 *  unwritten when chosen, and so is a gap set back to the default. */
function stackAfter(was: GroupLayout, args: SetStackArgs): GroupLayout {
  const out: GroupLayout = { name: 'stack' };
  const axis = args.axis === undefined ? was.axis : args.axis;
  if (axis === 'across' || (axis === 'down' && args.axis === undefined))
    out.axis = axis;
  const gap =
    args.gap === undefined
      ? was.gap
      : args.gap === null || !Number.isFinite(args.gap)
        ? undefined
        : Math.min(LIMITS.inset, Math.max(0, Math.round(args.gap)));
  if (gap !== undefined) out.gap = gap;
  return out;
}

/** Whether two stacks run the same way with the same gap as written. */
function sameStack(a: GroupLayout, b: GroupLayout): boolean {
  return (a.axis ?? 'down') === (b.axis ?? 'down') && a.gap === b.gap;
}

/** The direct members a stack on `group` would place: its nodes that are
 *  not backdrops, then the groups in it. */
function membersOf(doc: DiagramDoc, group: Id): { nodes: Id[]; groups: Id[] } {
  const backdrops = backdropIds(doc);
  return {
    nodes: doc.nodes
      .filter(n => n.group === group && !backdrops.has(n.id))
      .map(n => n.id),
    groups: (doc.groups ?? []).filter(g => g.group === group).map(g => g.id),
  };
}

/** The ops that make `g` stack as `stack`: the field, its members' places
 *  taken away and their order made the drawn one, and the group's own
 *  corner when it has none. */
function stacked(
  doc: DiagramDoc,
  args: DrawnBoxesArgs,
  g: DiagramGroup,
  stack: GroupLayout
): Op[] {
  const ops: Op[] = [{ op: 'update', id: g.id, set: { layout: stack } }];
  if (!wholeBox(g) && !stackOf(doc, g.id)) {
    const b = boxOf(doc, args.boxes, g.id);
    if (b)
      ops.push({
        op: 'update',
        id: g.id,
        set: {
          x: Math.round(b.x),
          y: Math.round(b.y),
          w: Math.round(b.w),
          h: Math.round(b.h),
        },
      });
  }
  const members = membersOf(doc, g.id);
  for (const id of [...members.nodes, ...members.groups])
    ops.push(...unplaced(doc, id));
  const across = stack.axis === 'across';
  const rtl = doc.direction === 'RL';
  // Where each member is drawn along the axis, and across it to break a
  // tie; a member drawn nowhere goes last, in document order.
  const along = (id: Id): readonly [number, number] => {
    const b = boxOf(doc, args.boxes, id);
    if (!b) return [Number.POSITIVE_INFINITY, 0];
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    return across ? [rtl ? -cx : cx, cy] : [cy, rtl ? -cx : cx];
  };
  const drawnOrder = (ids: readonly Id[]): Id[] => {
    const keys = new Map(ids.map(id => [id, along(id)]));
    return [...ids].sort((a, b) => {
      const ka = keys.get(a) as readonly [number, number];
      const kb = keys.get(b) as readonly [number, number];
      return ka[0] === kb[0] ? ka[1] - kb[1] : ka[0] < kb[0] ? -1 : 1;
    });
  };
  // Each list keeps the slots its members hold, filled in drawn order.
  const ordered = (list: readonly { id: Id }[], ids: readonly Id[]): Op[] => {
    const order = drawnOrder(ids);
    const mine = new Set(ids);
    let i = 0;
    const wanted = list.map(el =>
      mine.has(el.id) ? (order[i++] as Id) : el.id
    );
    return reorders(list, wanted);
  };
  ops.push(...ordered(doc.nodes, members.nodes));
  ops.push(...ordered(doc.groups ?? [], members.groups));
  return ops;
}

/** The ops that make `g` stop stacking: the field gone, each direct
 *  member placed where it is drawn, and the group fitted round them, or
 *  kept at its drawn box when it holds nothing. */
function unstacked(
  doc: DiagramDoc,
  args: DrawnBoxesArgs,
  g: DiagramGroup
): Op[] {
  const members = membersOf(doc, g.id);
  const all = [...members.nodes, ...members.groups];
  const bounds = (['x', 'y', 'w', 'h'] as const).filter(
    k => g[k] !== undefined
  );
  const ops: Op[] = [];
  if (all.length > 0)
    ops.push({ op: 'update', id: g.id, unset: ['layout', ...bounds] });
  else {
    ops.push({ op: 'update', id: g.id, unset: ['layout'] });
    const b = stackOf(doc, g.id) ? undefined : boxOf(doc, args.boxes, g.id);
    if (b)
      ops.push({
        op: 'update',
        id: g.id,
        set: {
          x: Math.round(b.x),
          y: Math.round(b.y),
          w: Math.round(b.w),
          h: Math.round(b.h),
        },
      });
  }
  for (const id of all) ops.push(...placedAsDrawn(doc, args, id));
  return ops;
}

/** Arguments of `setCollapsed`. */
export interface SetCollapsedArgs extends TargetArgs {
  /** Collapse or expand. Absent: collapse when any of them is expanded,
   *  else expand. */
  collapsed?: boolean;
}

/**
 * Collapses drawn frames to one box that stands for what they hold, or
 * expands them again, and selects them. Members keep their positions, so
 * an expanded frame has everything where it was. The frames are the
 * selected groups drawn as frames; with none selected, the frame round the
 * first selected node. In a tree document (a mind map, or a document laid
 * out as a tree) it folds the selected nodes that have children instead,
 * hiding what is under them, or unfolds them.
 */
export const setCollapsed: Command<SetCollapsedArgs> = (ctx, args) => {
  const drawn = (id: Id): boolean => {
    const found = lookup(ctx.doc, id);
    return found?.kind === 'group' && found.el.frame !== false;
  };
  const ids = targets(ctx, args.ids);
  const branches = foldable(ctx, ids);
  if (branches.length > 0) {
    const folded = (id: Id) => {
      const found = lookup(ctx.doc, id);
      return found?.kind === 'node' && found.el.collapsed === true;
    };
    const fold = args.collapsed ?? branches.some(id => !folded(id));
    const ops: Op[] = branches
      .filter(id => folded(id) !== fold)
      .map(id =>
        fold
          ? { op: 'update', id, set: { collapsed: true } }
          : { op: 'update', id, unset: ['collapsed'] }
      );
    return ops.length > 0 ? { ops, select: ids } : NOTHING;
  }
  let frames = ids.filter(drawn);
  if (frames.length === 0) {
    const around = ids
      .map(id => ancestors(ctx.doc, id).find(drawn))
      .find(Boolean);
    frames = around ? [around] : [];
  }
  if (frames.length === 0) return NOTHING;
  const isCollapsed = (id: Id): boolean => {
    const found = lookup(ctx.doc, id);
    return found?.kind === 'group' && found.el.collapsed === true;
  };
  const collapse = args.collapsed ?? frames.some(id => !isCollapsed(id));
  const ops: Op[] = [];
  for (const id of frames)
    if (isCollapsed(id) !== collapse)
      ops.push(
        collapse
          ? { op: 'update', id, set: { collapsed: true } }
          : { op: 'update', id, unset: ['collapsed'] }
      );
  return ops.length > 0 ? { ops, select: frames } : NOTHING;
};

/** The nodes among `ids` that fold in a tree document: those with
 *  children. */
function foldable(ctx: CommandContext, ids: readonly Id[]): Id[] {
  const doc = ctx.doc;
  return ids.filter(
    id =>
      lookup(doc, id)?.kind === 'node' &&
      isTreeDoc(doc, id, ctx) &&
      (treeOf(doc, id).children.get(id)?.length ?? 0) > 0
  );
}

/** Arguments of `setLocked`. */
export interface SetLockedArgs extends TargetArgs {
  /** Lock or unlock. Absent: lock when any of them is unlocked, else
   *  unlock. */
  locked?: boolean;
}

/** Locks or unlocks elements, or the selection. A locked element can still
 *  be selected, so it can be unlocked, but the editor does not move,
 *  resize or delete it by hand. */
export const setLocked: Command<SetLockedArgs> = (ctx, args) => {
  const ids = targets(ctx, args.ids);
  const isOn = (id: Id) => lookup(ctx.doc, id)?.el.locked === true;
  const lock = args.locked ?? ids.some(id => !isOn(id));
  const ops: Op[] = [];
  for (const id of ids)
    if (isOn(id) !== lock)
      ops.push(
        lock
          ? { op: 'update', id, set: { locked: true } }
          : { op: 'update', id, unset: ['locked'] }
      );
  return { ops };
};
