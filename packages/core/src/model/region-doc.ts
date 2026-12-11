/* The document a region's rule is run on. Each rule (a mind map, a
   sequence diagram, a host's layout) is written for a whole document, so a
   region hands it one: its members, each region inside it as one node
   holding that region's place, the lines it owns, and the document's own
   fields taken from the region's rule. The canvas's is the document with
   every top-level region holding its place.

   The structure is read once per document object; the sizes of the
   placeholder nodes are known only once the regions inside are laid out,
   so they are added by `regionDoc` at layout. */

import type { Size, Sizes } from '../geometry/types';
import { type Region, regionsOf } from './region';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramKind,
  DiagramNode,
  GroupLayoutName,
  Id,
  KindName,
  LayoutName,
} from './types';

const INNER = new WeakMap<DiagramDoc, Map<Id | null, DiagramDoc>>();

/** The kind of diagram a rule draws: a mind map, a sequence diagram, or
 *  for any other rule a plain diagram. A rule naming a host's kind is
 *  asked as the built-in rule it draws as (`ruleDrawnAs` in
 *  `kinds/find.ts`, with the host's kinds), where the caller has them. */
export function kindOfRule(rule: GroupLayoutName): DiagramKind {
  return rule === 'radial'
    ? 'mindmap'
    : rule === 'sequence'
      ? 'sequence'
      : 'free';
}

/** The document `layout` a rule is run as: none for a sequence diagram,
 *  which its kind names, and none for a stack, which is not a layout. */
function layoutOfRule(rule: GroupLayoutName): LayoutName | undefined {
  return rule === 'sequence' || rule === 'stack' ? undefined : rule;
}

/**
 * The kind of diagram an element whose `group` is `group` is drawn in: the
 * kind its region's rule draws, or the document's own `kind` when no
 * region holds it. It asks by the group, so it answers for an element not
 * in the document yet.
 * @internal
 */
export function kindWithin(
  doc: DiagramDoc,
  group: Id | undefined
): KindName | undefined {
  if (group === undefined) return doc.kind;
  const plan = regionsOf(doc);
  const region = plan.byId.get(group) ?? plan.at.get(group);
  return region?.rule ? kindOfRule(region.rule) : doc.kind;
}

/**
 * The document the rule of `region` (a region group's id, or null for the
 * canvas) is run on, or undefined when `region` names no region.
 *
 * - Its nodes are the region's members, then one node for each region
 *   directly inside it, carrying that region's id and no size (the
 *   placeholders). Its groups are the region's plain groups. A member held by
 *   the region's own group is held by no group here.
 * - Its edges are the lines the region owns, an end inside a region within
 *   it moved onto that region's placeholder.
 * - Its own fields come from the region's `layout`: the kind and layout
 *   its rule draws, `direction` (the document's when it names none) and
 *   `oneSided`, and the document's `icons`. The canvas keeps every field
 *   of the document.
 * - Message indices (`createAt`, `destroyAt`, `messageRange`, a branch's
 *   `at`) count the document's messages, so they are counted again among
 *   the messages this document holds; an index that names a message of
 *   another region counts as the next one here, and a range that ends on
 *   one ends on the last one here before it.
 *
 * Read once per document object and region. A document with no region is
 * its own canvas's document.
 * @internal
 */
export function innerDoc(
  doc: DiagramDoc,
  region: Id | null
): DiagramDoc | undefined {
  const plan = regionsOf(doc);
  if (region === null && plan.regions.length === 0) return doc;
  const r = region === null ? plan.root : plan.byId.get(region);
  if (!r) return undefined;
  let known = INNER.get(doc);
  if (!known) {
    known = new Map();
    INNER.set(doc, known);
  }
  const had = known.get(region);
  if (had) return had;
  const made = readInner(doc, r);
  known.set(region, made);
  return made;
}

/** Where a region's placeholder is drawn: the size its region was laid out
 *  at, and, when known, where its box's corner stands in the parent's
 *  frame. */
export interface PlaceholderBox extends Size {
  x?: number;
  y?: number;
}

/**
 * The document the rule of `region` is run on, as `innerDoc` gives it,
 * with each placeholder given the box `boxes` holds for it, and `sizes` cut
 * to what that document holds: its members' entries, then an entry for
 * each placeholder. A collapsed region that `boxes` does not name is held
 * at its collapsed box (its `groupTitles` entry). Its `kind` is the one
 * `drawn` draws, the built-in rule the region's rule draws as with the
 * host's kinds (`ruleDrawnAs`), where given. Undefined when `region`
 * names no region.
 * @internal
 */
