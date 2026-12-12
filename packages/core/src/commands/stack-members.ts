/* Building a stack a member at a time: what the tree commands and adding
   a connected node do where what they are given is a member of a stack
   (an event of a timeline's period, a task of a journey's stage, a card
   of a board's column) rather than a node of a tree. A new member is like
   the one it goes after and takes the next turn; a new stack is like the
   one it goes after, empty, in the next turn of the stack round both; and
   moving one place earlier or later is moving a turn. */

import { isStack, stackOf } from '../model/stack';
import type {
  DiagramDoc,
  DiagramGroup,
  DiagramNode,
  Id,
  Side,
} from '../model/types';
import type { GroupContent, NodeContent, Op } from '../ops/types';
import type { ConnectedNodePlan } from './add-connected';
import { setGroup, stackTurn } from './frames';
import { isLocked, lookup } from './model';
import type { CommandContext, CommandResult } from './types';

/** A new member like `src`: its shape, width, style, icon and
 *  stereotype, with nothing written in it. Its height is left to its
 *  words, since members of a stack are sized one by one. */
export function memberLike(src: DiagramNode | undefined): NodeContent {
  const out: NodeContent = { label: '' };
  if (!src) return out;
  if (src.shape !== undefined) out.shape = src.shape;
  if (src.w !== undefined) out.w = src.w;
  if (src.style !== undefined) out.style = { ...src.style };
  if (src.icon !== undefined) out.icon = src.icon;
  if (src.stereotype !== undefined) out.stereotype = src.stereotype;
  return out;
}

/**
 * The first member of an empty stack: like the last member of the
 * nearest stack beside it in the stack that holds them (the one before it
 * first), as an event added to a new period of a timeline is like the
 * events of the period before. A colour that member wears as its stack's
 * is the empty stack's colour on the new one, or none. A plain member
 * with nothing written in it when no stack beside it holds one.
 */
function firstLike(doc: DiagramDoc, stack: DiagramGroup): NodeContent {
  const holder = stackOf(doc, stack.id);
  const row = (doc.groups ?? []).filter(
    g => holder && g.group === holder.id && isStack(g)
  );
  const at = row.indexOf(stack);
  for (let k = 1; k < row.length; k++)
    for (const side of [at - k, at + k]) {
      const near = row[side];
      const src = doc.nodes.findLast(
        n => near && n.group === near.id && stackOf(doc, n.id)
      );
      if (!near || !src) continue;
      const out = memberLike(src);
      const worn = src.style?.color;
      if (out.style && worn !== undefined && worn === near.style?.color) {
        const { color: _c, ...rest } = out.style;
        const color = stack.style?.color;
        out.style = color === undefined ? rest : { ...rest, color };
        if (Object.keys(out.style).length === 0) delete out.style;
      }
      return out;
    }
  return memberLike(undefined);
}

/** The index in `nodes` just after the last node of `nodes` that is in
 *  `group`, or after `after` when given. */
function nodeIndex(doc: DiagramDoc, group: Id, after?: Id): number {
  let at = -1;
  doc.nodes.forEach((n, i) => {
    if (after === undefined ? n.group === group : n.id === after) at = i;
  });
  return at < 0 ? doc.nodes.length : at + 1;
}

/** An op that adds `node` at index `at` of `nodes`. */
function addAt(doc: DiagramDoc, node: NodeContent, at: number): Op {
  const op: Op = { op: 'add', node };
  if (at < doc.nodes.length) op.at = at;
  return op;
}

/**
 * Adds an empty stack after stack `id` in the stack that holds it, like
 * it (its rule, style and frame) with an empty title, and selects it; or
 * undefined when `id` is no stack held by one. Nothing when the stack
 * round it is locked. @internal
 */
export function addStackAfter(
  ctx: CommandContext,
  id: Id,
  content?: Partial<GroupContent>
): CommandResult | undefined {
  const found = lookup(ctx.doc, id);
  if (found?.kind !== 'group' || !isStack(found.el)) return undefined;
  const holder = stackOf(ctx.doc, id);
  if (!holder) return undefined;
  if (isLocked(ctx, holder.id)) return { ops: [] };
  const like: DiagramGroup = found.el;
  const newId = content?.id ?? ctx.newId('group');
  const groups = ctx.doc.groups ?? [];
  const at = groups.findIndex(g => g.id === id) + 1;
  const group: GroupContent = {
    label: '',
    ...(like.frame === undefined ? {} : { frame: like.frame }),
    ...(like.style === undefined ? {} : { style: { ...like.style } }),
    ...content,
    id: newId,
    group: holder.id,
    layout: { ...like.layout, name: 'stack' },
  };
  const op: Op = { op: 'add', group };
  if (at < groups.length) op.at = at;
  return { ops: [op], select: [newId] };
}

