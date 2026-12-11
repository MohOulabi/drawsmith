/* Inserting copies of elements: paste, duplicate and templates. Where the
   elements come from (the system clipboard, a template file) is the
   editor's business; these commands only turn them into ops. */

import { groupedOf, isSequenceCanvas, kindIdFields } from '../kinds/find';
import type { Kind } from '../kinds/kind';
import { unmetNeeds } from '../kinds/unit';
import { nextRegionId } from '../model/as-region';
import { idsInFields, renameInFields } from '../model/id-fields';
import { isSeated } from '../model/stack';
import {
  descendantsOf,
  isRadialDoc,
  isTreeDoc,
  treeOf,
} from '../model/tree-doc';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  DocIcon,
  Id,
  Point,
} from '../model/types';
import { applyOps } from '../ops/apply';
import type { EdgeContent, Op } from '../ops/types';
import type { DrawnBoxesArgs } from './boxes';
import { deleteElements, type TargetArgs } from './elements';
import { copiedIcons, pastedIcons } from './icons';
import { lanesOf, roomForLane } from './lanes';
import { isLocked, lookup, parentOf, targets, withDescendants } from './model';
import { lineLike } from './tree';
import type {
  Command,
  CommandContext,
  CommandResult,
  ElementKind,
} from './types';

/** A set of elements to insert, as copied from a document. */
export interface Elements {
  /** Nodes, in paint order. */
  nodes: readonly DiagramNode[];
  /** Edges, in paint order. */
  edges: readonly DiagramEdge[];
  /** Groups, in their order. */
  groups: readonly DiagramGroup[];
  /** The icons of the document they were copied from that the nodes draw
   *  (`DiagramDoc.icons`), so the copies draw them in another document.
   *  Absent: none. */
  icons?: readonly DocIcon[];
}

/**
 * The elements a copy of `ids` takes: the elements, everything in the
 * groups among them, the nodes pinned to a copied node, and the edges among
 * all those, with any listed edges. In a tree (a mind map, an org chart, a
 * document laid out as a tree) a node below a root also takes the nodes
 * under it, and the line from its parent when the parent is not copied, so
 * a pasted branch hangs where it was copied from when its parent is there.
 * A root is copied alone. With `kinds`, an element whose field a kind
 * names as holding ids (`Kind.editing.idFields`) names a copied element
 * comes too, as a lifeline's bars do. In document order.
 */
export function collectElements(
  doc: DiagramDoc,
  ids: readonly Id[],
  kinds?: readonly Kind[]
): Elements {
  const { take, joins } = treeCopies(doc, ids);
  const chosen = new Set(withDescendants(doc, take));
  const fields = kindIdFields(kinds);
  const pinned = (el: DiagramNode | DiagramEdge | DiagramGroup) =>
    fields.length > 0 && idsInFields(el, fields).some(id => chosen.has(id));
  for (let grew = true; grew; ) {
    grew = false;
    for (const n of doc.nodes)
      if (
        !chosen.has(n.id) &&
        ((n.lifeline && chosen.has(n.lifeline)) || pinned(n))
      ) {
        chosen.add(n.id);
        grew = true;
      }
    for (const el of [...doc.edges, ...(doc.groups ?? [])])
      if (!chosen.has(el.id) && pinned(el)) {
        for (const id of withDescendants(doc, [el.id])) chosen.add(id);
        grew = true;
      }
  }
  const nodes = doc.nodes.filter(n => chosen.has(n.id));
  const icons = copiedIcons(doc, nodes);
  return {
    nodes,
    groups: (doc.groups ?? []).filter(g => chosen.has(g.id)),
    edges: doc.edges.filter(
      e =>
        chosen.has(e.id) ||
        (chosen.has(e.from) && chosen.has(e.to)) ||
        (joins.has(e.id) && !chosen.has(e.from))
    ),
    ...(icons.length > 0 ? { icons } : {}),
  };
}

