/* Commands that add, connect, remove and edit single elements. */

import { isSequenceDoc } from '../model/backdrop';
import { SIDES } from '../model/constants';
import type {
  DiagramDoc,
  DiagramNode,
  Id,
  Point,
  PortName,
} from '../model/types';
import type { EdgeContent, NodeContent, Op } from '../ops/types';
import {
  childrenOf,
  isLocked,
  lookup,
  targets,
  withDescendants,
} from './model';
import type { Command, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** Arguments of `addNode`. */
export interface AddNodeArgs {
  /** The node's content: shape, label, size, style. Its id, when absent,
   *  comes from the context. Nothing is filled in for it. */
  node?: NodeContent;
  /** Top-left corner. A node already exactly there pushes the new one 24
   *  units down and right, until the place is free. Absent: the node's own
   *  `x` and `y`, or none, which leaves it to layout. */
  at?: Point;
}

/** Adds a node and selects it. */
export const addNode: Command<AddNodeArgs> = (ctx, args) => {
  const node: NodeContent = { ...args.node };
  node.id ??= ctx.newId('node');
  const at =
    args.at ??
    (node.x === undefined || node.y === undefined
      ? undefined
      : { x: node.x, y: node.y });
  if (at) {
    let { x, y } = at;
    const taken = new Set(ctx.doc.nodes.map(n => `${n.x},${n.y}`));
    while (taken.has(`${x},${y}`)) {
      x += 24;
      y += 24;
    }
    node.x = x;
    node.y = y;
  }
  return { ops: [{ op: 'add', node }], select: [node.id] };
};

/** Arguments of `connect`. */
export interface ConnectArgs {
  /** The node or group the edge starts at. */
  from: Id;
  /** The node or group the edge ends at. */
  to: Id;
  /** The edge's other fields (label, ports, style, `y` for a message). */
  edge?: Omit<EdgeContent, 'from' | 'to'>;
}

/** The ends a new edge gets in a diagram whose relations always have
 *  them, as Mermaid writes its commonest: an ER relationship from exactly
 *  one to zero or more (`||--o{`), a class association with an open
 *  arrowhead (`-->`). */
const KIND_ENDS: Record<string, Pick<EdgeContent, 'fromHead' | 'toHead'>> = {
  er: { fromHead: 'one', toHead: 'zeroOrMany' },
  class: { toHead: 'open' },
};

/** The ends a new edge gets in `doc` when it names neither: see
 *  `KIND_ENDS`. @internal */
export function kindEnds(
  doc: DiagramDoc
): Pick<EdgeContent, 'fromHead' | 'toHead'> {
  return { ...KIND_ENDS[doc.kind ?? ''] };
}

function isLifeline(doc: DiagramDoc, id: Id): boolean {
  const found = lookup(doc, id);
  return found?.kind === 'node' && found.el.shape === 'lifeline';
}

/**
 * Draws an edge and selects it. Between two lifelines it is a sequence
 * message, unless the edge says otherwise. In an ER or a class diagram an
 * edge that names neither end gets the ends that kind of diagram draws:
 * exactly one to zero or more in an ER diagram, an association with an
 * open arrowhead in a class diagram. A message with a `y` takes its
 * place in time order among the messages that have one: before the first
 * whose `y` is greater. Other edges go at the end.
 */
export const connect: Command<ConnectArgs> = (ctx, args) => {
  const { from, to } = args;
  if (!lookup(ctx.doc, from) || !lookup(ctx.doc, to)) return NOTHING;
  const edge: Omit<EdgeContent, 'from' | 'to'> = { ...args.edge };
  edge.id ??= ctx.newId('edge');
  if (edge.fromHead === undefined && edge.toHead === undefined)
    Object.assign(edge, KIND_ENDS[ctx.doc.kind ?? '']);
  if (
    edge.variant === undefined &&
    isLifeline(ctx.doc, from) &&
    isLifeline(ctx.doc, to)
  )
    edge.variant = 'message';
  const op: Op = { op: 'connect', from, to, edge };
  if (edge.variant === 'message' && edge.y !== undefined) {
    const y = edge.y;
    const at = ctx.doc.edges.findIndex(
      e => e.variant === 'message' && e.y !== undefined && e.y > y
    );
    if (at >= 0) op.at = at;
  }
  return { ops: [op], select: [edge.id] };
};

/** Arguments of commands that act on some elements, or on the selection
 *  when `ids` is absent. */
export interface TargetArgs {
  /** The elements to act on. Absent: the selection. */
  ids?: readonly Id[];
}

/**
 * Deletes elements: a node takes its edges and the nodes pinned to it, and
 * a group takes everything in it. Locked elements stay, and so do the groups
 * around them, so nothing locked changes place. The selection empties.
 */
export const deleteElements: Command<TargetArgs> = (ctx, args) => {
  const doc = ctx.doc;
  const all = withDescendants(doc, targets(ctx, args.ids));
  const keep = new Set(all.filter(id => isLocked(ctx, id)));
  // A group survives when something it holds survives.
  for (const id of keep)
    for (let p = lookup(doc, id); p && p.kind !== 'edge'; ) {
      const up = p.el.group;
      if (up === undefined || keep.has(up)) break;
      keep.add(up);
      p = lookup(doc, up);
    }
  const doomed = all.filter(id => !keep.has(id));
  // Ops refuse an id that an earlier remove already took with it, so follow
  // the cascades: pinned nodes and the edges at removed nodes and groups.
  const gone = new Set<Id>();
  const ops: Op[] = [];
  const takeNode = (id: Id) => {
    gone.add(id);
    for (const n of doc.nodes)
      if (n.lifeline === id && !gone.has(n.id)) takeNode(n.id);
  };
  for (const id of doomed)
    if (lookup(doc, id)?.kind === 'node' && !gone.has(id)) {
      ops.push({ op: 'remove', id });
      takeNode(id);
    }
  const groups = doomed.filter(id => lookup(doc, id)?.kind === 'group');
  for (const id of doomed) {
    const found = lookup(doc, id);
    if (found?.kind !== 'edge') continue;
    const { from, to } = found.el;
    if (!gone.has(from) && !gone.has(to)) ops.push({ op: 'remove', id });
  }
  // Inner groups first, so each one dissolves into a group that still goes.
  for (const id of groups.reverse()) ops.push({ op: 'remove', id });
  if (ops.length === 0) return NOTHING;
  return { ops, select: ctx.selection.filter(id => keep.has(id)) };
};

/** Arguments of `relabel`. */
export interface RelabelArgs {
  /** The node, edge or group. */
  id: Id;
  /** The new label. An empty label clears the field. */
  label: string;
}

/** Changes the label of a node, an edge or a group. */
export const relabel: Command<RelabelArgs> = (ctx, { id, label }) => {
  const found = lookup(ctx.doc, id);
  if (!found || (found.el.label ?? '') === label) return NOTHING;
  return {
    ops: [
      label === ''
        ? { op: 'update', id, unset: ['label'] }
        : { op: 'update', id, set: { label } },
    ],
  };
};

/** Arguments of `patch`. */
export interface PatchArgs {
  /** The node, edge or group. */
  id: Id;
  /** Fields to change. `null` or `undefined` clears a field. `style` and
   *  `meta` merge one level deep, as `update` does. */
  set: Readonly<Record<string, unknown>>;
}

/** Changes some fields of one element, as the inspector does. Locks do not
 *  apply: this is not direct manipulation. */
export const patch: Command<PatchArgs> = (ctx, args) => {
  if (!lookup(ctx.doc, args.id)) return NOTHING;
  const set: Record<string, unknown> = {};
  const unset: string[] = [];
  for (const [key, value] of Object.entries(args.set))
    if (value === undefined || value === null) unset.push(key);
    else set[key] = value;
  const op: Op = { op: 'update', id: args.id };
  if (Object.keys(set).length > 0) op.set = set;
  if (unset.length > 0) op.unset = unset;
  return op.set || op.unset ? { ops: [op] } : NOTHING;
};

/** Arguments of `reconnect`. */
export interface ReconnectArgs {
  /** The edge. */
  id: Id;
  /** Which end moves. */
  end: 'from' | 'to';
  /** The node or group the end goes to; may be the one it is on. */
  target: Id;
  /** Where on the target to attach. Absent: the router picks. */
  port?: PortName;
  /** Where along the side `port` names the end sits, from 0 to 1, as
   *  `fromAt` and `toAt` say; the end is then fixed there. Kept only with
   *  a side of a node. Absent or null: the end shares the middle of its
   *  side with the other ends there. */
  at?: number | null;
}

/**
 * Moves one end of an edge to another node or group, to another port of
 * the same one, or along its side. Whatever the end does not say goes: an
 * end moved to another element loses the port and the place it had, and
 * the edge loses its bends, which belonged to the old route; an end given
 * another port, or none, loses its place. Locked edges stay.
 */
export const reconnect: Command<ReconnectArgs> = (ctx, args) => {
  const found = lookup(ctx.doc, args.id);
  const target = lookup(ctx.doc, args.target);
  if (found?.kind !== 'edge' || !target) return NOTHING;
  if (isLocked(ctx, args.id)) return NOTHING;
  const e = found.el;
  const portKey = args.end === 'from' ? 'fromPort' : 'toPort';
  const atKey = args.end === 'from' ? 'fromAt' : 'toAt';
  const at =
    typeof args.at === 'number' &&
    args.at >= 0 &&
    args.at <= 1 &&
    target.kind === 'node' &&
    (SIDES as readonly string[]).includes(args.port ?? '')
      ? args.at
      : undefined;
  const set: Record<string, unknown> = {};
  const unset: string[] = [];
  const want = (key: string, value: unknown): void => {
    if (value === undefined) {
      if ((e as unknown as Record<string, unknown>)[key] !== undefined)
        unset.push(key);
    } else if ((e as unknown as Record<string, unknown>)[key] !== value)
      set[key] = value;
  };
  if (e[args.end] !== args.target) {
    // The op drops the old port, the old place and the bends.
    set[args.end] = args.target;
    if (args.port !== undefined) set[portKey] = args.port;
    if (at !== undefined) set[atKey] = at;
  } else {
    want(portKey, args.port);
    want(atKey, at);
  }
  if (Object.keys(set).length === 0 && unset.length === 0) return NOTHING;
  const op: Op = { op: 'update', id: args.id };
  if (Object.keys(set).length > 0) op.set = set;
  if (unset.length > 0) op.unset = unset;
  return { ops: [op] };
};

/** Arguments of `setHidden`. */
export interface SetHiddenArgs extends TargetArgs {
  /** Hide or show. Absent: each element flips. */
  hidden?: boolean;
}

/** Hides or shows elements. A hidden group hides its frame only. */
export const setHidden: Command<SetHiddenArgs> = (ctx, args) => {
  const ops: Op[] = [];
  for (const id of targets(ctx, args.ids)) {
    const was = lookup(ctx.doc, id)?.el.hidden === true;
    const now = args.hidden ?? !was;
    if (now === was) continue;
    ops.push(
      now
        ? { op: 'update', id, set: { hidden: true } }
        : { op: 'update', id, unset: ['hidden'] }
    );
  }
  return { ops };
};

/** Arguments of `setBackdrop`. */
export interface SetBackdropArgs extends TargetArgs {
  /** Send behind the lines or bring in front of them. Absent: send behind
   *  when any of them is not a backdrop, else bring them all in front. */
  backdrop?: boolean;
}

/** The nodes `setBackdrop` acts on for `ids`: nodes themselves, and the
 *  nodes inside a group that is not drawn, which stands for what it holds.
 *  A frame, an edge and a lifeline are left alone, and so is every node of
 *  a sequence diagram, which ignores backdrops. */
function backdropTargets(doc: DiagramDoc, ids: readonly Id[]): Id[] {
  if (isSequenceDoc(doc)) return [];
  const out: Id[] = [];
  const seen = new Set<Id>();
  const visit = (id: Id): void => {
    if (seen.has(id)) return;
    seen.add(id);
    const found = lookup(doc, id);
    if (found?.kind === 'node') {
      if (found.el.shape !== 'lifeline') out.push(id);
    } else if (
      found?.kind === 'group' &&
      found.el.frame === false &&
      !found.el.collapsed
    )
      for (const c of childrenOf(doc, id)) visit(c);
  };
  for (const id of ids) visit(id);
  return out;
}

/** Sends nodes behind the lines as backdrops, or brings them back in
 *  front: drawn beneath every edge, out of their way, and left where they
 *  are by layout. */
export const setBackdrop: Command<SetBackdropArgs> = (ctx, args) => {
  const ids = backdropTargets(ctx.doc, targets(ctx, args.ids));
  const isOn = (id: Id) =>
    (lookup(ctx.doc, id)?.el as DiagramNode | undefined)?.backdrop === true;
  const on = args.backdrop ?? ids.some(id => !isOn(id));
  const ops: Op[] = [];
  for (const id of ids)
    if (isOn(id) !== on)
      ops.push(
        on
          ? { op: 'update', id, set: { backdrop: true } }
          : { op: 'update', id, unset: ['backdrop'] }
      );
  return { ops };
};
