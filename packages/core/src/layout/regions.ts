/* The layout of a document with regions whose rule places their members (a
   mind map, a sequence diagram, a host's layout or kind). Each region is
   laid out on its own, innermost first, by the same `run` a whole document
   is: its rule sees a document of its own (`regionDoc`), in its own frame.
   A rule that is a host's kind's name is run by that kind's layout: the
   rule names the kind, and the kind names the engine. The
   region is then one box to the rule round it, and its drawing is moved to
   where that box landed, by its origin: the point its rule's frame starts
   from, which the group's stored `x` and `y` give when it has them.

   A stack is laid out here too when the rule round it places what it
   holds (a tree, a layered layout, a keeper placing what has no place):
   the stack is seated on its own, with every stack inside it, and is one
   box of its seated size to that rule. Where every node has a place or
   a seat, stacks stay groups of the canvas, seated where they stand.
   Regions whose rule arranges are not laid out here.

   It is an entry of its own, `@drawsmith/core/internal/layout/regions`,
   which layout loads only for a document with such a region. */

import { framePaddingOf } from '../geometry/frame-room';
import type {
  EdgePath,
  Geometry,
  GroupBox,
  NodeBox,
  Rect,
  RegionBox,
  Size,
  Sizes,
} from '../geometry/types';
import { isSequenceRule, ruleDrawnAs } from '../kinds/find';
import type { Kind } from '../kinds/kind';
import { type Region, regionsOf, seatsMembers } from '../model/region';
import { type PlaceholderBox, regionDoc } from '../model/region-doc';
import { docTree } from '../model/tree-doc';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  GroupLayoutName,
  Id,
  Padding,
  Point,
} from '../model/types';
import type { ShapeRegistry } from '../shapes/registry';
import { type RouteLines, routeCrossing } from './crossing';
import { finish } from './finish';
import { frameLeast, frameRoom, type prepare } from './graph';
import type { LayoutDocOptions, LayoutDocResult } from './layout-doc';
import { aborted, type LayoutNote } from './notes';
import { EMPTY_STACK } from './stacks';

/** Lays out a document whole, as `layoutDoc` does for one with no region. */
export type RunLayout = (
  doc: DiagramDoc,
  sizes: Sizes,
  options: LayoutDocOptions,
  notes: LayoutNote[]
) => Promise<LayoutDocResult>;

/** One region laid out in its own frame. */
interface Laid {
  /** Its drawing in its own frame: nodes, frames and lines. */
  geometry: Geometry;
  /** The box it takes in the frame round it, in its own frame: what it
   *  draws, with a drawn frame's room round it. */
  box: Rect;
  /** Where its own frame starts in the frame round it: its stored origin,
   *  or undefined until the rule round it places it. */
  origin: Point | undefined;
}

/** A region as it was last laid out: what it was laid out from, and what
 *  that gave. */
interface Kept {
  parts: readonly unknown[];
  geometry: Geometry;
  box: Rect;
  notes: readonly LayoutNote[];
  /** Grown from the drawing before, while text arrived. */
  grown: boolean;
}

/** The last layout of each region with no region inside it, by its
 *  group, which a document changed elsewhere keeps as the same object. */
const KEPT = new WeakMap<DiagramGroup, Kept>();

/** The last layout of each region grown from the drawing before, by its
 *  group's id, since its group is written again with its new bounds: it
 *  stays as it grew until it changes, or is laid out afresh. */
const GROWN = new Map<Id, Kept>();

/** The sizes of a document's parts by id, read once per layout. */
interface SizesById {
  nodes: Map<Id, Sizes['nodes'][number]>;
  titles: Map<Id, Sizes['groupTitles'][number]>;
  labels: Map<Id, Sizes['edgeLabels'][number]>;
}

function sizesById(sizes: Sizes): SizesById {
  return {
    nodes: new Map(sizes.nodes.map(z => [z.id, z])),
    titles: new Map(sizes.groupTitles.map(t => [t.id, t])),
    labels: new Map(sizes.edgeLabels.map(l => [l.id, l])),
  };
}