/** `ids` with the nodes under each tree node below a root, and the lines
 *  into those nodes from their parents. */
function treeCopies(
  doc: DiagramDoc,
  ids: readonly Id[]
): { take: Id[]; joins: Set<Id> } {
  const take = [...ids];
  const joins = new Set<Id>();
  for (const id of ids) {
    if (lookup(doc, id)?.kind !== 'node' || !isTreeDoc(doc, id)) continue;
    const tree = treeOf(doc, id);
    const line = tree.line.get(id);
    if (!line) continue;
    joins.add(line.id);
    take.push(...descendantsOf(tree, id));
  }
  return { take, joins };
}

/** The ids of `list` with `id` put in at `at`, for working out where the
 *  next element added after it goes. */
function inserted(list: Id[], id: Id, at: number | undefined): void {
  if (at === undefined) list.push(id);
  else list.splice(at, 0, id);
}

/** Arguments of `paste`. */
export interface PasteArgs {
  /** What to insert. */
  elements: Elements;
  /** Added to every position. Absent: 28 units right and down, so a paste
   *  over its source shows. */
  offset?: Point;
  /** Keep each element's id when no element of the document has it, so a
   *  copy pasted into another document, or Mermaid pasted into one, keeps
   *  the names it had. Ids that are taken are renamed as usual. Absent:
   *  every copy gets a new id. */
  keepIds?: boolean;
}

type Shifted = { x?: number; y?: number };

/** Whether a group is a region whose rule places its members (a mind map,
 *  a sequence diagram, a host's layout), which is named `region:<n>`. */
function isRegion(g: DiagramGroup): boolean {
  return g.layout !== undefined && g.layout.name !== 'stack';
}

/** `args` without the regions whose rule names a kind of the host's that
 *  is never one unit (`Kind.grouped`), what each held moved up to the
 *  group round it, or to the canvas. */
function withoutLooseRegions(ctx: CommandContext, args: PasteArgs): PasteArgs {
  const { groups } = args.elements;
  const loose = new Map<Id, Id | undefined>();
  for (const g of groups)
    if (isRegion(g) && groupedOf(ctx.kinds, g.layout?.name) === 'never')
      loose.set(g.id, g.group);
  if (loose.size === 0) return args;
  const lift = <T extends { group?: Id }>(el: T): T => {
    let to = el.group;
    while (to !== undefined && loose.has(to)) to = loose.get(to);
    if (to === el.group) return el;
    const { group: _g, ...rest } = el;
    return (to === undefined ? rest : { ...rest, group: to }) as T;
  };
  return {
    ...args,
    elements: {
      ...args.elements,
      nodes: args.elements.nodes.map(lift),
      groups: groups.filter(g => !loose.has(g.id)).map(lift),
    },
  };
}

function shift<T extends Shifted>(el: T, by: Point): T {
  const out = { ...el };
  if (out.x !== undefined) out.x += by.x;
  if (out.y !== undefined) out.y += by.y;
  return out;
}

/** The message indices of `node`, taken off it and counted past the
 *  `before` messages the document already has; undefined when it holds
 *  none. */
function pastedIndices(
  node: DiagramNode,
  before: number
): Record<string, unknown> | undefined {
  const { createAt, destroyAt, messageRange, branches } = node;
  if (
    createAt === undefined &&
    destroyAt === undefined &&
    messageRange === undefined &&
    branches === undefined
  )
    return undefined;
  const set: Record<string, unknown> = {};
  if (createAt !== undefined) set.createAt = createAt + before;
  if (destroyAt !== undefined) set.destroyAt = destroyAt + before;
  if (messageRange)
    set.messageRange = {
      from: messageRange.from + before,
      to: messageRange.to + before,
    };
  if (branches) set.branches = branches.map(b => ({ ...b, at: b.at + before }));
  delete node.createAt;
  delete node.destroyAt;
  delete node.messageRange;
  delete node.branches;
  return set;
}

