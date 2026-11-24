/* Commands that edit a tree document as a tree: a mind map, or a document
   laid out as a tree. A node's children are the nodes its lines lead to,
   in the order of those lines in the document, which is the order the
   radial and tree layouts draw them in; so adding, indenting, outdenting
   and reordering are changes to which node a line starts at and where the
   line stands in `edges`. The tree is read as `docTree` reads it, and no
   command makes a cycle or gives a node a second parent; lines that are
   not branches of the tree (a second parent, a cycle) are left alone. */

import type { Rect } from '../geometry/types';
import { docTree, isRadialDoc, isTreeDoc } from '../model/tree-doc';
import type { DiagramDoc, DiagramEdge, DiagramNode, Id } from '../model/types';
import type { EdgeContent, NodeContent, Op } from '../ops/types';
import type { DrawnBoxesArgs } from './boxes';
import { isLocked, lookup } from './model';
import type { Command, CommandContext, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** The node a tree command acts on: `id`, else the one selected node; in a
 *  tree document only. */
function subject(ctx: CommandContext, id: Id | undefined): Id | undefined {
  if (!isTreeDoc(ctx.doc, ctx)) return undefined;
  const at = id ?? (ctx.selection.length === 1 ? ctx.selection[0] : undefined);
  return at !== undefined && lookup(ctx.doc, at)?.kind === 'node'
    ? at
    : undefined;
}

/** The fields a new branch copies from the line beside it, so a map
 *  drawn with plain lines, or an org chart with its own style, stays so. */
function lineLike(model: DiagramEdge | undefined, ctx: CommandContext) {
  const out: Omit<EdgeContent, 'from' | 'to'> = {};
  if (!model) {
    // A mind map's branches have no arrowheads.
    if (isRadialDoc(ctx.doc, ctx)) out.toHead = 'none';
    return out;
  }
  for (const k of [
    'fromHead',
    'toHead',
    'routing',
    'dash',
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
export interface AddChildArgs {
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
    if (!isTreeDoc(doc, ctx) || doc.nodes.length > 0 || args.id !== undefined)
      return NOTHING;
    const node: NodeContent = { label: '', ...args.node };
    node.id ??= ctx.newId('node');
    return { ops: [{ op: 'add', node }], select: [node.id] };
  }
  const tree = docTree(doc);
  const kids = tree.children.get(parent) ?? [];
  const last = kids[kids.length - 1];
  const lastLine = last === undefined ? undefined : tree.line.get(last);
  const node: NodeContent = {
    ...nodeLike(
      nodeOf(doc, kids[0]) ??
        (isRadialDoc(doc, ctx) ? undefined : nodeOf(doc, parent))
    ),
    ...args.node,
  };
  node.id ??= ctx.newId('node');
  const edge = {
    ...lineLike(
      lastLine ?? (tree.line.get(parent) as DiagramEdge | undefined),
      ctx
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
 * selects it. A root has no siblings: a sibling of a root is a child of
 * it, as mind-mapping tools add one. One undo step.
 */
export const addSibling: Command<AddChildArgs> = (ctx, args) => {
  const doc = ctx.doc;
  const id = subject(ctx, args.id);
  if (id === undefined) return NOTHING;
  const tree = docTree(doc);
  const parent = tree.parent.get(id);
  if (parent === undefined) return addChild(ctx, { id, node: args.node });
  const line = tree.line.get(id) as DiagramEdge;
  const node: NodeContent = { ...nodeLike(nodeOf(doc, id)), ...args.node };
  node.id ??= ctx.newId('node');
  // After the last of `id`'s own subtree in `nodes` would read better, but
  // only line order says where a sibling goes; the node follows `id`.
  return {
    ops: [
      { op: 'add', node, at: nodeIndexAfter(doc, id) },
      {
        op: 'connect',
        from: parent,
        to: node.id,
        edge: { ...lineLike(line, ctx), id: ctx.newId('edge') },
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
): { id: Id; tree: ReturnType<typeof docTree> } | undefined {
  const at = subject(ctx, id);
  if (at === undefined || isLocked(ctx, at)) return undefined;
  return { id: at, tree: docTree(ctx.doc) };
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
 * roots, one place among the roots. One undo step.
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
  if (parent === undefined) {
    const to = ctx.doc.nodes.findIndex(n => n.id === other);
    return { ops: [{ op: 'reorder', id: m.id, to }], select: [m.id] };
  }
  const line = m.tree.line.get(m.id) as DiagramEdge;
  const there = m.tree.line.get(other) as DiagramEdge;
  const to = ctx.doc.edges.indexOf(there);
  return { ops: [{ op: 'reorder', id: line.id, to }], select: [m.id] };
};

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
  if (!isTreeDoc(doc, ctx) || isLocked(ctx, id)) return NOTHING;
  if (!nodeOf(doc, id) || !nodeOf(doc, under) || id === under) return NOTHING;
  const tree = docTree(doc);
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
          edge: { ...lineLike(near, ctx), id: edgeId as Id },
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