/** What the layout of a region with no region inside it is made from:
 *  its rule and the document fields it takes, the options that reach its
 *  rule, its members and lines as objects (a changed one is a new
 *  object), and their sizes. Read from the region alone, so a canvas of
 *  many regions does not cut a document for each one that is kept. */
function partsOf(
  doc: DiagramDoc,
  r: Region,
  by: SizesById,
  o: LayoutDocOptions
): unknown[] {
  const out: unknown[] = [
    doc.direction,
    doc.icons,
    o.shapes,
    o.layouts,
    o.kinds,
    o.defaultLayout,
    o.stackLeavesOver,
    o.positions,
    ...r.nodes,
    ...r.groups,
    ...r.lines,
  ];
  const size = (z: Size | undefined) => out.push(z?.w, z?.h);
  for (const n of r.nodes) {
    const z = by.nodes.get(n.id);
    out.push(z?.w, z?.h, z?.underline);
    size(z?.guard);
    out.push(z?.sections?.length);
    for (const c of z?.sections ?? []) size(c);
  }
  for (const g of r.groups) size(by.titles.get(g.id));
  for (const e of r.lines) {
    const l = by.labels.get(e.id);
    size(l?.label);
    size(l?.fromLabel);
    size(l?.toLabel);
  }
  return out;
}