/**
 * Inserts copies of elements with new ids, and selects what was inserted
 * (its outermost groups and loose nodes; edges only when nothing else).
 * References among the copies follow them. A reference to something not
 * copied is kept when the document has it, so a member pasted alone lands in
 * its group and an edge copied alone runs between the same nodes again;
 * otherwise it is dropped, and so is an edge that loses an end. A locked
 * group (`lockedBy`) takes nothing in: what would land in one lands in the
 * nearest group round it that is not locked, or on the canvas. The
 * document icons the copies draw are added where the document lacks them.
 * A field a kind given says holds ids (`Kind.editing.idFields`) names
 * the copy of what it named, and keeps any other id as written.
 * A region that needs a new id gets the next `region:<n>`, as `asRegion`
 * names one. Message indices (`createAt`, `destroyAt`, `messageRange`, a branch's
 * `at`) count the pasted messages, which go after the document's own, so
 * two sequence diagrams pasted into one never point at each other's; when
 * no message is pasted they are kept as they are, so a bar, a fragment or
 * a note copied alone covers the messages it covered.
 *
 * A copy whose place a rule reads from an order follows what it was copied
 * from, when that is in the document: a stack member, a lifeline or a
 * topic of a region lands right after its source in `nodes`, in the same
 * group; a line into a copied branch from a parent the document has goes
 * right after the line it was copied from, so the copy is the next
 * sibling; and a message copied alone goes right after its source in
 * time. In a mind map a copy of a root, which has no parent to hang from,
 * is added as the root's last child, as `addSibling` adds one. In a unit
 * of a host's kind that says what its things need (`Kind.editing.needs`),
 * a copy that would land needing something its unit does not hold is
 * left out. A region of a host's kind whose things are never one unit
 * (`Kind.grouped`) is not pasted: what it held lands where the region
 * would have stood.
 */
export const paste: Command<PasteArgs> = (ctx, given) => {
  const args = withoutLooseRegions(ctx, given);
  const out = pasteAll(ctx, args);
  if (!ctx.kinds?.some(k => k?.editing?.needs)) return out;
  // What a kind says its things need: a copy that lands needing
  // something its unit does not hold is taken out again in the same
  // batch, with whatever needs it in turn.
  const after = applyOps(ctx.doc, out.ops);
  if (!after.ok) return out;
  const added = new Set<Id>();
  for (const op of out.ops)
    if (op.op === 'add') {
      const id = (op.node ?? op.edge ?? op.group)?.id;
      if (id !== undefined) added.add(id);
    }
  const unmet = unmetNeeds(after.doc, ctx.kinds).filter(id => added.has(id));
  if (unmet.length === 0) return out;
  const drop = deleteElements(
    { ...ctx, doc: after.doc, selection: [], ignorePolicy: true },
    { ids: unmet, children: 'roots' }
  );
  const gone = applyOps(after.doc, drop.ops);
  const stays = (id: Id) => !gone.ok || lookup(gone.doc, id) !== undefined;
  return {
    ops: [...out.ops, ...drop.ops],
    ...(out.select ? { select: out.select.filter(stays) } : {}),
  };
};

/* The paste as `paste` describes it, before what a kind's things need is
   asked. */
