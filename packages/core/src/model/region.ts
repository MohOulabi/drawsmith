/* Which region places each element. A group with a rule of its own (a
   `layout`, or a `stack`) is a region: its rule places its members, and
   the document's own rule places what no region holds. Layout, sizing and
   the editor read this one plan, so they agree on what each rule is given.

   A member is a node or a plain group whose nearest group with a rule is
   the region; a region inside it is a child, laid out first and then
   placed by the region's rule as one box. A line belongs to the innermost
   region that holds both its ends, or to the canvas. */

import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  GroupLayoutName,
  Id,
} from './types';

/** One region of a document, or the canvas itself. */
export interface Region {
  /** The group that is the region; undefined for the canvas, which the
   *  document's own rule lays out. */
  readonly group: DiagramGroup | undefined;
  /** The region's rule: its `layout`'s name, or `stack` for a group that
   *  stacks; undefined for the canvas. */
  readonly rule: GroupLayoutName | undefined;
  /** The region it is a child of; undefined for the canvas. */
  readonly parent: Region | undefined;
  /** How many regions it lies in: 0 for the canvas. */
  readonly depth: number;
  /** Its member nodes, in document order. */
  readonly nodes: readonly DiagramNode[];
  /** Its member groups, in `groups` order: plain groups only. */
  readonly groups: readonly DiagramGroup[];
  /** The regions directly inside it, in `groups` order. */
  readonly children: readonly Region[];
  /** The lines it owns, in document order. */
  readonly lines: readonly DiagramEdge[];
  /** Whether its rule is not run: the group is collapsed, or lies in a
   *  collapsed group, so the region is drawn as one box or not at all.
   *  Always false for the canvas. */
  readonly folded: boolean;
}

/** A document read as regions (`regionsOf`). */
export interface RegionPlan {
  /** The canvas: the document's own members, lines and top-level
   *  regions. */
  readonly root: Region;
  /** Every region but the canvas, in `groups` order. Empty for a document
   *  with no group that has a rule. */
  readonly regions: readonly Region[];
  /** Every region but the canvas, innermost first: each comes after every
   *  region inside it, and otherwise in `groups` order. */
  readonly inward: readonly Region[];
  /** Each region by its group's id. */
  readonly byId: ReadonlyMap<Id, Region>;
  /** The region each node, group and edge belongs to: a member's region,
   *  a region group's parent, a line's owner. An element absent here
   *  belongs to the canvas. */
  readonly at: ReadonlyMap<Id, Region>;
}

/** The rules that arrange their members, which keep the places they are
 *  given, rather than seat them. A backdrop belongs to the nearest region
 *  with one of these, or to the canvas. */
const ARRANGING: readonly (GroupLayoutName | undefined)[] = ['layered', 'tree'];

const KNOWN = new WeakMap<DiagramDoc, RegionPlan>();

/** Whether a region's rule seats its members, setting every place itself:
 *  a mind map (`radial`), a sequence diagram, or a host's layout or kind.
 *  Such a region is laid out on its own and placed as one box; a stack,
 *  and a rule that arranges, are not. A rule of a host's seats whatever
 *  its kind says of editing: the answer is the rule's alone, so every
 *  caller gets the same one with or without the host's lists.
 *  @internal */
export function seatsMembers(rule: GroupLayoutName | undefined): boolean {
  return (
    rule === 'radial' ||
    rule === 'sequence' ||
    rule?.startsWith('custom:') === true
  );
}

/** The rule of a group: its `layout`'s name, or undefined for a plain
 *  group. */
export function ruleOf(group: DiagramGroup): GroupLayoutName | undefined {
  return group.layout?.name;
}

/**
 * `doc` read as regions: for each region its members, its child regions
 * and the lines it owns, and the canvas likewise. Read once per document
 * object, which is never changed in place.
 *
 * - A member of a region is a node or a plain group whose nearest group
 *   with a rule (`layout`, or `stack`) is the region's group. A backdrop
 *   is never a member of a region that seats: it belongs to the nearest
 *   region round it whose rule arranges (`layered`, `tree`), or to the
 *   canvas. In a sequence region it is an ordinary member, as a sequence
 *   diagram ignores `backdrop`.
 * - A line belongs to the innermost region that holds both its ends, at
 *   any depth: a line between members of two child regions of one region
 *   is that region's, and a line from a member to its own region's group
 *   belongs to the region round that group. A line with an end that names
 *   nothing belongs to the region of its other end's chain, or the canvas.
 *
 * `stackOf` keeps its own answer, direct membership of a stacking group:
 * this plan is about which rule places an element, which for a node in a
 * plain group inside a stack is the stack's.
 */
export function regionsOf(doc: DiagramDoc): RegionPlan {
  const known = KNOWN.get(doc);
  if (known) return known;
  const plan = readPlan(doc);
  KNOWN.set(doc, plan);
  lastRead = { doc, plan };
  return plan;
}

/** The plan for each document answered by an earlier document's
 *  (`membersOf`). */