/** Whether two lists hold the same things in the same order. */
function same(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/**
 * Lays out `doc`, which has at least one region whose rule places its
 * members, or with `stacks` a stack: each such region with `run` on its
 * own document, innermost first, then the canvas with each top-level one
 * as a box of its size; each region's drawing is then moved by its origin.
 * With `stacks`, each outermost stack (one no stack holds) is laid out so
 * too, seated on its own. A line with an end inside a region and the
 * other outside is then routed once more by `route` over the final boxes
 * (`routeCrossing`), so it ends on its member.
 */
export async function layoutRegions(
  doc: DiagramDoc,
  sizes: Sizes,
  o: LayoutDocOptions,
  notes: LayoutNote[],
  run: RunLayout,
  route: RouteLines,
  stacks = false
): Promise<LayoutDocResult> {
  const plan = regionsOf(doc);
  /* Whether a region is laid out on its own. */
  const apart = (r: Region): boolean =>
    seatsMembers(r.rule) ||
    (stacks && r.rule === 'stack' && r.parent?.rule !== 'stack');
  const seating = plan.inward.filter(apart);
  const titles = new Map(sizes.groupTitles.map(t => [t.id, t]));
  // A region is laid out on its own, and grows from `previous`, the
  // canvas's drawing, only while text arrives and only by a rule that is
  // not the sequence one: a sequence region is always laid out fresh, so
  // the spacing a person gave it measures from the true automatic place.
  const inner: LayoutDocOptions = { ...o };
  delete inner.previous;
  // A region always draws its own lines.
  delete inner.routes;

  const laid = new Map<Id, Laid>();
  let by: SizesById | undefined;
  /* Each laid-out region's place in the frame round it, by group id. */
  const origins = new Map<Id, Point>();
  /* Each region's box as a placeholder in the frame round it. */
  const held = (r: Region): PlaceholderBox | undefined => {
    const g = r.group as DiagramGroup;
    const l = laid.get(g.id);
    if (!l) return undefined;
    const box: PlaceholderBox = { w: l.box.w, h: l.box.h };
    if (l.origin) {
      box.x = l.origin.x + l.box.x;
      box.y = l.origin.y + l.box.y;
    }
    return box;
  };

  for (const r of seating) {
    if (o.signal?.aborted) return aborted(notes);
    const g = r.group as DiagramGroup;
    if (r.parent?.folded) continue;
    const origin = storedOrigin(g);
    if (r.folded) {
      // A collapsed region is one box at its origin.
      const t = titles.get(g.id);
      const w = t && t.w > 0 ? t.w : EMPTY_STACK.w;
      const h = t && t.h > 0 ? t.h : EMPTY_STACK.h;
      laid.set(g.id, {
        geometry: finish({ nodes: [], groups: [], edges: [] }),
        box: { x: 0, y: 0, w, h },
        origin,
      });
      continue;
    }
    // A region whose members, lines and sizes are what they were when it
    // was last laid out is drawn as it was then: one edit beside forty
    // mind maps lays out none of them again.
    if (r.children.length === 0) by ??= sizesById(sizes);
    const parts =
      r.children.length === 0 ? partsOf(doc, r, by as SizesById, o) : null;
    const kept = parts ? (KEPT.get(g) ?? GROWN.get(g.id)) : undefined;
    if (
      parts &&
      kept &&
      same(kept.parts, parts) &&
      !(kept.grown && o.freshRegions)
    ) {
      notes.push(...kept.notes);
      laid.set(g.id, { geometry: kept.geometry, box: kept.box, origin });
      continue;
    }
    const boxes = new Map<Id, PlaceholderBox>();
    for (const c of r.children) {
      const b = held(c);
      if (b) boxes.set((c.group as DiagramGroup).id, b);
    }
    const own =
      r.rule === 'stack'
        ? stackDoc(doc, sizes, r, apart)
        : regionDoc(
            doc,
            g.id,
            sizes,
            boxes,
            ruleDrawnAs(r.rule, o.kinds) as GroupLayoutName | undefined
          );
    if (!own) continue;
    const before = notes.length;
    const previous = !isSequenceRule(r.rule, o.kinds)
      ? framed(o.previous, own.doc, g.id)
      : undefined;
    const out = await run(
      own.doc,
      own.sizes,
      previous ? { ...inner, previous } : inner,
      notes
    );
    if (!out.ok) return out;
    const placed = anchored(
      withoutPlaceholders(out.geometry, r, origins, laid),
      own.doc,
      r.rule
    );
    const box =
      r.rule === 'stack'
        ? stackBox(placed, g)
        : boxOf(placed, g, titles.get(g.id), sizes.framePadding);
    laid.set(g.id, { geometry: placed, box, origin });
    if (parts) {
      const entry = {
        parts,
        geometry: placed,
        box,
        notes: notes.slice(before),
        grown: !!previous,
      };
      if (previous) GROWN.set(g.id, entry);
      else {
        KEPT.set(g, entry);
        GROWN.delete(g.id);
      }
    }
  }

  if (o.signal?.aborted) return aborted(notes);
  const canvas = canvasDoc(doc, sizes, plan.root, held, apart);
  const out = await run(canvas.doc, canvas.sizes, o, notes);
  if (!out.ok) return out;
  const tops = new Set(canvas.placeholders);
  const geometry = withoutPlaceholders(
    out.geometry,
    plan.root,
    origins,
    laid,
    tops
  );

  /* Every region's drawing moved into the canvas's frame, outermost
     first, each by its origin and its parents'. */
  const nodes: NodeBox[] = [...geometry.nodes];
  const groups: GroupBox[] = [...geometry.groups];
  const edges: EdgePath[] = [...geometry.edges];
  const regions: RegionBox[] = [];
  const at = new Map<Id, Point>();
  for (const r of plan.regions) {
    if (!apart(r)) continue;
    const g = r.group as DiagramGroup;
    const l = laid.get(g.id);
    const local = origins.get(g.id);
    if (!l || !local) continue;
    const up = r.parent?.group ? at.get(r.parent.group.id) : { x: 0, y: 0 };
    if (!up) continue;
    const origin = { x: up.x + local.x, y: up.y + local.y };
    at.set(g.id, origin);
    const box = moveRect(l.box, origin);
    // A stack is no region a person moves by a chip, and its own frame is
    // among what it drew.
    const stack = r.rule === 'stack';
    if (!stack) regions.push({ id: g.id, ...box, origin });
    if (r.folded ? !g.hidden : !stack && g.frame !== false && !g.hidden)
      groups.push({ id: g.id, ...box });
    for (const n of l.geometry.nodes) nodes.push(moveNode(n, origin));
    for (const f of l.geometry.groups) groups.push(moveRect(f, origin));
    for (const e of l.geometry.edges) edges.push(moveEdge(e, origin));
  }

  const order = documentOrder(doc);
  const byOrder = <T extends { id: Id }>(list: T[], of: Map<Id, number>) =>
    list.sort(
      (a, b) =>
        (of.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
        (of.get(b.id) ?? Number.MAX_SAFE_INTEGER)
    );
  const placed = finish({
    nodes: byOrder(nodes, order.nodes),
    groups: byOrder(groups, order.groups),
    edges: byOrder(edges, order.edges),
    regions,
  });
  // The lines that cross a region's edge, drawn so far to its box, end on
  // their members once every box is final.
  const crossed =
    o.routes === 'none'
      ? placed
      : await routeCrossing(
          doc,
          placed,
          sizes,
          route,
          apart,
          o.kinds,
          out.method === 'positions'
        );
  if (o.signal?.aborted) return aborted(notes);
  const result: LayoutDocResult = {
    ...out,
    geometry: crossed === placed ? placed : finish(crossed),
    notes: out.notes.filter(n => n.id === undefined || !tops.has(n.id)),
  };
  if (out.arranged)
    result.arranged = {
      placed: out.arranged.placed.filter(id => !tops.has(id)),
      moved: out.arranged.moved.filter(id => !tops.has(id)),
    };
  return result;
}

/**
 * A region's drawing in its own frame. A mind map's frame starts at the
 * centre of its first root, so a branch added on either side never moves
 * the root; the radial layout itself starts its first tree at its left
 * edge. Every other rule's frame is the one its layout draws in.
 */
function anchored(
  g: Geometry,
  doc: DiagramDoc,
  rule: Region['rule']
): Geometry {
  if (rule !== 'radial') return g;
  const root = docTree(doc).roots[0];
  const box = root === undefined ? undefined : g.nodes.find(n => n.id === root);
  if (!box) return g;
  const by = { x: -(box.x + box.w / 2), y: -(box.y + box.h / 2) };
  if (by.x === 0 && by.y === 0) return g;
  return finish({
    nodes: g.nodes.map(n => moveNode(n, by)),
    groups: g.groups.map(f => moveRect(f, by)),
    edges: g.edges.map(e => moveEdge(e, by)),
  });
}

/** The boxes of `doc`'s nodes in `previous`, the canvas's drawing, moved
 *  into the frame of the region `id` drawn there. */
function framed(
  previous: Geometry | undefined,
  doc: DiagramDoc,
  id: Id
): Geometry | undefined {
  const at = previous?.regions?.find(b => b.id === id)?.origin;
  if (!previous || !at) return undefined;
  const ids = new Set(doc.nodes.map(n => n.id));
  const by = { x: -at.x, y: -at.y };
  const nodes = previous.nodes.filter(n => ids.has(n.id));
  return nodes.length > 0
    ? finish({
        nodes: nodes.map(n => moveNode(n, by)),
        groups: [],
        edges: [],
      })
    : undefined;
}

/** Where a region's own frame starts, as its group stores it. */
function storedOrigin(g: DiagramGroup): Point | undefined {
  return g.x !== undefined && g.y !== undefined
    ? { x: g.x, y: g.y }
    : undefined;
}

/**
 * `geometry` of the region `r` without the boxes of the placeholders of
 * its child regions (or the ids in `only`, for the canvas), noting for each
 * child where its own frame starts in `r`'s: its stored origin, or the
 * place its box landed less the box's corner, to whole units.
 */
function withoutPlaceholders(
  geometry: Geometry,
  r: Region,
  origins: Map<Id, Point>,
  laid: ReadonlyMap<Id, Laid>,
  only?: ReadonlySet<Id>
): Geometry {
  const ids = new Set<Id>();
  for (const c of r.children) {
    const id = (c.group as DiagramGroup).id;
    if (laid.has(id) && (!only || only.has(id))) ids.add(id);
  }
  if (ids.size === 0) return geometry;
  const nodes: NodeBox[] = [];
  for (const n of geometry.nodes) {
    if (!ids.has(n.id)) {
      nodes.push(n);
      continue;
    }
    const l = laid.get(n.id) as Laid;
    origins.set(
      n.id,
      l.origin ?? {
        x: Math.round(n.x - l.box.x),
        y: Math.round(n.y - l.box.y),
      }
    );
  }
  return { ...geometry, nodes };
}

/** The box a region takes: what it draws, and the room a drawn frame
 *  leaves round that and for its title. An empty region takes the room of
 *  an empty stack. */
function boxOf(
  g: Geometry,
  group: DiagramGroup,
  title: { w: number; h: number } | undefined,
  fallback: number | Padding | undefined
): Rect {
  const b = g.bounds;
  const drawn = group.frame !== false && !group.hidden;
  if (b.w <= 0 && b.h <= 0 && g.nodes.length === 0)
    return { x: 0, y: 0, ...EMPTY_STACK };
  if (!drawn) return { ...b };
  const t = title && title.w > 0 && title.h > 0 ? title : undefined;
  const pad = group.style?.padding ?? fallback;
  const [top, right, bottom, left] = frameRoom(t, pad);
  return {
    x: b.x - left,
    y: b.y - top,
    w: Math.max(b.w + left + right, frameLeast(t, pad)),
    h: b.h + top + bottom,
  };
}

/**
 * The document the canvas's rule is run on: everything no region that
 * places its members holds, with each such top-level region as one node
 * of its id holding its box (in the frame of the group round it, if any),
 * and each line with an end inside one moved onto that node. Stacks and
 * regions that arrange stay as they are, groups of the canvas. Its sizes
 * are cut to what it holds, with an entry for each placeholder.
 */
function canvasDoc(
  doc: DiagramDoc,
  sizes: Sizes,
  root: Region,
  held: (r: Region) => PlaceholderBox | undefined,
  apart: (r: Region) => boolean
): { doc: DiagramDoc; sizes: Sizes; placeholders: Id[] } {
  const plan = regionsOf(doc);
  const top = (r: Region | undefined) => outermost(r, root, apart);
  /* The id an end is drawn on in the canvas. */
  const end = (id: Id): Id => {
    const r = plan.byId.get(id) ?? plan.at.get(id);
    const t = top(r);
    return t ? (t.group as DiagramGroup).id : id;
  };

  const nodes: DiagramNode[] = doc.nodes.filter(n => !top(plan.at.get(n.id)));
  const keptGroups = new Set<Id>();
  const groups: DiagramGroup[] = [];
  for (const g of doc.groups ?? []) {
    const own = plan.byId.get(g.id);
    if (own ? top(own) : top(plan.at.get(g.id))) continue;
    if (keptGroups.has(g.id)) continue;
    keptGroups.add(g.id);
    groups.push(g);
  }
  const placeholders: Id[] = [];
  const entries: Sizes['nodes'] = [];
  const kept = new Set(nodes.map(n => n.id));
  for (const s of sizes.nodes) if (kept.has(s.id)) entries.push(s);
  for (const r of plan.regions) {
    if (!apart(r) || top(r) !== r) continue;
    const g = r.group as DiagramGroup;
    const box = held(r);
    if (!box) continue;
    const node: DiagramNode = { id: g.id, w: box.w, h: box.h };
    if (g.group !== undefined && keptGroups.has(g.group)) node.group = g.group;
    if (box.x !== undefined && box.y !== undefined) {
      node.x = box.x;
      node.y = box.y;
    }
    nodes.push(node);
    placeholders.push(g.id);
    entries.push({ id: g.id, w: box.w, h: box.h });
  }
  const edges: DiagramEdge[] = [];
  for (const e of doc.edges) {
    if (top(plan.at.get(e.id))) continue;
    const from = end(e.from);
    const to = end(e.to);
    edges.push(from === e.from && to === e.to ? e : { ...e, from, to });
  }
  const edgeIds = new Set(edges.map(e => e.id));
  const out: DiagramDoc = { ...doc, nodes, edges };
  if (groups.length > 0) out.groups = groups;
  else delete out.groups;
  return {
    doc: out,
    sizes: {
      nodes: entries,
      groupTitles: sizes.groupTitles.filter(t => keptGroups.has(t.id)),
      edgeLabels: sizes.edgeLabels.filter(l => edgeIds.has(l.id)),
      ...framePaddingOf(sizes),
    },
    placeholders,
  };
}

/** The outermost region laid out on its own (`apart`) round the region
 *  `r`, `r` included, short of `root`. */
function outermost(
  r: Region | undefined,
  root: Region,
  apart: (r: Region) => boolean
): Region | undefined {
  let found: Region | undefined;
  for (let at = r; at && at !== root; at = at.parent) if (apart(at)) found = at;
  return found;
}

/**
 * The document an outermost stack `r` is seated in on its own: the stack
 * with no bounds and no group round it, so it is seated with its corner
 * at the origin, every node and group it holds at any depth short of a
 * region laid out on its own, and the lines it and the stacks inside it
 * own. Its sizes are cut to that.
 */
function stackDoc(
  doc: DiagramDoc,
  sizes: Sizes,
  r: Region,
  apart: (r: Region) => boolean
): { doc: DiagramDoc; sizes: Sizes } {
  const plan = regionsOf(doc);
  const g = r.group as DiagramGroup;
  /* Whether the region `at` is `r` or lies in it with no region laid out
     on its own between. */
  const mine = (at: Region | undefined): boolean => {
    for (let x = at; x && x !== plan.root; x = x.parent)
      if (apart(x)) return x === r;
    return false;
  };
  const { group: _p, x: _x, y: _y, w: _w, h: _h, ...own } = g;
  const groups: DiagramGroup[] = [own];
  for (const c of doc.groups ?? [])
    if (c !== g && mine(plan.byId.get(c.id) ?? plan.at.get(c.id)))
      groups.push(c);
  const nodes = doc.nodes.filter(n => mine(plan.at.get(n.id)));
  const edges = doc.edges.filter(e => mine(plan.at.get(e.id)));
  const ids = new Set([...nodes.map(n => n.id), ...groups.map(c => c.id)]);
  const lines = new Set(edges.map(e => e.id));
  const out: DiagramDoc = { version: 1, kind: 'free', nodes, edges, groups };
  if (doc.direction) out.direction = doc.direction;
  if (doc.icons) out.icons = doc.icons;
  return {
    doc: out,
    sizes: {
      nodes: sizes.nodes.filter(s => ids.has(s.id)),
      groupTitles: sizes.groupTitles.filter(t => ids.has(t.id)),
      edgeLabels: sizes.edgeLabels.filter(l => lines.has(l.id)),
      ...framePaddingOf(sizes),
    },
  };
}

/** The box a stack seated on its own takes: its frame where it is drawn,
 *  else what it draws. */
function stackBox(g: Geometry, group: DiagramGroup): Rect {
  const frame = g.groups.find(b => b.id === group.id);
  if (frame) return { x: frame.x, y: frame.y, w: frame.w, h: frame.h };
  if (g.nodes.length === 0 && g.bounds.w <= 0)
    return { x: 0, y: 0, ...EMPTY_STACK };
  return { ...g.bounds };
}

/** Each node, group and edge id's place in the document, the first holder
 *  of an id winning. */
function documentOrder(doc: DiagramDoc): {
  nodes: Map<Id, number>;
  groups: Map<Id, number>;
  edges: Map<Id, number>;
} {
  const index = <T extends { id: Id }>(list: readonly T[]) => {
    const out = new Map<Id, number>();
    list.forEach((el, i) => {
      if (!out.has(el.id)) out.set(el.id, i);
    });
    return out;
  };
  return {
    nodes: index(doc.nodes),
    groups: index(doc.groups ?? []),
    edges: index(doc.edges),
  };
}

function moveRect<T extends Rect>(r: T, by: Point): T {
  return { ...r, x: r.x + by.x, y: r.y + by.y };
}

function moveNode(n: NodeBox, by: Point): NodeBox {
  const out = moveRect(n, by);
  if (n.sections) out.sections = n.sections.map(y => y + by.y);
  return out;
}

function moveEdge(e: EdgePath, by: Point): EdgePath {
  const out: EdgePath = {
    ...e,
    points: e.points.map(p => ({ x: p.x + by.x, y: p.y + by.y })),
  };
  if (e.label) out.label = moveRect(e.label, by);
  if (e.fromLabel) out.fromLabel = moveRect(e.fromLabel, by);
  if (e.toLabel) out.toLabel = moveRect(e.toLabel, by);
  return out;
}

/** The sequence layout itself, as the sequence entry gives it. */
type LayoutSequence = typeof import('./sequence').layoutSequence;

/** What the layout reads of a document before any rule lays it out, as
 *  the layout entry gives it (passed in, so this entry holds no second
 *  copy). */
type Prepare = typeof prepare;

/** One sequence region laid out where it stands on the canvas. */
export interface RegionDrawing {
  /** Its lifelines, bars, fragments and notes, and its messages, placed by
   *  its stored origin. */
  geometry: Geometry;
  /** Its box, as `Geometry.regions` holds it. */
  region: RegionBox;
}

/**
 * The sequence region `id` of `doc` laid out at once, by its stored origin,
 * as `layoutRegions` lays it out with its lines drawn by its own rule: for
 * an editor that draws one region again each frame of a drag. With
 * `fresh`, the room and drops a person gave are left out. With `inner`,
 * that document is laid out as the region's own, in place of the one cut
 * from `doc`: the region as it would stand after a change. Undefined for a
 * region that is not a sequence region with a stored origin (`kinds`, the
 * host's, say which regions of theirs are), or one that holds another
 * region.
 * @internal
 */
export function sequenceRegionNow(
  layoutSequence: LayoutSequence,
  prepare: Prepare,
  doc: DiagramDoc,
  id: Id,
  sizes: Sizes,
  shapes: ShapeRegistry,
  fresh = false,
  inner?: DiagramDoc,
  kinds?: readonly Kind[]
): RegionDrawing | undefined {
  const r = regionsOf(doc).byId.get(id);
  const g = r?.group;
  if (!r || !g || !isSequenceRule(r.rule, kinds) || r.children.length > 0)
    return undefined;
  const origin = storedOrigin(g);
  if (!origin || r.folded) return undefined;
  const cut = regionDoc(doc, id, sizes, new Map(), 'sequence');
  if (!cut) return undefined;
  const own = inner ? { doc: inner, sizes: cut.sizes } : cut;
  const notes: LayoutNote[] = [];
  const p = prepare(own.doc, own.sizes, shapes, notes);
  const local = finish(
    layoutSequence(own.doc, p, own.sizes, shapes, notes, undefined, fresh)
  );
  const title = sizes.groupTitles.find(t => t.id === id);
  const box = moveRect(boxOf(local, g, title, sizes.framePadding), origin);
  const placed = finish({
    nodes: local.nodes.map(n => moveNode(n, origin)),
    groups: local.groups.map(f => moveRect(f, origin)),
    edges: local.edges.map(e => moveEdge(e, origin)),
  });
  return { geometry: placed, region: { id, ...box, origin } };
}