function pasteAll(ctx: CommandContext, args: PasteArgs): CommandResult {
  const { nodes, edges, groups } = args.elements;
  const by = args.offset ?? { x: 28, y: 28 };
  const ids = new Map<Id, Id>();
  const kept = new Set<Id>();
  const lists = [
    ['group', groups],
    ['node', nodes],
    ['edge', edges],
  ] as const;
  if (args.keepIds)
    for (const [, list] of lists)
      for (const el of list)
        if (!kept.has(el.id) && !lookup(ctx.doc, el.id)) {
          ids.set(el.id, el.id);
          kept.add(el.id);
        }
  for (const [kind, list] of lists)
    for (const el of list) {
      if (ids.has(el.id)) continue;
      // A region is named as every region is, past those in use.
      if (kind === 'group' && isRegion(el as DiagramGroup)) {
        const id = nextRegionId(ctx.doc, [...ids.values()]);
        ids.set(el.id, id);
        kept.add(id);
        continue;
      }
      // The id source knows the document, not the ids kept above.
      let id: Id;
      do id = ctx.newId(kind);
      while (kept.has(id));
      ids.set(el.id, id);
    }
  // Fields a kind says hold ids name the copies of what they named, and
  // anything else as written.
  const fields = kindIdFields(ctx.kinds);
  const renamed = <T extends object>(el: T): T =>
    fields.length > 0 ? renameInFields(el, fields, id => ids.get(id)) : el;
  const ref = (id: Id | undefined, kinds: ElementKind[]): Id | undefined => {
    if (id === undefined) return undefined;
    const copied = ids.get(id);
    if (copied !== undefined) return copied;
    const found = lookup(ctx.doc, id);
    return found && kinds.includes(found.kind) ? id : undefined;
  };
  // The group a copy lands in: its copied group, or one of the document's
  // that is not locked.
  const home = (id: Id | undefined): Id | undefined => {
    if (id === undefined || ids.has(id)) return ref(id, ['group']);
    let at = ref(id, ['group']);
    while (at !== undefined && isLocked(ctx, at)) at = parentOf(ctx.doc, at);
    return at;
  };
  // The glyphs the pasted nodes draw come with them.
  const icons = pastedIcons(ctx.doc, args.elements.icons ?? []);
  // Indices count the pasted messages, which go after the document's
  // own. Parts copied with no message (a bar, a fragment, a note or a
  // lifeline alone) keep naming the messages they named.
  const withMessages = edges.some(e => e.variant === 'message');
  let messages = 0;
  if (withMessages)
    for (const e of ctx.doc.edges) if (e.variant === 'message') messages++;
  const ops: Op[] = [...icons.ops];
  const later: Op[] = [];
  const added = new Set<Id>();
  // The lists as they will stand, for placing a copy after its source.
  const nodeList = ctx.doc.nodes.map(n => n.id);
  const edgeList = ctx.doc.edges.map(e => e.id);
  // Copies of roots of a mind map, by the root they were copied from.
  const rootCopies: [Id, Id][] = [];
  // Parents before the groups nested in them.
  const pending = [...groups];
  while (pending.length > 0) {
    let k = pending.findIndex(
      g => !g.group || !ids.has(g.group) || added.has(g.group)
    );
    if (k < 0) k = 0;
    const g = pending.splice(k, 1)[0] as DiagramGroup;
    const group = shift({ ...renamed(g), id: ids.get(g.id) as Id }, by);
    const parent = home(g.group);
    if (
      parent === undefined ||
      (ids.has(g.group as Id) && !added.has(g.group as Id))
    )
      delete group.group;
    else group.group = parent;
    added.add(g.id);
    ops.push({ op: 'add', group });
  }
  for (const n of nodes) {
    const node = shift({ ...renamed(n), id: ids.get(n.id) as Id }, by);
    const inGroup = home(n.group);
    if (inGroup === undefined) delete node.group;
    else node.group = inGroup;
    const icon = icons.rename(n.icon);
    if (icon !== undefined) node.icon = icon;
    // `lifeline` pins activation bars, marks and notes; `lifelineTo` is a
    // note's second lifeline. Both follow the copy, or keep naming a
    // lifeline already in the document, or are left out.
    for (const key of ['lifeline', 'lifelineTo'] as const) {
      const pin = n[key];
      const host = ref(pin, ['node']);
      const hostEl =
        pin !== undefined && ids.has(pin)
          ? nodes.find(h => h.id === pin)
          : lookup(ctx.doc, pin ?? '')?.el;
      delete node[key];
      if (
        host === undefined ||
        (hostEl as DiagramNode | undefined)?.shape !== 'lifeline'
      )
        continue;
      // A host pasted later is not there yet; pin once everything is in.
      if (pin === n.id || !ids.has(pin as Id) || added.has(pin as Id))
        node[key] = host;
      else later.push({ op: 'update', id: node.id, set: { [key]: host } });
    }
    // Message indices count the pasted messages: they are set once those
    // are added after the document's own, which adding them would
    // otherwise shift.
    const indices = withMessages ? pastedIndices(node, messages) : undefined;
    if (indices) later.push({ op: 'update', id: node.id, set: indices });
    added.add(n.id);
    const source = lookup(ctx.doc, n.id);
    const follows =
      source?.kind === 'node' &&
      source.el.group === node.group &&
      (isSeated(ctx.doc, n.id) ||
        (source.el.shape === 'lifeline' &&
          isSequenceCanvas(ctx.doc, ctx.kinds)));
    const at = follows ? nodeList.indexOf(n.id) + 1 : undefined;
    inserted(nodeList, node.id, at);
    ops.push(at === undefined ? { op: 'add', node } : { op: 'add', node, at });
    if (
      source?.kind === 'node' &&
      source.el.group === node.group &&
      !n.lifeline &&
      isRadialDoc(ctx.doc, n.id, ctx) &&
      !edges.some(e => e.to === n.id && e.from !== n.id) &&
      !treeOf(ctx.doc, n.id).parent.has(n.id)
    )
      rootCopies.push([n.id, node.id]);
  }
  for (const e of edges) {
    const from = ref(e.from, ['node', 'group']);
    const to = ref(e.to, ['node', 'group']);
    if (from === undefined || to === undefined) continue;
    const edge: DiagramEdge = {
      ...renamed(e),
      id: ids.get(e.id) as Id,
      from,
      to,
    };
    if (edge.y !== undefined) edge.y += by.y;
    if (edge.waypoints) edge.waypoints = edge.waypoints.map(p => shift(p, by));
    const at = followsLine(ctx, e, from, ids, nodes.length > 0)
      ? edgeList.indexOf(e.id) + 1
      : undefined;
    inserted(edgeList, edge.id, at);
    ops.push(at === undefined ? { op: 'add', edge } : { op: 'add', edge, at });
  }
  // A mind map's root copied has no parent: it hangs from the root.
  for (const [root, copy] of rootCopies) {
    const kids = ctx.doc.edges.filter(
      e => e.from === root && treeOf(ctx.doc, root).line.get(e.to) === e
    );
    const model = kids.at(-1);
    const edge: EdgeContent = {
      ...lineLike(model, ctx, root),
      id: ctx.newId('edge'),
      from: root,
      to: copy,
    };
    const at = model ? edgeList.indexOf(model.id) + 1 : undefined;
    inserted(edgeList, edge.id as Id, at);
    ops.push(at === undefined ? { op: 'add', edge } : { op: 'add', edge, at });
  }
  ops.push(...later);
  // A copied branch is selected by its top, as its source would be.
  const hangs = new Set(
    edges.filter(e => ids.has(e.from) && isBranch(ctx, e)).map(e => e.to)
  );
  const top = [
    ...groups.filter(g => !g.group || !ids.has(g.group)),
    ...nodes.filter(n => (!n.group || !ids.has(n.group)) && !hangs.has(n.id)),
  ].map(el => ids.get(el.id) as Id);
  const select =
    top.length > 0
      ? top
      : ops.flatMap(op => (op.op === 'add' && op.edge?.id ? [op.edge.id] : []));
  return { ops, select };
}

