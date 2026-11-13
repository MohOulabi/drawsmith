/* Commands that change structure: groups and paint order. */

import type { DiagramDoc, Id } from '../model/types';
import type { GroupContent, Op } from '../ops/types';
import type { TargetArgs } from './elements';
import {
  childrenOf,
  isLocked,
  lookup,
  parentOf,
  targets,
  unitOf,
  withDescendants,
} from './model';
import type { Command, CommandContext, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** Arguments of `group`. */
export interface GroupArgs extends TargetArgs {
  /** The new group's fields (label, style, frame). Its id, when absent,
   *  comes from the context. */
  group?: GroupContent;
}

/**
 * Puts the selected nodes and groups in a new group and selects it. Each
 * one goes in as the unit a click on it selects: a node in a group brings
 * its outermost group, which nests in the new one, and inside an entered
 * group, the entered group's child. So grouping never splits a group, and
 * grouping inside an entered group stays inside it. Needs two units, or one
 * group to wrap.
 */
export const group: Command<GroupArgs> = (ctx, args) => {
  const units = unitsOf(ctx, args.ids);
  const single = units.length === 1 && lookup(ctx.doc, units[0] as Id);
  if (units.length === 0 || (single && single.kind !== 'group')) return NOTHING;
  return wrap(ctx, units, { ...args.group });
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
 */
export const frameSelection: Command<GroupArgs> = (ctx, args) => {
  const units = unitsOf(ctx, args.ids);
  if (units.length === 0) return NOTHING;
  return wrap(ctx, units, { label: FRAME_TITLE, ...args.group });
};

/**
 * Dissolves the selected groups: what they held moves one level up and is
 * selected. With no group selected, the group around the first selected
 * node, as when the user has entered it and picked one member. Locked
 * groups stay.
 */
export const ungroup: Command<TargetArgs> = (ctx, args) => {
  const ids = targets(ctx, args.ids);
  let groups = ids.filter(id => lookup(ctx.doc, id)?.kind === 'group');
  if (groups.length === 0) {
    const around = ids.map(id => parentOf(ctx.doc, id)).find(Boolean);
    groups = around ? [around] : [];
  }
  groups = groups.filter(id => !isLocked(ctx, id));
  if (groups.length === 0) return NOTHING;
  const select = groups
    .flatMap(id => childrenOf(ctx.doc, id))
    .filter(id => !groups.includes(id));
  return {
    ops: groups.map((id): Op => ({ op: 'ungroup', id })),
    select,
  };
};

/** Arguments of `renameGroup`. */
export interface RenameGroupArgs {
  /** The group. */
  id: Id;
  /** Its new title, trimmed; empty clears it. */
  label: string;
}

/** Sets a group's title (its `label`, drawn on the frame). */
export const renameGroup: Command<RenameGroupArgs> = (ctx, args) => {
  const found = lookup(ctx.doc, args.id);
  const label = args.label.trim();
  if (found?.kind !== 'group' || (found.el.label ?? '') === label)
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
function reorders(list: readonly { id: Id }[], wanted: readonly Id[]): Op[] {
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

/** Paint order of the selection, front or back, list by list. Groups bring
 *  their contents. Messages keep their place: for them, order is time. */
function stack(doc: DiagramDoc, ids: readonly Id[], front: boolean): Op[] {
  const chosen = new Set(
    withDescendants(doc, ids).filter(id => {
      const found = lookup(doc, id);
      return found?.kind !== 'edge' || found.el.variant !== 'message';
    })
  );
  const ops: Op[] = [];
  for (const list of [doc.nodes, doc.edges, doc.groups ?? []]) {
    const ids = list.map(el => el.id);
    const mine = ids.filter(id => chosen.has(id));
    const rest = ids.filter(id => !chosen.has(id));
    ops.push(
      ...reorders(list, front ? [...rest, ...mine] : [...mine, ...rest])
    );
  }
  return ops;
}

/** Brings elements, or the selection, to the front, keeping their order. */
export const bringToFront: Command<TargetArgs> = (ctx, args) => ({
  ops: stack(ctx.doc, targets(ctx, args.ids), true),
});

/** Sends elements, or the selection, to the back, keeping their order. */
export const sendToBack: Command<TargetArgs> = (ctx, args) => ({
  ops: stack(ctx.doc, targets(ctx, args.ids), false),
});

/** Arguments of `moveLayer`. */
export interface MoveLayerArgs {
  /** The node, edge or group. */
  id: Id;
  /** `up` paints it one place later (in front), `down` one earlier. */
  dir: 'up' | 'down';
}

/** Moves one element one place in its own list, as the layers panel does.
 *  For a message, that is a step in time. */
export const moveLayer: Command<MoveLayerArgs> = (ctx, { id, dir }) => {
  const list = listOf(ctx.doc, id);
  const at = list.findIndex(el => el.id === id);
  const to = at + (dir === 'up' ? 1 : -1);
  if (at < 0 || to < 0 || to >= list.length) return NOTHING;
  return { ops: [{ op: 'reorder', id, to }] };
};

/** Arguments of `reorderLayer` and `moveGroup`. */
export interface ReorderLayerArgs {
  /** The element to move. */
  id: Id;
  /** The element whose place it takes. */
  over: Id;
}

/** Moves an element to another's place in the same list, as dragging a
 *  row in the layers panel does. */
export const reorderLayer: Command<ReorderLayerArgs> = (ctx, { id, over }) => {
  const list = listOf(ctx.doc, id);
  const from = list.findIndex(el => el.id === id);
  const to = list.findIndex(el => el.id === over);
  if (from < 0 || to < 0 || from === to) return NOTHING;
  return { ops: [{ op: 'reorder', id, to }] };
};

/** Moves the nodes that sit directly in a group, as one block, to just
 *  before the nodes of another group (or before a node), as dragging a group
 *  row in the layers panel does. */
export const moveGroup: Command<ReorderLayerArgs> = (ctx, { id, over }) => {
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

/** Paint order of the selection one step forward or back, list by list:
 *  each selected element trades places with the unselected element next to
 *  its run, so the selection keeps its own order. Groups bring their
 *  contents; messages keep their place. */
function step(doc: DiagramDoc, ids: readonly Id[], forward: boolean): Op[] {
  const chosen = new Set(
    withDescendants(doc, ids).filter(id => {
      const found = lookup(doc, id);
      return found?.kind !== 'edge' || found.el.variant !== 'message';
    })
  );
  const ops: Op[] = [];
  for (const list of [doc.nodes, doc.edges, doc.groups ?? []]) {
    const order = list.map(el => el.id);
    const n = order.length;
    for (let k = 0; k < n - 1; k++) {
      // Forward walks from the front, back from the back, so a run of
      // selected elements passes one neighbour as a block.
      const i = forward ? n - 2 - k : k + 1;
      const j = forward ? i + 1 : i - 1;
      const a = order[i] as Id;
      const b = order[j] as Id;
      if (chosen.has(a) && !chosen.has(b)) {
        order[i] = b;
        order[j] = a;
      }
    }
    ops.push(...reorders(list, order));
  }
  return ops;
}

/** Brings elements, or the selection, one step forward in paint order. */
export const bringForward: Command<TargetArgs> = (ctx, args) => ({
  ops: step(ctx.doc, targets(ctx, args.ids), true),
});

/** Sends elements, or the selection, one step back in paint order. */
export const sendBackward: Command<TargetArgs> = (ctx, args) => ({
  ops: step(ctx.doc, targets(ctx, args.ids), false),
});
