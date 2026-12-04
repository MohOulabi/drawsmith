/* Inserting copies of elements: paste, duplicate and templates. Where the
   elements come from (the system clipboard, a template file) is the
   editor's business; these commands only turn them into ops. */

import { nextRegionId } from '../model/as-region';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  DocIcon,
  Id,
  Point,
} from '../model/types';
import type { Op } from '../ops/types';
import type { DrawnBoxesArgs } from './boxes';
import type { TargetArgs } from './elements';
import { copiedIcons, pastedIcons } from './icons';
import { lanesOf, roomForLane } from './lanes';
import { isLocked, lookup, parentOf, targets, withDescendants } from './model';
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
 * all those, with any listed edges. In document order.
 */
export function collectElements(doc: DiagramDoc, ids: readonly Id[]): Elements {
  const chosen = new Set(withDescendants(doc, ids));
  for (let grew = true; grew; ) {
    grew = false;
    for (const n of doc.nodes)
      if (!chosen.has(n.id) && n.lifeline && chosen.has(n.lifeline)) {
        chosen.add(n.id);
        grew = true;
      }
  }
  const nodes = doc.nodes.filter(n => chosen.has(n.id));
  const icons = copiedIcons(doc, nodes);
  return {
    nodes,
    groups: (doc.groups ?? []).filter(g => chosen.has(g.id)),
    edges: doc.edges.filter(
      e => chosen.has(e.id) || (chosen.has(e.from) && chosen.has(e.to))
    ),
    ...(icons.length > 0 ? { icons } : {}),
  };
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
 * A region that needs a new id gets the next `region:<n>`, as `asRegion`
 * names one. Message indices (`createAt`, `destroyAt`, `messageRange`, a branch's
 * `at`) count the pasted messages, which go after the document's own, so
 * two sequence diagrams pasted into one never point at each other's; when
 * no message is pasted they are kept as they are, so a bar, a fragment or
 * a note copied alone covers the messages it covered.
 */
export const paste: Command<PasteArgs> = (ctx, args) => {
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
  // Parents before the groups nested in them.
  const pending = [...groups];
  while (pending.length > 0) {
    let k = pending.findIndex(
      g => !g.group || !ids.has(g.group) || added.has(g.group)
    );
    if (k < 0) k = 0;
    const g = pending.splice(k, 1)[0] as DiagramGroup;
    const group = shift({ ...g, id: ids.get(g.id) as Id }, by);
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
    const node = shift({ ...n, id: ids.get(n.id) as Id }, by);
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
    ops.push({ op: 'add', node });
  }
  for (const e of edges) {
    const from = ref(e.from, ['node', 'group']);
    const to = ref(e.to, ['node', 'group']);
    if (from === undefined || to === undefined) continue;
    const edge: DiagramEdge = { ...e, id: ids.get(e.id) as Id, from, to };
    if (edge.y !== undefined) edge.y += by.y;
    if (edge.waypoints) edge.waypoints = edge.waypoints.map(p => shift(p, by));
    ops.push({ op: 'add', edge });
  }
  ops.push(...later);
  const top = [
    ...groups.filter(g => !g.group || !ids.has(g.group)),
    ...nodes.filter(n => !n.group || !ids.has(n.group)),
  ].map(el => ids.get(el.id) as Id);
  const select =
    top.length > 0
      ? top
      : ops.flatMap(op => (op.op === 'add' && op.edge?.id ? [op.edge.id] : []));
  return { ops, select };
};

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
  const elements = collectElements(ctx.doc, ids);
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