/**
 * What `addChild` and `addSibling` do with `id` (or the one selected
 * element) where it is a stack or a member of one, or undefined where it
 * is neither. A member node takes a new member like it in the next turn;
 * a stack held by a stack, given to `addSibling`, a new empty stack like
 * it after it; a stack given to `addChild`, a new last member like its
 * last (a stack of stacks, a new stack like its last). @internal
 */
export function stackAdd(
  ctx: CommandContext,
  id: Id | undefined,
  how: 'child' | 'sibling',
  content?: NodeContent
): CommandResult | undefined {
  const doc = ctx.doc;
  const at = id ?? (ctx.selection.length === 1 ? ctx.selection[0] : undefined);
  if (at === undefined) return undefined;
  const found = lookup(doc, at);
  if (!found || found.kind === 'edge') return undefined;
  if (found.kind === 'group' && isStack(found.el) && how === 'child') {
    if (isLocked(ctx, at)) return { ops: [] };
    const nodes = doc.nodes.filter(n => n.group === at);
    const inner = (doc.groups ?? []).filter(g => g.group === at);
    const lastGroup = inner[inner.length - 1];
    if (nodes.length === 0 && lastGroup && isStack(lastGroup))
      return addStackAfter(ctx, lastGroup.id);
    const node: NodeContent = {
      ...(nodes.length > 0
        ? memberLike(nodes[nodes.length - 1])
        : firstLike(doc, found.el)),
      ...content,
      group: at,
    };
    node.id ??= ctx.newId('node');
    return {
      ops: [addAt(doc, node, nodeIndex(doc, at))],
      select: [node.id],
    };
  }
  const stack = stackOf(doc, at);
  if (!stack) return undefined;
  if (found.kind === 'group') return addStackAfter(ctx, at);
  if (isLocked(ctx, stack.id)) return { ops: [] };
  const node: NodeContent = {
    ...memberLike(found.el),
    ...content,
    group: stack.id,
  };
  node.id ??= ctx.newId('node');
  return {
    ops: [addAt(doc, node, nodeIndex(doc, stack.id, at))],
    select: [node.id],
  };
}

/**
 * What `moveSibling` does with `id` (or the one selected element) where
 * it is a member of a stack: it takes the turn before or after its own,
 * or nothing at either end; undefined where it is no member. @internal
 */
export function stackMove(
  ctx: CommandContext,
  id: Id | undefined,
  dir: 'before' | 'after'
): CommandResult | undefined {
  const at = id ?? (ctx.selection.length === 1 ? ctx.selection[0] : undefined);
  if (at === undefined) return undefined;
  const stack = stackOf(ctx.doc, at);
  if (!stack) return undefined;
  if (isLocked(ctx, at)) return { ops: [] };
  const args = stackTurn(ctx.doc, stack.id, [at], dir === 'before' ? -1 : 1);
  if (!args) return { ops: [] };
  const done = setGroup(ctx, args);
  return { ...done, select: [at] };
}

/** The side of a member of a stack that points back along it: the start
 *  of its stack, the top of a column, the reading start of a row. */
function backSide(doc: DiagramDoc, stack: DiagramGroup): Side {
  if ((stack.layout?.axis ?? 'down') === 'down') return 'top';
  return doc.direction === 'RL' ? 'right' : 'left';
}

/**
 * The plan `addConnectedNode` follows from a member of a stack: a new
 * member like it, in the same stack, in the turn after it (before it from
 * the side that points back along the stack), with no line, since the
 * stack's order says what follows what. Its place is kept only to show
 * where it lands; the add writes none. @internal
 */
export function stackPlan(
  ctx: CommandContext,
  plain: ConnectedNodePlan,
  side: Side
): ConnectedNodePlan | null {
  const doc = ctx.doc;
  const stack = stackOf(doc, plain.from);
  const found = lookup(doc, plain.from);
  if (!stack || found?.kind !== 'node') return null;
  if (isLocked(ctx, stack.id)) return null;
  const node = {
    ...memberLike(found.el),
    id: plain.node.id,
    x: plain.node.x,
    y: plain.node.y,
    group: stack.id,
  };
  const at =
    side === backSide(doc, stack)
      ? doc.nodes.findIndex(n => n.id === plain.from)
      : nodeIndex(doc, stack.id, plain.from);
  return { from: plain.from, node, nodeAt: at, stacked: true };
}
