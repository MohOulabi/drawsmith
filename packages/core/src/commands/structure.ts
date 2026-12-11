/* Commands that change structure: groups and paint order. */

import { overlaps } from '../geometry/rect';
import { groupedOf, isSequenceCanvas } from '../kinds/find';
import type { Kind } from '../kinds/kind';
import { isStack, stackOf } from '../model/stack';
import type { DiagramDoc, Id } from '../model/types';
import type { GroupContent, Op } from '../ops/types';
import { boxOf, type DrawnBoxes, type DrawnBoxesArgs } from './boxes';
import type { TargetArgs } from './elements';
import type { ArrangeArgs } from './geometry';
import { addLane, lanesOf } from './lanes';
import {
  childrenOf,
  inLockedGroup,
  isLocked,
  lookup,
  parentOf,
  targets,
  unitOf,
  withDescendants,
} from './model';
import {
  type Arrange,
  crossingOps,
  type Meets,
  nodesInOrder,
  overlapStep,
  stacked,
  stepped,
} from './sides';
import type { Command, CommandContext, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** Arguments of `group`. */
export interface GroupArgs extends TargetArgs, DrawnBoxesArgs {
  /** The new group's fields (label, style, frame). Its id, when absent,
   *  comes from the context. */
  group?: GroupContent;
}

/**
 * Puts the selected nodes and groups in a new group that is not drawn
 * (`frame: false`) and selects it: the group only makes what it holds move
 * and select as one, and nothing new appears on the canvas. A drawn frame
 * is `frameSelection`. Each one goes in as the unit a click on it selects:
 * a node in a group brings its outermost group, which nests in the new
 * one, and inside an entered group, the entered group's child. So grouping
 * never splits a group, and grouping inside an entered group stays inside
 * it. Needs two units, or one group to wrap. `args.group` may still ask
 * for a frame with `frame: true`.
 */
export const group: Command<GroupArgs> = (ctx, args) => {
  const units = unitsOf(ctx, args.ids);
  const single = units.length === 1 && lookup(ctx.doc, units[0] as Id);
  if (units.length === 0 || (single && single.kind !== 'group')) return NOTHING;
  return wrap(ctx, units, { frame: false, ...args.group });
};

/** The units a click on each of `ids` (or the selection) selects, each
 *  once, without edges. */
function unitsOf(ctx: CommandContext, ids: readonly Id[] | undefined): Id[] {
  const units: Id[] = [];
  for (const id of targets(ctx, ids)) {
    if (lookup(ctx.doc, id)?.kind === 'edge') continue;
    const unit = unitOf(ctx.doc, id, ctx.entered);
    if (!units.includes(unit)) units.push(unit);
  }
  return units;
}

function wrap(
  ctx: CommandContext,
  units: Id[],
  content: GroupContent
): CommandResult {
  // A new group inside a locked one would change what that one holds.
  if (units.some(id => inLockedGroup(ctx, id))) return NOTHING;
  content.id ??= ctx.newId('group');
  return {
    ops: [{ op: 'group', ids: units, group: content }],
    select: [content.id],
  };
}

/** The title a new frame gets until the user names it. */
export const FRAME_TITLE = 'Frame';

/**
 * Puts the selected nodes and groups in a new frame drawn round them, with
 * the title `Frame` for the user to change, and selects it. Units are taken
 * as `group` takes them, but one node is enough: a frame round a single
 * thing is a container for what comes next.
 *
 * With one stacking frame selected that is a member of a stack running
 * `across` (a column of a board), it adds an empty frame after it in that
 * stack instead, stacking by the same rule and with an empty title, and
 * selects that. With one swimlane selected (`lanesOf`), it adds an empty
 * lane after it in the same way, the lanes after it moving along to make
 * room.
 */
export const frameSelection: Command<GroupArgs> = (ctx, args) => {
  const units = unitsOf(ctx, args.ids);
  if (units.length === 0) return NOTHING;
  const one = units.length === 1 ? lookup(ctx.doc, units[0] as Id) : undefined;
  const lanes = one?.kind === 'group' ? lanesOf(ctx.doc, one.el.id) : undefined;
  if (one && lanes) return addLane(ctx, one.el.id, lanes, args.boxes);
  const row = one ? stackOf(ctx.doc, one.el.id) : undefined;
  if (
    one?.kind === 'group' &&
    isStack(one.el) &&
    row?.layout?.axis === 'across'
  ) {
    if (isLocked(ctx, row.id)) return NOTHING;
    const id = args.group?.id ?? ctx.newId('group');
    const groups = ctx.doc.groups ?? [];
    const at = groups.findIndex(g => g.id === one.el.id) + 1;
    const group: GroupContent = {
      label: '',
      ...args.group,
      id,
      group: row.id,
      layout: { ...one.el.layout, name: 'stack' },
    };
    const op: Op = { op: 'add', group };
    if (at < groups.length) op.at = at;
    return { ops: [op], select: [id] };
  }
  return wrap(ctx, units, { label: FRAME_TITLE, ...args.group });
};

/**
 * Dissolves the selected groups and frames alike: what they held moves one
 * level up and is selected. A frame's title, style and bounds go with it,
 * since they belong to the frame and not to what it held. With no group
 * selected, the group around the first selected node, as when the user has
 * entered it and picked one member. Locked groups stay, and so does a
 * region of a host's kind whose things are always one unit
 * (`Kind.grouped`).
 */
export const ungroup: Command<TargetArgs> = (ctx, args) => {
  const ids = targets(ctx, args.ids);
  let groups = ids.filter(id => lookup(ctx.doc, id)?.kind === 'group');
  if (groups.length === 0) {
    const around = ids.map(id => parentOf(ctx.doc, id)).find(Boolean);
    groups = around ? [around] : [];
  }
  // A locked group stays, and so does a region of a kind whose things
  // are always one unit.
  groups = groups.filter(id => !isLocked(ctx, id) && !alwaysGrouped(ctx, id));
  if (groups.length === 0) return NOTHING;
  const select = groups
    .flatMap(id => childrenOf(ctx.doc, id))
    .filter(id => !groups.includes(id));
  return {
    ops: groups.map((id): Op => ({ op: 'ungroup', id })),
    select,
  };
};

/** Whether `id` is a region whose rule names a kind of the host's that
 *  is always one unit (`Kind.grouped`). */
function alwaysGrouped(ctx: CommandContext, id: Id): boolean {
  const found = lookup(ctx.doc, id);
  return (
    found?.kind === 'group' &&
    groupedOf(ctx.kinds, found.el.layout?.name) === 'always'
  );
}

/** Arguments of `setFrame`. */
export interface SetFrameArgs extends TargetArgs {
  /** True draws them as frames, false leaves them undrawn. */
  frame: boolean;
}

/**
 * Draws the selected groups as frames, or stops drawing them, as one undo
 * step: the one way a group becomes a frame or a frame a group, never a
 * side effect of another change. What they hold, their titles, styles and
 * bounds are kept, so turning one back gives the frame it was. Groups that
 * are already so, and locked ones, are left alone. With no group selected,
 * the group around the first selected node.
 */
export const setFrame: Command<SetFrameArgs> = (ctx, args) => {
  const ids = targets(ctx, args.ids);
  let groups = ids.filter(id => lookup(ctx.doc, id)?.kind === 'group');
  if (groups.length === 0) {
    const around = ids.map(id => parentOf(ctx.doc, id)).find(Boolean);
    groups = around ? [around] : [];
  }
  const ops: Op[] = [];
  for (const id of groups) {
    const found = lookup(ctx.doc, id);
    if (found?.kind !== 'group' || isLocked(ctx, id)) continue;
    if ((found.el.frame !== false) === args.frame) continue;
    // A frame is the default, so it is written by taking `frame` away.
    ops.push(
      args.frame
        ? { op: 'update', id, unset: ['frame'] }
        : { op: 'update', id, set: { frame: false } }
    );
  }
  return { ops };
};

/** Arguments of `renameGroup`. */
export interface RenameGroupArgs {
  /** The group. */
  id: Id;
  /** Its new title, trimmed; empty clears it. */
  label: string;
}

/** Sets a group's title (its `label`, drawn on the frame), unless the
 *  group is locked (`lockedBy`). */
export const renameGroup: Command<RenameGroupArgs> = (ctx, args) => {
  const found = lookup(ctx.doc, args.id);
  const label = args.label.trim();
  if (
    found?.kind !== 'group' ||
    (found.el.label ?? '') === label ||
    isLocked(ctx, args.id)
  )
    return NOTHING;
  return {
    ops: [
      label === ''
        ? { op: 'update', id: args.id, unset: ['label'] }
        : { op: 'update', id: args.id, set: { label } },
    ],
  };
};

type ListKey = 'nodes' | 'edges' | 'groups';

function listOf(doc: DiagramDoc, id: Id): { id: Id }[] {
  const kind = lookup(doc, id)?.kind;
  const key: ListKey =
    kind === 'node' ? 'nodes' : kind === 'edge' ? 'edges' : 'groups';
  return doc[key] ?? [];
}

/** Reorder ops that turn the order of `list` into `wanted`, a permutation
 *  of its ids. */
export function reorders(
  list: readonly { id: Id }[],
  wanted: readonly Id[]
): Op[] {
  const now = list.map(el => el.id);
  const ops: Op[] = [];
  for (let i = 0; i < wanted.length; i++) {
    const id = wanted[i] as Id;
    if (now[i] === id) continue;
    now.splice(now.indexOf(id), 1);
    now.splice(i, 0, id);
    ops.push({ op: 'reorder', id, to: i });
  }
  return ops;
}

/** The elements an arrange command moves: the selection with what its
 *  groups hold, less messages, whose order is time. */
function movedBy(doc: DiagramDoc, ids: readonly Id[]): Set<Id> {
  return new Set(
    withDescendants(doc, ids).filter(id => {
      const found = lookup(doc, id);
      return found?.kind !== 'edge' || found.el.variant !== 'message';
    })
  );
}

/** The nodes of the selection that may cross the lines: nodes chosen as
 *  themselves, and those of a group that is not drawn, which stands for
 *  them. A frame's members move with it but never cross. */
function crossableOf(doc: DiagramDoc, ids: readonly Id[]): Set<Id> {
  const out = new Set<Id>();
  const seen = new Set<Id>();
  const visit = (id: Id): void => {
    if (seen.has(id)) return;
    seen.add(id);
    const found = lookup(doc, id);
    if (found?.kind === 'node') out.add(id);
    else if (
      found?.kind === 'group' &&
      found.el.frame === false &&
      !found.el.collapsed
    )
      for (const c of childrenOf(doc, id)) visit(c);
  };
  for (const id of ids) visit(id);
  return out;
}

/** Whether two elements overlap by their boxes, true when either has
 *  none, so a step without boxes passes the next element. Boxes that only
 *  touch do not overlap. */
function meetsBy(doc: DiagramDoc, boxes: DrawnBoxes | undefined): Meets {
  return (a, b) => {
    const p = boxOf(doc, boxes, a);
    const q = boxOf(doc, boxes, b);
    if (!p || !q) return true;
    return overlaps(p, q);
  };
}

/**
 * The ops of an arrange command on `ids`, list by list. Nodes move within
 * their side of the lines; in a document that is not a sequence diagram, a
 * press that finds the selection's nodes already at the edge of their side
 * takes them across (see `sides.ts`). A step passes the nearest element
 * that overlaps, by `boxes` (the drawn boxes, edges' by their paths) or the
 * document's own; edges and groups step the same way among their own kind
 * and never cross. A sequence diagram's nodes step one place, as their
 * places are layout's.
 */
/** `ids`, or the selection, without what sits in a locked group, whose
 *  members keep their order. */
function reorderable(ctx: CommandContext, ids?: readonly Id[]): Id[] {
  return targets(ctx, ids).filter(id => !inLockedGroup(ctx, id));
}

function arrange(
  doc: DiagramDoc,
  ids: readonly Id[],
  how: Arrange,
  boxes: DrawnBoxes | undefined,
  kinds: readonly Kind[] | undefined
): Op[] {
  // A stack member's turn in its list is its place in the stack.
  const chosen = movedBy(
    doc,
    ids.filter(id => !stackOf(doc, id))
  );
  const meets = meetsBy(doc, boxes);
  const shown = (el: { id: Id; hidden?: boolean }) => el.hidden !== true;
  const move = (list: readonly { id: Id; hidden?: boolean }[]): Id[] => {
    const order = list.map(el => el.id);
    if (how.all) return stacked(order, chosen, how.front);
    const hidden = new Set(list.filter(el => !shown(el)).map(el => el.id));
    return (
      overlapStep(order, chosen, how.front, meets, id => !hidden.has(id)) ??
      order
    );
  };
  const ops: Op[] = [];
  if (isSequenceCanvas(doc, kinds))
    ops.push(
      ...reorders(
        doc.nodes,
        (how.all ? stacked : stepped)(
          doc.nodes.map(n => n.id),
          chosen,
          how.front
        )
      )
    );
  else {
    const a = nodesInOrder(doc, chosen, crossableOf(doc, ids), how, meets);
    ops.push(...reorders(doc.nodes, a.order), ...crossingOps(a));
  }
  for (const list of [doc.edges, doc.groups ?? []])
    ops.push(...reorders(list, move(list)));
  return ops;
}

/** Brings elements, or the selection, to the front of their side of the
 *  lines, keeping their order; nodes already at the front of the
 *  backdrops are brought in front of the lines. */
export const bringToFront: Command<ArrangeArgs> = (ctx, args) => ({
  ops: arrange(
    ctx.doc,
    reorderable(ctx, args.ids),
    { front: true, all: true },
    args.boxes,
    ctx.kinds
  ),
});

/** Sends elements, or the selection, to the back of their side of the
 *  lines, keeping their order; nodes already at the back of the ordinary
 *  nodes are sent behind the lines, as the rearmost backdrops. */
export const sendToBack: Command<ArrangeArgs> = (ctx, args) => ({
  ops: arrange(
    ctx.doc,
    reorderable(ctx, args.ids),
    { front: false, all: true },
    args.boxes,
    ctx.kinds
  ),
});

/** Arguments of `reorderByOne`. */
export interface ReorderByOneArgs {
  /** The node, edge or group. */
  id: Id;
  /** `up` paints it one place later (in front), `down` one earlier. */
  dir: 'up' | 'down';
}

/** Puts one element one place later or earlier in its own list, and so
 *  in paint order, as the element list does with a key. For a message,
 *  that is one place in time. For a member of a stack, it passes the
 *  next member of the same stack that way, so it takes the next turn
 *  (`up`) or the one before (`down`); the first or last member stays. */
export const reorderByOne: Command<ReorderByOneArgs> = (ctx, { id, dir }) => {
  if (inLockedGroup(ctx, id)) return NOTHING;
  const list = listOf(ctx.doc, id);
  const at = list.findIndex(el => el.id === id);
  const step = dir === 'up' ? 1 : -1;
  let to = at + step;
  const stack = at < 0 ? undefined : stackOf(ctx.doc, id);
  if (stack)
    while (
      to >= 0 &&
      to < list.length &&
      stackOf(ctx.doc, (list[to] as { id: Id }).id) !== stack
    )
      to += step;
  if (at < 0 || to < 0 || to >= list.length) return NOTHING;
  return { ops: [{ op: 'reorder', id, to }] };
};

/** Arguments of `reorderElement` and `moveGroup`. */
export interface ReorderElementArgs {
  /** The element to move. */
  id: Id;
  /** The element whose place it takes. */
  over: Id;
}

/** Puts an element in another's place in the same list, and so in paint
 *  order, as dragging a row in the element list does. */
export const reorderElement: Command<ReorderElementArgs> = (
  ctx,
  { id, over }
) => {
  if (inLockedGroup(ctx, id)) return NOTHING;
  const list = listOf(ctx.doc, id);
  const from = list.findIndex(el => el.id === id);
  const to = list.findIndex(el => el.id === over);
  if (from < 0 || to < 0 || from === to) return NOTHING;
  return { ops: [{ op: 'reorder', id, to }] };
};

/** Moves the nodes that sit directly in a group, as one block, to just
 *  before the nodes of another group (or before a node), as dragging a group
 *  row in the element list does. */
export const moveGroup: Command<ReorderElementArgs> = (ctx, { id, over }) => {
  if (inLockedGroup(ctx, id)) return NOTHING;
  const nodes = ctx.doc.nodes;
  const block = nodes.filter(n => n.group === id).map(n => n.id);
  if (block.length === 0) return NOTHING;
  const rest = nodes.filter(n => n.group !== id).map(n => n.id);
  let at = rest.findIndex(n => parentOf(ctx.doc, n) === over);
  if (at < 0) at = rest.indexOf(over);
  if (at < 0) return NOTHING;
  rest.splice(at, 0, ...block);
  return { ops: reorders(nodes, rest) };
};

/** Brings elements, or the selection, one step forward on their side of
 *  the lines; the front backdrops are brought in front of the lines, as
 *  the rearmost ordinary nodes. */
export const bringForward: Command<ArrangeArgs> = (ctx, args) => ({
  ops: arrange(
    ctx.doc,
    reorderable(ctx, args.ids),
    { front: true, all: false },
    args.boxes,
    ctx.kinds
  ),
});

/** Sends elements, or the selection, one step back on their side of the
 *  lines; the rearmost ordinary nodes are sent behind the lines, as the
 *  front backdrops. */
export const sendBackward: Command<ArrangeArgs> = (ctx, args) => ({
  ops: arrange(
    ctx.doc,
    reorderable(ctx, args.ids),
    { front: false, all: false },
    args.boxes,
    ctx.kinds
  ),
});