const MEMBERS = new WeakMap<DiagramDoc, RegionPlan>();
/** The document last read as regions, and its plan. */
let lastRead: { doc: DiagramDoc; plan: RegionPlan } | undefined;

/**
 * `regionsOf` for questions of membership alone: which region holds each
 * element, and each region's group, rule, parent, children and lines. A
 * document whose groups and lines are the same arrays as those of the
 * document last read, and whose nodes have the same ids, groups and
 * backdrops in the same order (as a move leaves them), is answered by that
 * document's plan, whose node lists may then hold earlier copies of its
 * nodes: so nothing that reads a node's own fields asks here. A free shape
 * moved beside many regions reads none of them again.
 * @internal
 */
export function membersOf(doc: DiagramDoc): RegionPlan {
  const known = KNOWN.get(doc) ?? MEMBERS.get(doc);
  if (known) return known;
  const last = lastRead;
  if (last && sameMembers(last.doc, doc)) {
    MEMBERS.set(doc, last.plan);
    return last.plan;
  }
  return regionsOf(doc);
}

/** Whether `b` holds the same regions with the same members and lines as
 *  `a`: the same groups and lines, and nodes with the same ids, groups and
 *  backdrops in the same order. */
function sameMembers(a: DiagramDoc, b: DiagramDoc): boolean {
  if (a.groups !== b.groups || a.edges !== b.edges) return false;
  if (a.nodes.length !== b.nodes.length) return false;
  return a.nodes.every((n, i) => {
    const m = b.nodes[i];
    return (
      n === m ||
      (m !== undefined &&
        m.id === n.id &&
        m.group === n.group &&
        m.backdrop === n.backdrop)
    );
  });
}

/**
 * The region that places the node, group or edge `id` in `doc`: the
 * nearest group round it that has a rule (`layout`, or `stack`), or for a
 * line the innermost one that holds both its ends. A region's own group
 * answers the region round it. Undefined when the document's own rule
 * places it, or when `id` names nothing.
 */
export function regionOf(doc: DiagramDoc, id: Id): DiagramGroup | undefined {
  return membersOf(doc).at.get(id)?.group;
}

/**
 * The region whose rule says how the element `id` of `doc` is placed and
 * edited: the one that holds a node or a group (a region's own group the
 * one round it), or owns a line, past any stack, which is placed as the
 * region round it is. Undefined for the canvas, and when `id` names
 * nothing.
 * @internal
 */
export function placingRegion(doc: DiagramDoc, id: Id): Region | undefined {
  let r = membersOf(doc).at.get(id);
  while (r?.rule === 'stack') r = r.parent;
  return r?.group ? r : undefined;
}

/**
 * The one region that is all `doc` draws: a region on the canvas whose
 * rule places its members (a mind map, a sequence diagram, a host's
 * layout), when the canvas holds no node, line or group of its own
 * besides it. Such a document is named and told as the diagram that
 * region is. Undefined otherwise. Read by membership (`membersOf`), so the
 * region's node list may hold earlier copies of its nodes.
 * @internal
 */
export function soleRegion(doc: DiagramDoc): Region | undefined {
  const { root } = membersOf(doc);
  const only = root.children.length === 1 ? root.children[0] : undefined;
  return only &&
    seatsMembers(only.rule) &&
    root.nodes.length === 0 &&
    root.groups.length === 0 &&
    root.lines.length === 0
    ? only
    : undefined;
}

const OWN = new WeakMap<DiagramDoc, ReadonlySet<Id>>();
const NO_LINES: ReadonlySet<Id> = new Set();

/**
 * Whether `doc` has a region whose rule places its members
 * (`seatsMembers`): a mind map, a sequence diagram or a host's layout on a
 * canvas of its own.
 * @internal
 */
export function hasSeatingRegions(doc: DiagramDoc): boolean {
  return membersOf(doc).regions.some(r => seatsMembers(r.rule));
}

/**
 * The ids of the lines of `doc` that a region whose rule places its
 * members draws itself: a mind map's branches, a sequence diagram's
 * messages, every line such a region owns. They move with their region
 * and are never routed again. Empty for a document with no such region.
 * Read once per document object.
 * @internal
 */
export function regionLines(doc: DiagramDoc): ReadonlySet<Id> {
  const known = OWN.get(doc);
  if (known) return known;
  const plan = membersOf(doc);
  const out = new Set<Id>();
  for (const r of plan.regions)
    if (seatsMembers(r.rule)) for (const e of r.lines) out.add(e.id);
  const ids = out.size > 0 ? out : NO_LINES;
  OWN.set(doc, ids);
  return ids;
}

interface Building {
  group: DiagramGroup | undefined;
  rule: GroupLayoutName | undefined;
  parent: Building | undefined;
  depth: number;
  nodes: DiagramNode[];
  groups: DiagramGroup[];
  children: Building[];
  lines: DiagramEdge[];
  folded: boolean;
}