export function regionDoc(
  doc: DiagramDoc,
  region: Id | null,
  sizes: Sizes,
  boxes: ReadonlyMap<Id, PlaceholderBox>,
  drawn?: GroupLayoutName
): { doc: DiagramDoc; sizes: Sizes } | undefined {
  const inner = innerDoc(doc, region);
  if (!inner) return undefined;
  const plan = regionsOf(doc);
  if (inner === doc) return { doc, sizes };
  const r = region === null ? plan.root : (plan.byId.get(region) as Region);
  const holders = new Set(r.children.map(c => (c.group as DiagramGroup).id));
  const titles = new Map(sizes.groupTitles.map(t => [t.id, t]));
  const nodeSizes = new Map(sizes.nodes.map(s => [s.id, s]));
  const nodes: DiagramNode[] = [];
  const entries: Sizes['nodes'] = [];
  for (const n of inner.nodes) {
    if (!holders.has(n.id)) {
      nodes.push(n);
      const s = nodeSizes.get(n.id);
      if (s) entries.push(s);
      continue;
    }
    const box = boxes.get(n.id) ?? titles.get(n.id) ?? { w: 0, h: 0 };
    const placed: DiagramNode = { ...n };
    if (box.w > 0 && box.h > 0) {
      placed.w = box.w;
      placed.h = box.h;
    }
    if ('x' in box && box.x !== undefined && box.y !== undefined) {
      placed.x = box.x;
      placed.y = box.y;
    }
    nodes.push(placed);
    entries.push({ id: n.id, w: box.w, h: box.h });
  }
  const groupIds = new Set((inner.groups ?? []).map(g => g.id));
  const edgeIds = new Set(inner.edges.map(e => e.id));
  // The kind the rule draws with the host's kinds: the inner document is
  // read once for every caller, with none.
  const kind = drawn ? kindOfRule(drawn) : inner.kind;
  return {
    doc: kind === inner.kind ? { ...inner, nodes } : { ...inner, kind, nodes },
    sizes: {
      nodes: entries,
      groupTitles: sizes.groupTitles.filter(t => groupIds.has(t.id)),
      edgeLabels: sizes.edgeLabels.filter(l => edgeIds.has(l.id)),
      ...(sizes.framePadding === undefined
        ? {}
        : { framePadding: sizes.framePadding }),
    },
  };
}

function readInner(doc: DiagramDoc, r: Region): DiagramDoc {
  const plan = regionsOf(doc);
  const own = r.group?.id;
  /* The element directly in `r` that `id` is, or lies in. */
  const direct = (id: Id): Id => {
    let at = plan.at.get(id) ?? plan.root;
    if (at === r) return id;
    while (at.parent && at.parent !== r) at = at.parent;
    return at.parent === r && at.group ? at.group.id : id;
  };
  const loose = <T extends { group?: Id }>(el: T): T => {
    if (el.group === undefined || el.group !== own) return el;
    const { group: _g, ...rest } = el;
    return rest as T;
  };
  const nodes: DiagramNode[] = r.nodes.map(loose);
  for (const c of r.children) {
    const g = c.group as DiagramGroup;
    nodes.push(
      g.group !== undefined && g.group !== own
        ? { id: g.id, group: g.group }
        : { id: g.id }
    );
  }
  const groups = r.groups.map(loose);
  const edges = r.lines.map(e => {
    const from = direct(e.from);
    const to = direct(e.to);
    return from === e.from && to === e.to ? e : { ...e, from, to };
  });
  const base: DiagramDoc = r.group
    ? fieldsOf(doc, r.group, r.rule as GroupLayoutName)
    : { ...doc };
  base.nodes = renumber(doc, nodes, edges);
  base.edges = edges;
  if (groups.length > 0) base.groups = groups;
  else delete base.groups;
  return base;
}

/** The document fields a region's rule is run with. */
function fieldsOf(
  doc: DiagramDoc,
  group: DiagramGroup,
  rule: GroupLayoutName
): DiagramDoc {
  const out: DiagramDoc = {
    version: 1,
    kind: kindOfRule(rule),
    nodes: [],
    edges: [],
  };
  const layout = layoutOfRule(rule);
  if (layout) out.layout = layout;
  const direction = group.layout?.direction ?? doc.direction;
  if (direction) out.direction = direction;
  if (group.layout?.oneSided !== undefined)
    out.oneSided = group.layout.oneSided;
  if (doc.icons) out.icons = doc.icons;
  return out;
}

/** `nodes` with every message index counted among the messages of
 *  `edges` instead of every message of `doc`; the same list when the two
 *  counts agree. */
function renumber(
  doc: DiagramDoc,
  nodes: DiagramNode[],
  edges: readonly DiagramEdge[]
): DiagramNode[] {
  const index = new Map<Id, number>();
  let total = 0;
  for (const e of doc.edges)
    if (e.variant === 'message') {
      if (!index.has(e.id)) index.set(e.id, total);
      total++;
    }
  const mine: number[] = [];
  for (const e of edges)
    if (e.variant === 'message') {
      const i = index.get(e.id);
      if (i !== undefined) mine.push(i);
    }
  if (mine.length === total) return nodes;
  /* How many of this document's messages come before message `p` of the
     whole; an index past the last message stays as far past. */
  const point = (p: number): number => {
    let n = 0;
    while (n < mine.length && (mine[n] as number) < p) n++;
    return n + Math.max(0, p - total);
  };
  /* The last of this document's messages at or before message `t`. */
  const end = (t: number, from: number): number => {
    const k = point(t);
    return Math.max(from, mine[k] === t || t >= total ? k : k - 1);
  };
  return nodes.map(n => {
    if (
      n.createAt === undefined &&
      n.destroyAt === undefined &&
      n.messageRange === undefined &&
      n.branches === undefined
    )
      return n;
    const out: DiagramNode = { ...n };
    if (n.createAt !== undefined) out.createAt = point(n.createAt);
    if (n.destroyAt !== undefined) out.destroyAt = point(n.destroyAt);
    if (n.messageRange) {
      // A note pinned to a lifeline takes the row before message `to`, so
      // its `to` is a place between messages, as `createAt` is.
      const from = point(n.messageRange.from);
      const to =
        n.shape === 'note' && n.lifeline !== undefined
          ? Math.max(from, point(n.messageRange.to))
          : end(n.messageRange.to, from);
      out.messageRange = { from, to };
    }
    if (n.branches)
      out.branches = n.branches.map(b => ({ ...b, at: point(b.at) }));
    return out;
  });
}
