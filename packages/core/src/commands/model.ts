/* Reading a document the way commands and the selection need it: by id,
   by kind, and through group nesting. Indexes are built once per document
   object and cached, since documents are never changed in place. */

import { editingOf } from '../model/editing';
import { lockedBy } from '../model/locked';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Id,
} from '../model/types';
import type { HostLayouts } from '../parts/layouts';
import { OPEN_POLICY } from './policy';
import type { CommandContext, ElementKind, IdFactory, NewId } from './types';

/** An element of a document with its kind. */
export type Indexed =
  | { readonly kind: 'node'; readonly el: DiagramNode }
  | { readonly kind: 'edge'; readonly el: DiagramEdge }
  | { readonly kind: 'group'; readonly el: DiagramGroup };

interface DocIndex {
  byId: Map<Id, Indexed>;
  /** Node and group ids by the group they sit in directly. */
  children?: Map<Id, Id[]>;
}

const INDEXES = new WeakMap<DiagramDoc, DocIndex>();

function indexOf(doc: DiagramDoc): DocIndex {
  let index = INDEXES.get(doc);
  if (!index) {
    const byId = new Map<Id, Indexed>();
    for (const el of doc.nodes) byId.set(el.id, { kind: 'node', el });
    for (const el of doc.groups ?? []) byId.set(el.id, { kind: 'group', el });
    for (const el of doc.edges) byId.set(el.id, { kind: 'edge', el });
    index = { byId };
    INDEXES.set(doc, index);
  }
  return index;
}

/** The element with id `id`, with its kind, or undefined. */
export function lookup(doc: DiagramDoc, id: Id): Indexed | undefined {
  return indexOf(doc).byId.get(id);
}

/** The group a node or group sits in directly. */
export function parentOf(doc: DiagramDoc, id: Id): Id | undefined {
  const found = lookup(doc, id);
  if (!found) return undefined;
  return found.kind === 'edge' ? undefined : found.el.group;
}

/** The groups around `id`, innermost first. */
export function ancestors(doc: DiagramDoc, id: Id): Id[] {
  const out: Id[] = [];
  // Bounded, although valid documents have no nesting loops.
  for (let p = parentOf(doc, id); p !== undefined; p = parentOf(doc, p)) {
    if (out.includes(p)) break;
    out.push(p);
  }
  return out;
}

/** The node and group ids sitting directly in group `id`. */
export function childrenOf(doc: DiagramDoc, id: Id): readonly Id[] {
  const index = indexOf(doc);
  if (!index.children) {
    const children = new Map<Id, Id[]>();
    const add = (parent: Id | undefined, child: Id) => {
      if (parent === undefined) return;
      const list = children.get(parent);
      if (list) list.push(child);
      else children.set(parent, [child]);
    };
    for (const g of doc.groups ?? []) add(g.group, g.id);
    for (const n of doc.nodes) add(n.group, n.id);
    index.children = children;
  }
  return index.children.get(id) ?? [];
}

/** `ids` and, for every group among them, everything nested in it, each
 *  once, parents before what they hold. */
export function withDescendants(doc: DiagramDoc, ids: readonly Id[]): Id[] {
  const out: Id[] = [];
  const seen = new Set<Id>();
  const visit = (id: Id) => {
    if (seen.has(id) || !lookup(doc, id)) return;
    seen.add(id);
    out.push(id);
    for (const c of childrenOf(doc, id)) visit(c);
  };
  for (const id of ids) visit(id);
  return out;
}

/**
 * What selecting `id` selects: the outermost group around it that can be
 * reached without passing through a group drawn as a frame (a frame is a
 * container whose members are picked one by one), a group with `stack`
 * or with a `layout` of its own, a region (whose members are picked one by
 * one too), or the element itself when
 * there is none. When the user has entered a group around it, the search
 * stops at that group. Edges select themselves.
 * @internal
 */
