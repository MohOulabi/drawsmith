/* Commands about what a frame holds and how it shows: moving elements into
   or out of a group, collapsing a frame to one box, and locking. */

import type { Rect } from '../geometry/types';
import { docTree, isTreeDoc } from '../model/tree-doc';
import type { Id } from '../model/types';
import type { Op } from '../ops/types';
import type { TargetArgs } from './elements';
import {
  ancestors,
  childrenOf,
  isLocked,
  lookup,
  parentOf,
  targets,
} from './model';
import type { Command, CommandContext, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** Arguments of `setGroup`. */
export interface SetGroupArgs extends TargetArgs {
  /** The group they go into, or null for none. */
  group: Id | null;
  /** Bounds for groups this leaves holding nothing that have none of
   *  their own, by id. A group with no members and no bounds is not drawn,
   *  so a frame emptied by a drop takes these to stay on the canvas. */
  empty?: Readonly<Record<Id, Rect>>;
}

/**
 * Puts nodes and groups, or the selection, directly into a group that
 * exists, or out of every group with `group: null`, as dropping them on a
 * frame or on open canvas does. Edges, locked elements, elements already
 * there, and a group asked to go into itself or into something it holds
 * are left as they are. Positions do not change, except that a group
 * left empty takes its bounds from `empty`.
 */
export const setGroup: Command<SetGroupArgs> = (ctx, args) => {
  const into = args.group;
  if (into !== null && lookup(ctx.doc, into)?.kind !== 'group') return NOTHING;
  const around = into === null ? [] : [into, ...ancestors(ctx.doc, into)];
  const ops: Op[] = [];
  const moved = new Set<Id>();
  const left = new Set<Id>();
  for (const id of targets(ctx, args.ids)) {
    const found = lookup(ctx.doc, id);
    const from = parentOf(ctx.doc, id);
    if (!found || found.kind === 'edge' || isLocked(ctx, id)) continue;
    if (around.includes(id) || from === (into ?? undefined)) continue;
    moved.add(id);
    if (from !== undefined) left.add(from);
    ops.push(
      into === null
        ? { op: 'update', id, unset: ['group'] }
        : { op: 'update', id, set: { group: into } }
    );
  }
  for (const g of left) {
    const box = args.empty?.[g];
    const found = lookup(ctx.doc, g);
    if (!box || found?.kind !== 'group' || found.el.w !== undefined) continue;
    if (childrenOf(ctx.doc, g).every(c => moved.has(c)))
      ops.push({
        op: 'update',
        id: g,
        set: { x: box.x, y: box.y, w: box.w, h: box.h },
      });
  }
  return { ops };
};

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
  if (!isTreeDoc(doc, ctx)) return [];
  const tree = docTree(doc);
  return ids.filter(
    id =>
      lookup(doc, id)?.kind === 'node' &&
      (tree.children.get(id)?.length ?? 0) > 0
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
