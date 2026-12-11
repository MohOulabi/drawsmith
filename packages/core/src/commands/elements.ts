/* Commands that add, connect, remove and edit single elements. */

import { isSequenceCanvas, isSequenceRule } from '../kinds/find';
import type { Kind } from '../kinds/kind';
import { unmetNeeds } from '../kinds/unit';
import { isActivationBar } from '../model/bar';
import { isSide } from '../model/constants';
import { editingOf } from '../model/editing';
import { END_FIELDS } from '../model/ends';
import { placingRegion, regionsOf } from '../model/region';
import { isStack, stackOf } from '../model/stack';
import { isTreeDoc, treeOf } from '../model/tree-doc';
import type {
  DiagramDoc,
  DiagramNode,
  Id,
  Point,
  PortName,
  TextRun,
} from '../model/types';
import { applyOps } from '../ops/apply';
import type { EdgeContent, NodeContent, Op } from '../ops/types';
import type { DrawnBoxesArgs } from './boxes';
import { closeLanes } from './lanes';
import {
  childrenOf,
  isLocked,
  lookup,
  targets,
  withDescendants,
} from './model';
import { addMessage } from './sequence';
import type { Command, CommandContext, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** Arguments of `addNode`. */
export interface AddNodeArgs {
  /** The node's content: shape, label, size, style. Its id, when absent,
   *  comes from the context. Nothing else is filled in for it, but in a
   *  stack (see `index`). */
  node?: NodeContent;
  /** Top-left corner. A node already exactly there pushes the new one 24
   *  units down and right, until the place is free. Absent: the node's own
   *  `x` and `y`, or none, which leaves it to layout. */
  at?: Point;
  /** Where it goes among the members of `node.group` when that group has
   *  `stack`, counted as `setGroup` counts: 0 is first, and past the last
   *  (or absent) is after the last node there. Ignored for a group that
   *  does not stack. A node that does not give its own width or text
   *  alignment takes them from the member it goes after, or from the
   *  first member when it goes first, so it matches its siblings. In a
   *  sequence diagram, a lifeline's turn among the lifelines, counted the
   *  same way. */
  index?: number;
}

/** Adds a node and selects it, unless it would go into a group that is
 *  locked (`lockedBy`), which takes nothing new in. A node added into a
 *  group with `stack`
 *  has no place: the stack gives it one, at `index` among its members,
 *  and it takes its width and text alignment from its neighbour there.
 *  A lifeline added to a sequence diagram, or into a sequence region (its
 *  `group`), has no place either: it stands at turn `index` among the
 *  lifelines there, as the participants of the Mermaid it is written as
 *  are read in order. */
export const addNode: Command<AddNodeArgs> = (ctx, args) => {
  // A locked group takes nothing new in.
  if (args.node?.group !== undefined && isLocked(ctx, args.node.group))
    return NOTHING;
  const node: NodeContent = { ...args.node };
  node.id ??= ctx.newId('node');
  if (
    node.shape === 'lifeline' &&
    (node.group === undefined
      ? editingOf(ctx.doc, null, ctx).drawnAs === 'sequence'
      : isSequenceRule(
          regionsOf(ctx.doc).byId.get(node.group)?.rule,
          ctx.kinds
        ))
  ) {
    delete node.x;
    delete node.y;
    const op: Op = { op: 'add', node };
    const at = lifelineTurn(ctx.doc, node.group, args.index);
    if (at !== undefined) op.at = at;
    return { ops: [op], select: [node.id] };
  }
  const into =
    node.group === undefined ? undefined : lookup(ctx.doc, node.group);
  if (into?.kind === 'group' && isStack(into.el)) {
    delete node.x;
    delete node.y;
    const like = neighbourIn(ctx.doc, into.el.id, args.index);
    if (like?.w !== undefined) node.w ??= like.w;
    const align = like?.style?.align;
    if (align !== undefined && node.style?.align === undefined)
      node.style = { ...node.style, align };
    const op: Op = { op: 'add', node };
    const at = turnIn(ctx.doc, into.el.id, args.index);
    if (at !== undefined) op.at = at;
    return { ops: [op], select: [node.id] };
  }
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

/** Where in `doc.nodes` a lifeline taking turn `index` among the
 *  lifelines of the region `region` (the canvas when undefined) goes:
 *  before the lifeline now at that turn, else just after the last;
 *  undefined for the end of the list. */
function lifelineTurn(
  doc: DiagramDoc,
  region: Id | undefined,
  index: number | undefined
): number | undefined {
  const lifelines = doc.nodes.filter(
    n =>
      n.shape === 'lifeline' && placingRegion(doc, n.id)?.group?.id === region
  );
  const before =
    index === undefined ? undefined : lifelines[Math.max(0, index)];
  if (before !== undefined) return doc.nodes.indexOf(before);
  const last = lifelines.at(-1);
  if (last === undefined) return undefined;
  const i = doc.nodes.indexOf(last) + 1;
  return i < doc.nodes.length ? i : undefined;
}

/** The node member of stack `stack` that a node taking turn `index`
 *  there looks like: the one it goes after, else the first; undefined in
 *  a stack with no node member. */
function neighbourIn(
  doc: DiagramDoc,
  stack: Id,
  index: number | undefined
): DiagramNode | undefined {
  const members = doc.nodes.filter(
    n => n.group === stack && stackOf(doc, n.id)
  );
  const at =
    index === undefined || index > members.length
      ? members.length
      : Math.max(0, index);
  return members[at - 1] ?? members[0];
}

/** Where in `doc.nodes` a node taking turn `index` among the members of
 *  stack `stack` goes: before the member now at that turn, else just
 *  after the last node member; undefined for the end of the list. */
function turnIn(
  doc: DiagramDoc,
  stack: Id,
  index: number | undefined
): number | undefined {
  const members: Id[] = [];
  for (const n of doc.nodes)
    if (n.group === stack && stackOf(doc, n.id)) members.push(n.id);
  const before = index === undefined ? undefined : members[Math.max(0, index)];
  if (before !== undefined) return doc.nodes.findIndex(n => n.id === before);
  const last = members.at(-1);
  if (last === undefined) return undefined;
  const i = doc.nodes.findIndex(n => n.id === last) + 1;
  return i < doc.nodes.length ? i : undefined;
}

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
 * Draws an edge and selects it, unless either end is locked
 * (`lockedBy`). Between two lifelines it is a sequence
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
  // A locked end takes no new line, as a line drawn by hand cannot end on
  // it.
  if (isLocked(ctx, from) || isLocked(ctx, to)) return NOTHING;
  const edge: Omit<EdgeContent, 'from' | 'to'> = { ...args.edge };
  edge.id ??= ctx.newId('edge');
  if (edge.fromHead === undefined && edge.toHead === undefined)
    Object.assign(edge, KIND_ENDS[ctx.doc.kind ?? '']);
  if (
    edge.variant === undefined &&
    isLifeline(ctx.doc, from) &&
    isLifeline(ctx.doc, to)
  ) {
    // Between two lifelines of one diagram with no line of its own given:
    // a message after the last, as `addMessage` adds one.
    if (edge.y === undefined) {
      const { variant: _v, ...rest } = edge;
      const added = addMessage(ctx, { from, to, edge: rest });
      if (added.ops.length > 0) return added;
    }
    edge.variant = 'message';
  }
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

/** Arguments of `deleteElements`. */
export interface DeleteArgs extends TargetArgs, DrawnBoxesArgs {
  /** Where the children of a deleted node of a tree go (an org chart's
   *  reports, a mind map's topics): `up` (the default) hangs them under
   *  the deleted node's own parent, in its place among that parent's
   *  children, as most org chart tools do. `roots` leaves them roots of
   *  their own. */
  children?: 'up' | 'roots';
}

/**
 * Deletes elements: a node takes its edges and the nodes pinned to it, and
 * a group takes everything in it. Locked elements stay, and so do the groups
 * around them, so nothing locked changes place. On a kanban board the cards
 * either side of those deleted are joined in their column's chain, so the
 * column keeps its order. In a tree, the children of a deleted node hang
 * under its parent in its place, or under the nearest node above it that
 * stays (`children`). A swimlane deleted takes its steps with it, as any
 * frame does, and the lanes after it move back to close the gap. The
 * selection empties. In a unit of a host's kind that says what its
 * things need (`Kind.editing.needs`), whatever would be left needing
 * something deleted goes in the same step.
 */
export const deleteElements: Command<DeleteArgs> = (ctx, args) => {
  let ids = targets(ctx, args.ids);
  let out = deleteThese(ctx, args, ids);
  // What a kind says its things need: whatever the delete would leave
  // needing something gone goes too, and so on until nothing is left
  // wanting, a locked thing aside.
  if (!ctx.kinds?.some(k => k?.editing?.needs)) return out;
  // What already lacked something before this delete is not its doing.
  const before = new Set(unmetNeeds(ctx.doc, ctx.kinds));
  for (;;) {
    const after = applyOps(ctx.doc, out.ops);
    if (!after.ok) return out;
    const taken = new Set(ids);
    const more = unmetNeeds(after.doc, ctx.kinds).filter(
      id => !taken.has(id) && !before.has(id) && !isLocked(ctx, id)
    );
    if (more.length === 0) return out;
    ids = [...ids, ...more];
    out = deleteThese(ctx, args, ids);
  }
};

/* The delete of `ids` as `deleteElements` describes it, before what a
   kind's things need is asked. */
function deleteThese(
  ctx: CommandContext,
  args: DeleteArgs,
  ids: readonly Id[]
): CommandResult {
  const doc = ctx.doc;
  const all = withDescendants(doc, ids);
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
  for (const id of emptiedParts(ctx, doomed)) doomed.push(id);
  // A region holds its members as a frame does, and is nothing without
  // them: one emptied by this delete goes with its last member, and so
  // does a region round it that it leaves empty. A plain group stays.
  const going = new Set(doomed);
  for (let grew = true; grew; ) {
    grew = false;
    for (const g of doc.groups ?? []) {
      if (going.has(g.id) || !g.layout || isStack(g)) continue;
      const held = childrenOf(doc, g.id);
      if (held.length > 0 && held.every(id => going.has(id))) {
        going.add(g.id);
        doomed.unshift(g.id);
        grew = true;
      }
    }
  }
  // Ops refuse an id that an earlier remove already took with it, so follow
  // the cascades: pinned nodes and the edges at removed nodes and groups.
  const gone = new Set<Id>();
  const ops: Op[] = [];
  const takeNode = (id: Id) => {
    gone.add(id);
    for (const n of doc.nodes)
      if (n.lifeline === id && !gone.has(n.id)) takeNode(n.id);
  };
  ops.push(...closeLanes(ctx, going, args.boxes));
  if (args.children !== 'roots') ops.push(...adoptions(ctx, going));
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
}

/** The fragments, activation bars and notes not tied to a lifeline whose
 *  every message goes with `doomed` (a message goes when it is named or
 *  when a node at one of its ends goes), so none is left behind to wrap
 *  the messages that close up under it. A note tied to a lifeline keeps
 *  its row, and a locked part stays. */
function emptiedParts(ctx: CommandContext, doomed: readonly Id[]): Id[] {
  const doc = ctx.doc;
  const named = new Set(doomed);
  const nodes = new Set<Id>();
  const take = (id: Id) => {
    nodes.add(id);
    for (const n of doc.nodes)
      if (n.lifeline === id && !nodes.has(n.id)) take(n.id);
  };
  for (const id of doomed) if (lookup(doc, id)?.kind === 'node') take(id);
  const going: boolean[] = [];
  for (const e of doc.edges)
    if (e.variant === 'message')
      going.push(named.has(e.id) || nodes.has(e.from) || nodes.has(e.to));
  if (!going.includes(true)) return [];
  const byId = new Map(doc.nodes.map(n => [n.id, n]));
  const out: Id[] = [];
  for (const n of doc.nodes) {
    const r = n.messageRange;
    if (!r || nodes.has(n.id) || isLocked(ctx, n.id)) continue;
    const part =
      n.shape === 'fragment' ||
      (n.shape === 'note' && n.lifeline === undefined) ||
      isActivationBar(n, byId);
    if (!part) continue;
    const last = Math.min(r.to, going.length - 1);
    if (r.from > last) continue;
    let all = true;
    for (let k = r.from; k <= last && all; k++) all = going[k] === true;
    if (all) out.push(n.id);
  }
  return out;
}

/** The ops that hang the children of the nodes in `going` that stay
 *  under the nearest node above them that stays, each line in the place
 *  the deleted node's line stood among that node's children, in the order
 *  the deleted branch held them: in a tree only, and never a locked line. */
function adoptions(ctx: CommandContext, going: ReadonlySet<Id>): Op[] {
  const doc = ctx.doc;
  const order = doc.edges.map(e => e.id);
  const ops: Op[] = [];
  for (const id of going) {
    if (lookup(doc, id)?.kind !== 'node' || !isTreeDoc(doc, id, ctx)) continue;
    const tree = treeOf(doc, id);
    const up = tree.parent.get(id);
    const at = tree.line.get(id);
    // Each deleted branch once, from its topmost deleted node.
    if (up === undefined || at === undefined || going.has(up)) continue;
    const adopt = (kid: Id): void => {
      const line = tree.line.get(kid);
      if (!line || isLocked(ctx, line.id)) return;
      ops.push({ op: 'update', id: line.id, set: { from: up } });
      // Just before the line of the node it takes the place of.
      const from = order.indexOf(line.id);
      order.splice(from, 1);
      const to = order.indexOf(at.id);
      order.splice(to, 0, line.id);
      if (to !== from) ops.push({ op: 'reorder', id: line.id, to });
    };
    const visit = (d: Id): void => {
      for (const kid of tree.children.get(d) ?? [])
        if (going.has(kid)) visit(kid);
        else adopt(kid);
    };
    visit(id);
  }
  return ops;
}

/** Arguments of `relabel`. */
export interface RelabelArgs {
  /** The node, edge or group. */
  id: Id;
  /** The new label. An empty label clears the field. */
  label: string;
  /** The label's runs as well: a list sets them with the label, `null`
   *  takes them away. Absent: the runs it has are fitted to the new
   *  label, so their looks stay on the text the two share. */
  runs?: readonly TextRun[] | null;
}

/** Changes the label of a node, an edge or a group, unless it is locked
 *  (`lockedBy`), as its text field on the canvas does not open then. */
export const relabel: Command<RelabelArgs> = (ctx, { id, label, runs }) => {
  const found = lookup(ctx.doc, id);
  if (!found || isLocked(ctx, id)) return NOTHING;
  const had = (found.el as { labelRuns?: TextRun[] }).labelRuns;
  const sameRuns =
    runs === undefined ||
    JSON.stringify(runs ?? undefined) === JSON.stringify(had);
  if ((found.el.label ?? '') === label && sameRuns) return NOTHING;
  if (label === '') return { ops: [{ op: 'update', id, unset: ['label'] }] };
  if (runs === undefined)
    return { ops: [{ op: 'update', id, set: { label } }] };
  return {
    ops: [
      runs === null
        ? { op: 'update', id, set: { label }, unset: ['labelRuns'] }
        : { op: 'update', id, set: { label, labelRuns: runs } },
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

/** The fields that hold an element's words, which a person does not
 *  change on a locked element through any field. */
const WORD_FIELDS: ReadonlySet<string> = new Set([
  'label',
  'labelRuns',
  'name',
  'link',
  'compartments',
  'stereotype',
]);

/** Changes some fields of one element, as the inspector does. Locks apply
 *  only to its words (`label`, `name`, `link`, `compartments`,
 *  `stereotype`), which are
 *  left as they are on a locked element (`lockedBy`), as on the canvas;
 *  the other fields are not direct manipulation. */
export const patch: Command<PatchArgs> = (ctx, args) => {
  if (!lookup(ctx.doc, args.id)) return NOTHING;
  const locked = isLocked(ctx, args.id);
  const set: Record<string, unknown> = {};
  const unset: string[] = [];
  for (const [key, value] of Object.entries(args.set))
    if (locked && WORD_FIELDS.has(key)) continue;
    else if (value === undefined || value === null) unset.push(key);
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
  const { port: portKey, at: atKey } = END_FIELDS[args.end];
  const at =
    typeof args.at === 'number' &&
    args.at >= 0 &&
    args.at <= 1 &&
    target.kind === 'node' &&
    isSide(args.port)
      ? args.at
      : undefined;
  const set: Record<string, unknown> = {};
  const unset: string[] = [];
  const want = (key: typeof portKey | typeof atKey, value: unknown): void => {
    if (value === undefined) {
      if (e[key] !== undefined) unset.push(key);
    } else if (e[key] !== value) set[key] = value;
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

/** Hides or shows elements. A hidden group hides its frame only, but a
 *  region holds its members as a frame does: hiding one hides every node
 *  in it and the lines between them, and showing it shows them again, in
 *  the same step. */
export const setHidden: Command<SetHiddenArgs> = (ctx, args) => {
  const ops: Op[] = [];
  const done = new Set<Id>();
  const set = (id: Id, now: boolean): void => {
    if (done.has(id)) return;
    done.add(id);
    if ((lookup(ctx.doc, id)?.el.hidden === true) === now) return;
    ops.push(
      now
        ? { op: 'update', id, set: { hidden: true } }
        : { op: 'update', id, unset: ['hidden'] }
    );
  };
  for (const id of targets(ctx, args.ids)) {
    const found = lookup(ctx.doc, id);
    const now = args.hidden ?? found?.el.hidden !== true;
    set(id, now);
    if (found?.kind !== 'group' || !found.el.layout || isStack(found.el))
      continue;
    const held = new Set(
      withDescendants(ctx.doc, [id]).filter(
        m => lookup(ctx.doc, m)?.kind === 'node'
      )
    );
    for (const m of held) set(m, now);
    for (const e of ctx.doc.edges)
      if (held.has(e.from) && held.has(e.to)) set(e.id, now);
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
 *  a sequence diagram, which ignores backdrops, a host's kind made from
 *  it among `kinds` too. */
function backdropTargets(
  doc: DiagramDoc,
  ids: readonly Id[],
  kinds: readonly Kind[] | undefined
): Id[] {
  if (isSequenceCanvas(doc, kinds)) return [];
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
  const ids = backdropTargets(ctx.doc, targets(ctx, args.ids), ctx.kinds);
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