export function unitOf(doc: DiagramDoc, id: Id, entered: Id | null): Id {
  let unit = id;
  for (const g of ancestors(doc, id)) {
    if (g === entered) break;
    const found = lookup(doc, g);
    if (
      found?.kind === 'group' &&
      (found.el.frame !== false || found.el.layout !== undefined)
    )
      break;
    unit = g;
  }
  return unit;
}

/** True when the element is locked for a person (`lockedBy`: by its own
 *  lock or by a group round it) and the context obeys the policy. Asked
 *  of a group, it also says whether what the group holds may change. */
export function isLocked(ctx: CommandContext, id: Id): boolean {
  if (ctx.ignorePolicy) return false;
  return lockedBy(ctx.doc, id) !== undefined;
}

/** True when `id` sits in a group that is locked for a person, so it may
 *  not leave it or change its turn there, and the context obeys the
 *  policy. */
export function inLockedGroup(ctx: CommandContext, id: Id): boolean {
  const p = parentOf(ctx.doc, id);
  return p !== undefined && isLocked(ctx, p);
}

/** `ids`, or the selection when absent, without ids that name nothing. */
export function targets(ctx: CommandContext, ids?: readonly Id[]): Id[] {
  const out: Id[] = [];
  // A set, so a selection of thousands is read in linear time.
  const seen = new Set<Id>();
  for (const id of ids ?? ctx.selection)
    if (!seen.has(id) && lookup(ctx.doc, id)) {
      seen.add(id);
      out.push(id);
    }
  return out;
}

/** The kind of element `id` names, if any. */
export function kindOf(doc: DiagramDoc, id: Id): ElementKind | undefined {
  return lookup(doc, id)?.kind;
}

const PREFIX: Record<ElementKind, string> = {
  node: 'n',
  edge: 'e',
  group: 'g',
};

/**
 * The default id source: `n1`, `e1`, `g1` and on, the first that no element
 * of the document uses, as ops mint them. Predictable and short, which suits
 * a single editor; a host that merges edits from several places supplies its
 * own (random or server-issued) through the store's `ids` option.
 * @internal
 */
export const SEQUENTIAL_IDS: IdFactory = (doc: DiagramDoc): NewId => {
  const counters: Record<ElementKind, number> = { node: 0, edge: 0, group: 0 };
  const given = new Set<Id>();
  return kind => {
    let id: Id;
    do id = PREFIX[kind] + ++counters[kind];
    while (lookup(doc, id) || given.has(id));
    given.add(id);
    return id;
  };
};

/** A command context for `doc`, with the defaults a store would use.
 *  @internal */
export function contextFor(
  doc: DiagramDoc,
  options: Partial<Omit<CommandContext, 'doc'>> = {}
): CommandContext {
  return {
    doc,
    selection: options.selection ?? [],
    entered: options.entered ?? null,
    row: options.row ?? null,
    newId: options.newId ?? SEQUENTIAL_IDS(doc),
    policy: options.policy ?? OPEN_POLICY,
    ignorePolicy: options.ignorePolicy ?? false,
    ...(options.layouts ? { layouts: options.layouts } : {}),
    ...(options.kinds ? { kinds: options.kinds } : {}),
    ...(options.shapes ? { shapes: options.shapes } : {}),
    ...(options.defaultLayout ? { defaultLayout: options.defaultLayout } : {}),
  };
}

/**
 * Whether a person places the element `id` of `doc` where it is drawn, or
 * what the canvas holds where `id` is null: false in a sequence diagram
 * and a mind map, as a document or as a region, whose layouts set every
 * place themselves, and so is a host's layout that says it does
 * (`editingOf(doc, id, host).byPosition`). Adding a node by a point (a
 * connected node, a text element, a double click on the canvas) does
 * nothing in those. `host` is what the host says about layout: a command
 * context or a store's state.
 */
export function placesByPosition(
  doc: DiagramDoc,
  id: Id | null,
  host?: HostLayouts
): boolean {
  return editingOf(doc, id, host).byPosition;
}