/** Whether line `e` of the document is the branch its end hangs from in
 *  a tree. */
function isBranch(ctx: CommandContext, e: DiagramEdge): boolean {
  return (
    lookup(ctx.doc, e.to)?.kind === 'node' &&
    isTreeDoc(ctx.doc, e.to, ctx) &&
    treeOf(ctx.doc, e.to).line.get(e.to)?.id === e.id
  );
}

/** Whether the copy of line `e`, from `from`, follows its source in
 *  `edges`: a branch into a copied node from a parent the document has,
 *  or a message copied alone, whose source is still there between the
 *  same ends. A message pasted with nodes keeps to the end, since the
 *  nodes' message indices count it there. */
function followsLine(
  ctx: CommandContext,
  e: DiagramEdge,
  from: Id,
  ids: ReadonlyMap<Id, Id>,
  withNodes: boolean
): boolean {
  const source = lookup(ctx.doc, e.id);
  if (source?.kind !== 'edge' || source.el.from !== from) return false;
  if (e.variant === 'message')
    return !withNodes && !ids.has(e.from) && !ids.has(e.to);
  return !ids.has(e.from) && ids.has(e.to) && isTreeDoc(ctx.doc, from, ctx);
}

/** Arguments of `duplicate`. */
export interface DuplicateArgs extends TargetArgs, DrawnBoxesArgs {
  /** Added to every position. Absent: 28 units right and down, or for one
   *  swimlane, the place of the next lane. */
  offset?: Point;
}

