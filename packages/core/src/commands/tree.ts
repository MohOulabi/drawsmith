/* Commands that edit a tree document as a tree: a mind map, or a document
   laid out as a tree. A node's children are the nodes its lines lead to,
   in the order of those lines in the document, which is the order the
   radial and tree layouts draw them in; so adding, indenting, outdenting
   and reordering are changes to which node a line starts at and where the
   line stands in `edges`. The tree is read as `docTree` reads it, and no
   command makes a cycle or gives a node a second parent; lines that are
   not branches of the tree (a second parent, a cycle) are left alone. */

import type { Rect } from '../geometry/types';
import { placingRegion } from '../model/region';
import {
  type DocTree,
  descendantsOf,
  isRadialDoc,
  isTreeDoc,
  treeOf,
} from '../model/tree-doc';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  Id,
  Point,
  Side,
} from '../model/types';
import type { EdgeContent, NodeContent, Op } from '../ops/types';
import type { ConnectedNodePlan } from './add-connected';
import type { DrawnBoxes, DrawnBoxesArgs } from './boxes';
import { isLocked, lookup, placesByPosition } from './model';
import type { Command, CommandContext, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** The node a tree command acts on: `id`, else the one selected node; in a
 *  tree document only. */
function subject(ctx: CommandContext, id: Id | undefined): Id | undefined {
  const at = id ?? (ctx.selection.length === 1 ? ctx.selection[0] : undefined);
  return at !== undefined &&
    lookup(ctx.doc, at)?.kind === 'node' &&
    isTreeDoc(ctx.doc, at, ctx)
    ? at
    : undefined;
}

/** `node` put in the region the node `beside` lies in, where it names no
 *  group of its own: a topic added in a mind map that is a region of a
 *  larger document stays in that region. */
function inRegionOf(doc: DiagramDoc, beside: Id, node: NodeContent): void {
  const region = placingRegion(doc, beside)?.group;
  if (region && node.group === undefined) node.group = region.id;
}

/** The fields a new branch copies from the line beside it, so a map
 *  drawn with plain lines, or an org chart with its own style, stays so.
 *  @internal */
export function lineLike(
  model: DiagramEdge | undefined,
  ctx: CommandContext,
  at: Id
) {
  const out: Omit<EdgeContent, 'from' | 'to'> = {};
  if (!model) {
    // A mind map's branches have no arrowheads.
    if (isRadialDoc(ctx.doc, at, ctx)) out.toHead = 'none';
    return out;
  }
  for (const k of [
    'fromHead',
    'toHead',
    'routing',
    'dash',
    'dashStyle',
    'style',
    'variant',
  ] as const)
    if (model[k] !== undefined) Object.assign(out, { [k]: model[k] });
  return out;
}

/** The fields a new node copies from a node beside it: its shape and
 *  style, so a map whose topics all name a shape keeps them alike. */
function nodeLike(model: DiagramNode | undefined): NodeContent {
  const out: NodeContent = { label: '' };
  if (model?.shape !== undefined) out.shape = model.shape;
  if (model?.style !== undefined) out.style = { ...model.style };
  return out;
}

function nodeOf(doc: DiagramDoc, id: Id | undefined): DiagramNode | undefined {
  const found = id === undefined ? undefined : lookup(doc, id);
  return found?.kind === 'node' ? found.el : undefined;
}

/** The op that puts line `id` just after line `after` in `edges`, or
 *  before line `before`; none when it is there already. */
function placeLine(
  doc: DiagramDoc,
  id: Id,
  where: { after: Id } | { before: Id }
): Op[] {
  const edges = doc.edges;
  const from = edges.findIndex(e => e.id === id);
  const ref = edges.findIndex(
    e => e.id === ('after' in where ? where.after : where.before)
  );
  if (from < 0 || ref < 0) return [];
  // The index once the line is out of the list, then the place by `ref`.
  const r = ref > from ? ref - 1 : ref;
  const to = 'after' in where ? r + 1 : r;
  return to === from ? [] : [{ op: 'reorder', id, to }];
}

/** Where a node goes in `nodes`: just after `after`. */
function nodeIndexAfter(doc: DiagramDoc, after: Id | undefined): number {
  const i = after === undefined ? -1 : doc.nodes.findIndex(n => n.id === after);
  return i < 0 ? doc.nodes.length : i + 1;
}

/** Arguments of `addChild` and `addSibling`. */
export interface AddChildArgs extends DrawnBoxesArgs {
  /** The node to add to. Absent: the one selected node. */
  id?: Id;
  /** The new node's content. Absent: an empty label, with the shape and
   *  style of the nodes beside it. Its id, when absent, comes from the
   *  context. */
  node?: NodeContent;
}

/**
 * Adds a node under `id` (or the one selected node) as its last child,
 * joined to it by a line like the lines beside it, and selects it. In a
 * tree document with no nodes it adds the first, a root. One undo step.
 */
export const addChild: Command<AddChildArgs> = (ctx, args) => {
  const doc = ctx.doc;
  const parent = subject(ctx, args.id);
  if (parent === undefined) {
    // An empty map takes its first topic with nothing selected.
    if (
      !isTreeDoc(doc, null, ctx) ||
      doc.nodes.length > 0 ||
      args.id !== undefined
    )
      return NOTHING;
    const node: NodeContent = { label: '', ...args.node };
    node.id ??= ctx.newId('node');
    return { ops: [{ op: 'add', node }], select: [node.id] };
  }
  const tree = treeOf(doc, parent);
  const kids = tree.children.get(parent) ?? [];
  const last = kids[kids.length - 1];
  const lastLine = last === undefined ? undefined : tree.line.get(last);
  const node: NodeContent = {
    ...nodeLike(
      nodeOf(doc, kids[0]) ??
        (isRadialDoc(doc, parent, ctx) ? undefined : nodeOf(doc, parent))
    ),
    ...args.node,
  };
  node.id ??= ctx.newId('node');
  inRegionOf(doc, parent, node);
  if (node.group !== undefined && isLocked(ctx, node.group)) return NOTHING;
  const edge = {
    ...lineLike(
      lastLine ?? (tree.line.get(parent) as DiagramEdge | undefined),
      ctx,
      parent
    ),
    id: ctx.newId('edge'),
  };
  const at = lastLine ? doc.edges.indexOf(lastLine) + 1 : undefined;
  const ops: Op[] = [
    {
      op: 'add',
      node,
      at: nodeIndexAfter(doc, last ?? parent),
    },
    {
      op: 'connect',
      from: parent,
      to: node.id,
      edge,
      ...(at === undefined ? {} : { at }),
    },
  ];
  return { ops, select: [node.id] };
};

/**
 * Adds a node after `id` (or the one selected node) among its parent's
 * children, joined to the parent by a line like the lines beside it, and
 * selects it. The root of a tree that stands alone has no siblings: a
 * sibling of it is a child of it, as mind-mapping tools add one. Where
 * roots stand side by side (a user journey's stages, a timeline's
 * periods), a sibling of a root is a new root after it, built like it:
 * the same shape and style, and a first child like its first (a stage's
 * touchpoint card keeps the feeling and the people of the one beside it,
 * with its name empty). In a document placed by position the roots after
 * it move along by one place to make room. One undo step.
 */
export const addSibling: Command<AddChildArgs> = (ctx, args) => {
  const doc = ctx.doc;
  const id = subject(ctx, args.id);
  if (id === undefined) return NOTHING;
  const tree = treeOf(doc, id);
  const parent = tree.parent.get(id);
  if (parent === undefined && isForest(ctx, tree, id)) {
    const made = newRoot(ctx, tree, id, true, args.boxes, args.node);
    if (!made) return NOTHING;
    return {
      ops: [...made.before, made.add, ...made.after],
      select: [made.root.id],
    };
  }
  if (parent === undefined) return addChild(ctx, { id, node: args.node });
  const line = tree.line.get(id) as DiagramEdge;
  const node: NodeContent = { ...nodeLike(nodeOf(doc, id)), ...args.node };
  node.id ??= ctx.newId('node');
  inRegionOf(doc, id, node);
  if (node.group !== undefined && isLocked(ctx, node.group)) return NOTHING;
  // After the last of `id`'s own subtree in `nodes` would read better, but
  // only line order says where a sibling goes; the node follows `id`.
  return {
    ops: [
      { op: 'add', node, at: nodeIndexAfter(doc, id) },
      {
        op: 'connect',
        from: parent,
        to: node.id,
        edge: { ...lineLike(line, ctx, id), id: ctx.newId('edge') },
        at: doc.edges.indexOf(line) + 1,
      },
    ],
    select: [node.id],
  };
};

/** Arguments of the commands that move one node in its tree. */
export interface TreeNodeArgs {
  /** The node. Absent: the one selected node. */
  id?: Id;
}

/** The node a moving command moves, with its tree: not a locked one. */
function movable(
  ctx: CommandContext,
  id: Id | undefined
): { id: Id; tree: DocTree } | undefined {
  const at = subject(ctx, id);
  if (at === undefined || isLocked(ctx, at)) return undefined;
  return { id: at, tree: treeOf(ctx.doc, at) };
}

/**
 * Moves a node, with what is under it, to the end of the children of the
 * sibling before it: one level deeper. Nothing for a first child or a
 * root. One undo step.
 */
export const indent: Command<TreeNodeArgs> = (ctx, args) => {
  const m = movable(ctx, args.id);
  if (!m) return NOTHING;
  const parent = m.tree.parent.get(m.id);
  if (parent === undefined) return NOTHING;
  const sibs = m.tree.children.get(parent) as readonly Id[];
  const before = sibs[sibs.indexOf(m.id) - 1];
  if (before === undefined) return NOTHING;
  return moveUnder(ctx, { id: m.id, under: before });
};

/**
 * Moves a node, with what is under it, up a level: it becomes the child
 * of its grandparent just after its parent. Nothing for a root or a child
 * of a root. One undo step.
 */
export const outdent: Command<TreeNodeArgs> = (ctx, args) => {
  const m = movable(ctx, args.id);
  if (!m) return NOTHING;
  const parent = m.tree.parent.get(m.id);
  const grand = parent === undefined ? undefined : m.tree.parent.get(parent);
  if (parent === undefined || grand === undefined) return NOTHING;
  const sibs = m.tree.children.get(grand) as readonly Id[];
  return moveUnder(ctx, {
    id: m.id,
    under: grand,
    at: sibs.indexOf(parent) + 1,
  });
};

/** Arguments of `moveSibling`. */
export interface MoveSiblingArgs extends TreeNodeArgs, DrawnBoxesArgs {
  /** `before` takes it one place earlier among its siblings, `after` one
   *  later. With `boxes`, that is the sibling drawn above it or below it
   *  where siblings are drawn one above another, so the keys follow the
   *  picture on both sides of a mind map. */
  dir: 'before' | 'after';
}

/**
 * Moves a node one place among its siblings, with what is under it; for
 * roots, one place among the roots. In a tree placed by position (a user
 * journey's stages, a timeline's periods, an org chart), the two siblings
 * also swap places on the canvas, each with what hangs below it, so the
 * order drawn is the order read. One undo step.
 */
export const moveSibling: Command<MoveSiblingArgs> = (ctx, args) => {
  const m = movable(ctx, args.id);
  if (!m) return NOTHING;
  const parent = m.tree.parent.get(m.id);
  const sibs =
    parent === undefined ? m.tree.roots : (m.tree.children.get(parent) ?? []);
  const i = sibs.indexOf(m.id);
  let other: Id | undefined = sibs[args.dir === 'before' ? i - 1 : i + 1];
  const boxes = args.boxes;
  const mine = boxes?.[m.id];
  if (boxes && mine) {
    // Siblings drawn one above another: the nearest drawn above or below,
    // among those on the same side of their parent.
    const mid = (r: Rect) => r.x + r.w / 2;
    const up = parent === undefined ? undefined : boxes[parent];
    const side = (r: Rect) => (up ? Math.sign(mid(r) - mid(up)) : 0);
    const cy = mine.y + mine.h / 2;
    let best: Id | undefined;
    let gap = Infinity;
    let stacked = false;
    for (const s of sibs) {
      const r = boxes[s];
      if (s === m.id || !r || side(r) !== side(mine)) continue;
      const d = r.y + r.h / 2 - cy;
      if (Math.abs(d) > Math.min(r.h, mine.h) / 2) stacked = true;
      if ((args.dir === 'before' ? -d : d) > 0 && Math.abs(d) < gap) {
        gap = Math.abs(d);
        best = s;
      }
    }
    if (stacked) other = best;
  }
  if (other === undefined) return NOTHING;
  const swap = swapped(ctx, m.tree, m.id, other, boxes);
  if (!swap) return NOTHING;
  if (parent === undefined) {
    const to = ctx.doc.nodes.findIndex(n => n.id === other);
    return {
      ops: [{ op: 'reorder', id: m.id, to }, ...swap],
      select: [m.id],
    };
  }
  const line = m.tree.line.get(m.id) as DiagramEdge;
  const there = m.tree.line.get(other) as DiagramEdge;
  const to = ctx.doc.edges.indexOf(there);
  return {
    ops: [{ op: 'reorder', id: line.id, to }, ...swap],
    select: [m.id],
  };
};

/** The moves that give two siblings of a tree placed by position each
 *  other's places, each with what hangs below it; none where the tree's
 *  rule places it. Undefined when a node that would move is locked. */
function swapped(
  ctx: CommandContext,
  tree: DocTree,
  a: Id,
  b: Id,
  boxes: DrawnBoxes | undefined
): Op[] | undefined {
  const doc = ctx.doc;
  if (!placesByPosition(doc, a, ctx)) return [];
  const pa = placeOf(doc, boxes, a);
  const pb = placeOf(doc, boxes, b);
  if (!pa || !pb) return [];
  const placed = (id: Id) =>
    [id, ...descendantsOf(tree, id)].filter(
      d => nodeOf(doc, d)?.x !== undefined
    );
  const ours = placed(a);
  const theirs = placed(b);
  if ([...ours, ...theirs].some(d => isLocked(ctx, d))) return undefined;
  const ops: Op[] = [];
  if (ours.length > 0) ops.push({ op: 'move', ids: ours, by: minus(pb, pa) });
  if (theirs.length > 0)
    ops.push({ op: 'move', ids: theirs, by: minus(pa, pb) });
  return ops;
}

/** Arguments of `moveUnder`. */
export interface MoveUnderArgs {
  /** The node to move, with what is under it. */
  id: Id;
  /** The node it goes under. */
  under: Id;
  /** Its place among `under`'s children, counted without it. Absent:
   *  last. */
  at?: number;
}

/**
 * Moves a node, with what is under it, to be a child of another node, at
 * a place among its children: the line from its parent is made to start
 * at `under` and stands where that place is in `edges`; a root gets a
 * line. Nothing when `under` is the node itself or below it, which would
 * make a cycle, or when it is there already. One undo step.
 */
export const moveUnder: Command<MoveUnderArgs> = (ctx, args) => {
  const doc = ctx.doc;
  const { id, under } = args;
  if (!isTreeDoc(doc, id, ctx) || isLocked(ctx, id)) return NOTHING;
  if (!nodeOf(doc, id) || !nodeOf(doc, under) || id === under) return NOTHING;
  // A node moves within the tree it lies in, never into another region's.
  if (placingRegion(doc, id) !== placingRegion(doc, under)) return NOTHING;
  const tree = treeOf(doc, id);
  for (let at: Id | undefined = under; at !== undefined; ) {
    if (at === id) return NOTHING;
    at = tree.parent.get(at);
  }
  const kids = (tree.children.get(under) ?? []).filter(c => c !== id);
  const place = Math.max(0, Math.min(args.at ?? kids.length, kids.length));
  const next = kids[place];
  const prev = kids[place - 1];
  const line = tree.line.get(id);
  const where = (lineId: Id): Op[] =>
    next !== undefined
      ? placeLine(doc, lineId, {
          before: (tree.line.get(next) as DiagramEdge).id,
        })
      : prev !== undefined
        ? placeLine(doc, lineId, {
            after: (tree.line.get(prev) as DiagramEdge).id,
          })
        : [];
  if (!line) {
    // A root: a new line from `under`, placed among its children.
    const edgeId = ctx.newId('edge');
    const near = tree.line.get(next ?? prev ?? '');
    const ref = near ? doc.edges.indexOf(near) : -1;
    const at = ref < 0 ? undefined : next !== undefined ? ref : ref + 1;
    return {
      ops: [
        {
          op: 'connect',
          from: under,
          to: id,
          edge: { ...lineLike(near, ctx, under), id: edgeId as Id },
          ...(at === undefined ? {} : { at }),
        },
      ],
      select: [id],
    };
  }
  const ops: Op[] = [];
  if (line.from !== under)
    ops.push({ op: 'update', id: line.id, set: { from: under } });
  // The reorder is worked out on the list as it stands: `update` keeps a
  // line's place in it.
  ops.push(...where(line.id));
  return ops.length > 0 ? { ops, select: [id] } : NOTHING;
};

/* Building a tree by its nodes' connection points, and adding a root
   beside another. A tree placed by position keeps its rows and columns:
   what is added takes the place the next one would have, and what stood
   there moves along by one place. */

/** The roots of `tree` that hold something: the stages or periods a
 *  forest is made of, and not a loose node or a title beside them. */
function peers(tree: DocTree): Id[] {
  return tree.roots.filter(r => (tree.children.get(r)?.length ?? 0) > 0);
}

/** Whether the roots of the tree `id` lies in stand side by side: two or
 *  more of them hold something, in a tree that is not a mind map. */
function isForest(ctx: CommandContext, tree: DocTree, id: Id): boolean {
  return peers(tree).length > 1 && !isRadialDoc(ctx.doc, id, ctx);
}

/** The root of the tree `id` hangs in. */
function rootOf(tree: DocTree, id: Id): Id {
  let at = id;
  for (let up = tree.parent.get(at); up !== undefined; up = tree.parent.get(at))
    at = up;
  return at;
}

/** Where node `id` stands: its own place, else where it was drawn. */
function placeOf(
  doc: DiagramDoc,
  boxes: DrawnBoxes | undefined,
  id: Id | undefined
): Point | undefined {
  const n = nodeOf(doc, id);
  if (!n) return undefined;
  if (n.x !== undefined && n.y !== undefined) return { x: n.x, y: n.y };
  const b = id === undefined ? undefined : boxes?.[id];
  return b ? { x: b.x, y: b.y } : undefined;
}

function plus(a: Point, b: Point): Point {
  return { x: a.x + b.x, y: a.y + b.y };
}

function minus(a: Point, b: Point): Point {
  return { x: a.x - b.x, y: a.y - b.y };
}

/** From a root to the root after it, as drawn: from `root` to the next in
 *  document order, or from the one before to it for the last. */
function rootStep(
  doc: DiagramDoc,
  boxes: DrawnBoxes | undefined,
  tree: DocTree,
  root: Id
): Point | undefined {
  const placed = tree.roots.filter(
    r => (r === root || peers(tree).includes(r)) && placeOf(doc, boxes, r)
  );
  const i = placed.indexOf(root);
  if (i < 0 || placed.length < 2) return undefined;
  const [a, b] =
    i < placed.length - 1 ? [root, placed[i + 1]] : [placed[i - 1], root];
  const pa = placeOf(doc, boxes, a) as Point;
  const pb = placeOf(doc, boxes, b) as Point;
  const step = minus(pb, pa);
  return step.x === 0 && step.y === 0 ? undefined : step;
}

/** The way `side` points, as a unit step. */
const SIDE_WAY: Record<Side, Point> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

/** Whether `side` points the way `step` goes (1), against it (-1), or
 *  across it (0), by the step's longer axis. */
function along(side: Side, step: Point): -1 | 0 | 1 {
  const way = SIDE_WAY[side];
  const horizontal = Math.abs(step.x) >= Math.abs(step.y);
  const d = horizontal ? way.x * Math.sign(step.x) : way.y * Math.sign(step.y);
  return d > 0 ? 1 : d < 0 ? -1 : 0;
}

/** A label with its first line emptied and the rest kept: a journey's
 *  card keeps its score and the people taking part, with no name. Empty
 *  for a label of one line. */
function restOf(label: string | undefined): string {
  const lines = (label ?? '').split('\n');
  return lines.length > 1 ? ['', ...lines.slice(1)].join('\n') : '';
}

/** A new root built like `root`, before or after it, with the ops that
 *  make room for it and that add its first child. */
function newRoot(
  ctx: CommandContext,
  tree: DocTree,
  root: Id,
  after: boolean,
  boxes: DrawnBoxes | undefined,
  given?: NodeContent
):
  | {
      root: NodeContent & { id: Id };
      add: Op & { op: 'add' };
      before: Op[];
      after: Op[];
    }
  | undefined {
  const doc = ctx.doc;
  const model = nodeOf(doc, root);
  if (!model) return undefined;
  const made: NodeContent & { id: Id } = {
    ...nodeLike(model),
    ...given,
    id: given?.id ?? ctx.newId('node'),
  };
  inRegionOf(doc, root, made);
  if (made.group !== undefined && isLocked(ctx, made.group)) return undefined;
  const first = tree.children.get(root)?.[0];
  const firstNode = nodeOf(doc, first);
  const kid: (NodeContent & { id: Id }) | undefined = firstNode
    ? { ...nodeLike(firstNode), id: ctx.newId('node') }
    : undefined;
  if (kid && firstNode) {
    const rest = restOf(firstNode.label);
    kid.label = rest;
    inRegionOf(doc, root, kid);
  }
  const before: Op[] = [];
  const i = tree.roots.indexOf(root);
  const next = tree.roots[after ? i + 1 : i];
  const step = placesByPosition(doc, root, ctx)
    ? rootStep(doc, boxes, tree, root)
    : undefined;
  const at = placeOf(doc, boxes, root);
  if (step && at) {
    const moving = tree.roots
      .slice(after ? i + 1 : i)
      .flatMap(r => [r, ...descendantsOf(tree, r)])
      .filter(id => nodeOf(doc, id)?.x !== undefined);
    if (moving.some(id => isLocked(ctx, id))) return undefined;
    if (moving.length > 0) before.push({ op: 'move', ids: moving, by: step });
    const p = after ? plus(at, step) : at;
    made.x = Math.round(p.x);
    made.y = Math.round(p.y);
    const kidAt = placeOf(doc, boxes, first);
    if (kid && kidAt) {
      const q = plus(p, minus(kidAt, at));
      kid.x = Math.round(q.x);
      kid.y = Math.round(q.y);
    }
  }
  const nodeAt =
    next === undefined ? undefined : doc.nodes.findIndex(n => n.id === next);
  const add: Op & { op: 'add' } = { op: 'add', node: made };
  if (nodeAt !== undefined && nodeAt >= 0) add.at = nodeAt;
  const rest: Op[] = [];
  if (kid) {
    const line = first === undefined ? undefined : tree.line.get(first);
    const kidAdd: Op & { op: 'add' } = { op: 'add', node: kid };
    if (add.at !== undefined) kidAdd.at = add.at + 1;
    rest.push(kidAdd, {
      op: 'connect',
      from: made.id,
      to: kid.id,
      edge: { ...lineLike(line, ctx, root), id: ctx.newId('edge') },
    });
  }
  return { root: made, add, before, after: rest };
}

/** Whether every node below the roots has one child at most: the chains
 *  a timeline hangs its events in, one under another. */
function chained(tree: DocTree): boolean {
  for (const [id, kids] of tree.children)
    if (tree.parent.has(id) && kids.length > 1) return false;
  return true;
}

/**
 * What a connection point adds in a tree placed by position, given the
 * plan for any document (`plain`, whose place, frame and ids it keeps
 * where it has no better one): a point on the side the roots follow one
 * another along, where roots stand side by side, adds a new root beside
 * the node's own root, built like it (as `addSibling` builds one); every
 * other point adds a child like the node's children, on a line like the
 * tree's. Where every node below the roots has one child at most (a
 * timeline's events), a child of a node that has one already goes between
 * them, and what hung below moves along by one place. A first child goes
 * as far beyond the node, the way the side points, as the node stands
 * from its own parent that way. @internal
 */
export function treePlan(
  ctx: CommandContext,
  plain: ConnectedNodePlan,
  side: Side,
  boxes: DrawnBoxes | undefined
): ConnectedNodePlan | null {
  const doc = ctx.doc;
  const id = plain.from;
  const tree = treeOf(doc, id);
  const root = rootOf(tree, id);
  if (isForest(ctx, tree, id)) {
    const step = rootStep(doc, boxes, tree, root);
    const way = step ? along(side, step) : 0;
    if (way !== 0) {
      const made = newRoot(ctx, tree, root, way > 0, boxes, {
        id: plain.node.id,
      });
      if (!made) return null;
      const at = placeOf(doc, boxes, made.root.id) ?? plain.node;
      const node = {
        ...made.root,
        x: made.root.x ?? at.x,
        y: made.root.y ?? at.y,
      };
      return {
        from: id,
        node,
        ...(made.add.at === undefined ? {} : { nodeAt: made.add.at }),
        before: made.before,
        after: made.after,
      };
    }
  }
  const kids = tree.children.get(id) ?? [];
  const model = nodeOf(doc, kids[0]) ?? nodeOf(doc, id);
  const last = kids[kids.length - 1];
  const modelLine =
    (last === undefined ? undefined : tree.line.get(last)) ?? tree.line.get(id);
  const node: ConnectedNodePlan['node'] = {
    ...nodeLike(model),
    id: plain.node.id,
    x: plain.node.x,
    y: plain.node.y,
    ...(plain.node.group === undefined ? {} : { group: plain.node.group }),
  };
  delete node.label;
  inRegionOf(doc, id, node);
  const edge = {
    ...lineLike(modelLine, ctx, id),
    id: plain.edge?.id ?? ctx.newId('edge'),
  };
  const out: ConnectedNodePlan = { from: id, node, edge };
  const here = placeOf(doc, boxes, id);
  const only = kids.length === 1 ? (kids[0] as Id) : undefined;
  const onlyAt = placeOf(doc, boxes, only);
  if (only !== undefined && onlyAt && here && chained(tree)) {
    const below = [only, ...descendantsOf(tree, only)].filter(
      d => nodeOf(doc, d)?.x !== undefined
    );
    const line = tree.line.get(only) as DiagramEdge;
    if (!below.some(d => isLocked(ctx, d)) && !isLocked(ctx, line.id)) {
      node.x = Math.round(onlyAt.x);
      node.y = Math.round(onlyAt.y);
      out.before = [{ op: 'move', ids: below, by: minus(onlyAt, here) }];
      out.edgeAt = doc.edges.indexOf(line);
      out.after = [{ op: 'update', id: line.id, set: { from: node.id } }];
      out.nodeAt = nodeIndexAfter(doc, id);
      return out;
    }
  }
  const parentAt = placeOf(doc, boxes, tree.parent.get(id));
  if (here && parentAt && kids.length === 0) {
    // As far again along the side's way as the node stands from its
    // parent that way.
    const way = SIDE_WAY[side];
    const step = minus(here, parentAt);
    const far = step.x * way.x + step.y * way.y;
    if (far > 0) {
      node.x = Math.round(here.x + far * way.x);
      node.y = Math.round(here.y + far * way.y);
    }
  }
  out.nodeAt = nodeIndexAfter(doc, last ?? id);
  if (last !== undefined) {
    const lastLine = tree.line.get(last);
    if (lastLine) out.edgeAt = doc.edges.indexOf(lastLine) + 1;
  }
  return out;
}