function readPlan(doc: DiagramDoc): RegionPlan {
  const groups = new Map<Id, DiagramGroup>();
  for (const g of doc.groups ?? []) if (!groups.has(g.id)) groups.set(g.id, g);
  const root: Building = {
    group: undefined,
    rule: undefined,
    parent: undefined,
    depth: 0,
    nodes: [],
    groups: [],
    children: [],
    lines: [],
    folded: false,
  };
  const ruled = [...groups.values()].filter(g => ruleOf(g) !== undefined);
  if (ruled.length === 0) {
    const plain: RegionPlan = {
      root: {
        ...root,
        nodes: doc.nodes,
        groups: doc.groups ?? [],
        lines: doc.edges,
      },
      regions: [],
      inward: [],
      byId: new Map(),
      at: new Map(),
    };
    return plain;
  }

  /* The nearest group with a rule at or above the group `start`, and
     whether a collapsed group lies on the way, stopping at a cycle or a
     group that does not exist. */
  const above = (
    start: Id | undefined
  ): [DiagramGroup | undefined, boolean] => {
    const seen = new Set<Id>();
    let shut = false;
    for (let id = start; id !== undefined && !seen.has(id); ) {
      seen.add(id);
      const g = groups.get(id);
      if (!g) break;
      if (ruleOf(g) !== undefined) return [g, shut];
      shut ||= g.collapsed === true;
      id = g.group;
    }
    return [undefined, shut];
  };

  const byId = new Map<Id, Building>();
  const building = (g: DiagramGroup | undefined): Building => {
    if (!g) return root;
    const had = byId.get(g.id);
    if (had) return had;
    const made: Building = {
      group: g,
      rule: ruleOf(g),
      parent: undefined,
      depth: 0,
      nodes: [],
      groups: [],
      children: [],
      lines: [],
      folded: false,
    };
    byId.set(g.id, made);
    // A loop of regions is cut where it closes: the region whose parent
    // would be itself again belongs to the canvas.
    const [up, shut] = above(g.group);
    const parent = up && !closes(up, g.id) ? building(up) : root;
    made.parent = parent;
    made.depth = parent.depth + 1;
    made.folded = parent.folded || shut || g.collapsed === true;
    return made;
  };
  const closes = (from: DiagramGroup, id: Id): boolean => {
    const seen = new Set<Id>();
    for (let g: DiagramGroup | undefined = from; g && !seen.has(g.id); ) {
      if (g.id === id) return true;
      seen.add(g.id);
      g = above(g.group)[0];
    }
    return false;
  };
  for (const g of ruled) building(g);

  const at = new Map<Id, Building>();
  /* The region an element in the group `start` belongs to, read once per
     group. */
  const homes = new Map<Id | undefined, Building>();
  const home = (start: Id | undefined): Building => {
    let r = homes.get(start);
    if (!r) {
      r = building(above(start)[0]);
      homes.set(start, r);
    }
    return r;
  };

  for (const g of doc.groups ?? []) {
    if (at.has(g.id)) continue;
    const own = byId.get(g.id);
    if (own) {
      at.set(g.id, own.parent as Building);
      continue;
    }
    const r = home(g.group);
    at.set(g.id, r);
    r.groups.push(g);
  }
  // Children in `groups` order, whatever order the regions were met in.
  for (const g of ruled) {
    const r = byId.get(g.id) as Building;
    (r.parent as Building).children.push(r);
  }

  for (const n of doc.nodes) {
    if (at.has(n.id)) continue;
    let r = home(n.group);
    if (n.backdrop === true && r.rule !== 'sequence')
      while (r.parent && !ARRANGING.includes(r.rule)) r = r.parent;
    at.set(n.id, r);
    r.nodes.push(n);
  }

  /* The region an end lies in, or undefined for an end that names
     nothing. */
  const endAt = (id: Id): Building | undefined =>
    groups.has(id) || at.has(id) ? (at.get(id) ?? root) : undefined;
  for (const e of doc.edges) {
    if (at.has(e.id)) continue;
    const owner = innermostShared(endAt(e.from), endAt(e.to)) ?? root;
    at.set(e.id, owner);
    owner.lines.push(e);
  }

  // A building is a region once filled in: the plan hands them out as
  // read-only records.
  const regions: Region[] = ruled.map(g => byId.get(g.id) as Building);
  const inward: Region[] = [];
  const visit = (r: Region): void => {
    for (const c of r.children) visit(c);
    if (r.group) inward.push(r);
  };
  visit(root);
  for (const [id, b] of at) if (b === root) at.delete(id);
  return {
    root,
    regions,
    inward,
    byId: new Map(regions.map(r => [(r.group as DiagramGroup).id, r])),
    at,
  };
}

/** The innermost region round both `a` and `b` (each a region, every
 *  chain of parents ending at the canvas). With one undefined, the other. */
function innermostShared(
  a: Building | undefined,
  b: Building | undefined
): Building | undefined {
  if (!a) return b;
  if (!b) return a;
  let x = a;
  let y = b;
  while (x.depth > y.depth && x.parent) x = x.parent;
  while (y.depth > x.depth && y.parent) y = y.parent;
  while (x !== y && x.parent && y.parent) {
    x = x.parent;
    y = y.parent;
  }
  return x === y ? x : undefined;
}