/** Copies elements, or the selection, in place, offset, and selects the
 *  copies. One swimlane (`lanesOf`) with no offset given is copied with
 *  its steps as the next lane after it, the lanes after it moving along
 *  to make room. */
export const duplicate: Command<DuplicateArgs> = (ctx, args) => {
  const ids = targets(ctx, args.ids);
  if (ids.length === 0) return { ops: [] };
  const elements = collectElements(ctx.doc, ids, ctx.kinds);
  const lone = ids.length === 1 ? (ids[0] as Id) : undefined;
  const lanes =
    args.offset === undefined && lone !== undefined
      ? lanesOf(ctx.doc, lone)
      : undefined;
  if (lone !== undefined && lanes) {
    const room = roomForLane(ctx, lone, lanes, args.boxes);
    if (!room) return { ops: [] };
    const copy = paste(ctx, { elements, offset: room.offset });
    return { ...copy, ops: [...room.ops, ...copy.ops] };
  }
  return paste(
    ctx,
    args.offset ? { elements, offset: args.offset } : { elements }
  );
};

/** Arguments of `insertTemplate`. */
export interface InsertTemplateArgs {
  /** The template: a valid document, laid out if it should arrive placed.
   *  Its document fields (kind, layout, direction) are not taken over. */
  template: DiagramDoc;
  /** Where the top-left corner of the template's placed nodes goes.
   *  Absent: 90 units below the document's placed nodes, aligned with their
   *  left edge, or at 40,40 in an empty document. */
  at?: Point;
}

/** The top-left corner and bottom of the placed nodes. */
function extent(nodes: readonly DiagramNode[]): {
  x: number;
  y: number;
  bottom: number;
} | null {
  let out: { x: number; y: number; bottom: number } | null = null;
  for (const n of nodes) {
    if (n.x === undefined || n.y === undefined) continue;
    const bottom = n.y + (n.h ?? 0);
    if (!out) out = { x: n.x, y: n.y, bottom };
    else {
      out.x = Math.min(out.x, n.x);
      out.y = Math.min(out.y, n.y);
      out.bottom = Math.max(out.bottom, bottom);
    }
  }
  return out;
}

/** Inserts a template's elements with new ids and selects them. */
export const insertTemplate: Command<InsertTemplateArgs> = (
  ctx: CommandContext,
  args: InsertTemplateArgs
): CommandResult => {
  const t = args.template;
  const own = extent(t.nodes);
  let offset: Point = { x: 0, y: 0 };
  if (own) {
    const there = extent(ctx.doc.nodes);
    const to =
      args.at ??
      (there ? { x: there.x, y: there.bottom + 90 } : { x: 40, y: 40 });
    offset = { x: to.x - own.x, y: to.y - own.y };
  }
  return paste(ctx, {
    elements: {
      nodes: t.nodes,
      edges: t.edges,
      groups: t.groups ?? [],
      ...(t.icons ? { icons: t.icons } : {}),
    },
    offset,
  });
};
