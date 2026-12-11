/* The library's own mind map, as a kind: the object a host could have
   written. Its layout is the built-in `radial`, its commands are the
   built-in tree commands, named in its keys and handles, and the rest
   (its look, how a topic is dragged under another, where a new topic
   lands, the order it is read in, where an arrow goes, its plus
   handles) is said here through what any kind says. */

import type { Rect } from '../../geometry/types';
import { nearestTo } from '../../kind-kit/places';
import { rolesIn, type TreeRole, treeOf } from '../../kind-kit/tree';
import type { DiagramDoc, DiagramNode, Id, Point } from '../../model/types';
import type { KindLookContext } from '../../svg/measure/kind-look';
import { defineKind, type Kind } from '../kind';
import type { KindHandle, KindLook, KindThing } from '../look';
import type { KindContext, KindDrawn, Landing, Move, Way } from '../moves';
import type { OwnKindTypes } from './types';

/** How a topic looks where it hangs: the root bolder and larger, a
 *  first-level topic a pill filled with its colour, a leaf its text on a
 *  line, any other topic a rounded box. A topic that names a shape keeps
 *  it, and the theme's `mindmap` says which of these are drawn. */
function look(node: DiagramNode, ctx: KindLookContext): KindLook {
  const t = ctx.theme.mindmap;
  // Read once for the whole map.
  if (!ctx.memo.roles) ctx.memo.roles = rolesIn(treeOf(ctx.doc));
  const role = (ctx.memo.roles as Map<Id, TreeRole>).get(node.id);
  if (node.compartments !== undefined) return {};
  if (role === undefined || role === 'root')
    return {
      shape: node.shape ?? 'round',
      style: {
        fontSize: t.rootFontSize,
        fontWeight: t.rootFontWeight,
        strokeWidth: t.rootStrokeWidth,
      },
    };
  if (node.shape !== undefined) return {};
  if (role === 'branch' && t.pills) {
    const pad = ctx.theme.node.padding;
    return {
      shape: 'stadium',
      fill: 'solid',
      style: {
        padding: { t: pad, b: pad, l: pad + t.pillPadX, r: pad + t.pillPadX },
      },
    };
  }
  if (role === 'leaf' && t.underline)
    return { shape: 'round', underline: true };
  return { shape: 'round' };
}

/** How far past a topic's far side the line for its first child goes. */
const REACH = 32;
/** The gap between the line under the last child and that child. */
const BELOW = 6;

/**
 * A topic dragged under another, with what is under it: over the gap
 * between two siblings it lands between them, and over a topic after
 * that topic's last child. Over nothing, or over its own branch, a drop
 * changes nothing. With Alt held a copy lands and the topic stays, so
 * the topic still counts among its siblings and its own branch may take
 * the copy.
 */
const topic: Move = {
  // A locked topic is not dragged, and the move rewrites a line.
  of: (el, ctx) => ctx.node(el.id) !== undefined && !ctx.locked(el.id),
  needs: ['connect'],
  copies: true,
  land(ctx, ids, pointer) {
    const id = ids[0] as Id;
    const copy = pointer.copy === true;
    const boxes = ctx.start.boxes;
    const tree = treeOf(ctx.start.doc, boxes);
    const branch = new Set<Id>([id]);
    const queue = [id];
    for (let i = 0; i < queue.length; i++)
      for (const c of tree.children.get(queue[i] as Id) ?? [])
        if (!branch.has(c)) {
          branch.add(c);
          queue.push(c);
        }
    const others = (all: readonly Id[]) =>
      copy ? [...all] : all.filter(c => c !== id);
    const mine = (other: Id) => !copy && branch.has(other);
    const at = pointer.at;
    const land = (
      under: Id,
      turn: number,
      from: Point,
      to: Point
    ): Landing => ({
      run: { command: 'moveUnder', args: { id, under, at: turn } },
      into: under,
      line: { from, to },
    });
    for (const [under, all] of tree.children) {
      if (mine(under)) continue;
      const kids = others(all);
      for (let i = 0; i + 1 < kids.length; i++) {
        const a = boxes.get(kids[i] as Id);
        const b = boxes.get(kids[i + 1] as Id);
        if (!a || !b) continue;
        const [top, bottom] = a.y <= b.y ? [a, b] : [b, a];
        const x0 = Math.min(a.x, b.x);
        const x1 = Math.max(a.x + a.w, b.x + b.w);
        const y0 = top.y + top.h;
        const y1 = bottom.y;
        if (x0 > x1 || y0 > y1) continue;
        if (at.x < x0 || at.x > x1 || at.y < y0 || at.y > y1) continue;
        const y = (y0 + y1) / 2;
        return land(under, i + 1, { x: x0, y }, { x: x1, y });
      }
    }
    const under = ctx.hit(at);
    const box = under === undefined ? undefined : boxes.get(under);
    if (under === undefined || !box || !ctx.node(under) || mine(under))
      return null;
    const kids = others(tree.children.get(under) ?? []);
    const last = kids.length
      ? boxes.get(kids[kids.length - 1] as Id)
      : undefined;
    if (last) {
      const y = last.y + last.h + BELOW;
      return land(
        under,
        kids.length,
        { x: last.x, y },
        { x: last.x + last.w, y }
      );
    }
    // No children yet: a line out of its far side, away from its parent.
    const up = tree.parent.get(under);
    const pb = up === undefined ? undefined : boxes.get(up);
    const right = !pb || box.x + box.w / 2 >= pb.x + pb.w / 2;
    const x = right ? box.x + box.w : box.x;
    const y = box.y + box.h / 2;
    return land(under, 0, { x, y }, { x: right ? x + REACH : x - REACH, y });
  },
};

/** A node put down in a map becomes a child of the topic it is on or
 *  nearest, the line Tab makes, and the first topic of an empty map. In
 *  a map that is a region with no topic yet it is added as a member. */
function add(
  ctx: KindContext,
  node: { readonly [field: string]: unknown },
  pointer: { readonly at: Point }
): Landing | null {
  const nearest = nearestTo(ctx.boxes, pointer.at, id => {
    const n = ctx.node(id);
    return n !== undefined && !n.hidden;
  });
  if (nearest === undefined && ctx.region !== null) return null;
  return {
    run: {
      command: 'addChild',
      args: { ...(nearest !== undefined ? { id: nearest } : {}), node },
    },
  };
}

/** The tree from each root: a topic, then each line out of it just
 *  before the topic it leads to, and what is under that. What is hidden,
 *  as under a folded topic, is left out. */
function order(doc: DiagramDoc): Id[] {
  const shown: Id[] = [];
  const known = new Set<Id>();
  for (const g of doc.groups ?? []) known.add(g.id);
  for (const n of doc.nodes)
    if (!n.hidden) {
      shown.push(n.id);
      known.add(n.id);
    }
  const leaving = new Map<Id, { id: Id; to: Id }[]>();
  const pointed = new Set<Id>();
  for (const e of doc.edges) {
    if (e.hidden || !known.has(e.from) || !known.has(e.to)) continue;
    leaving.set(e.from, [...(leaving.get(e.from) ?? []), e]);
    if (e.from !== e.to) pointed.add(e.to);
  }
  const out: Id[] = [];
  const seen = new Set<Id>();
  const visit = (id: Id): void => {
    if (seen.has(id)) return;
    seen.add(id);
    out.push(id);
    for (const e of leaving.get(id) ?? [])
      if (!seen.has(e.to)) {
        out.push(e.id);
        visit(e.to);
      }
  };
  for (const id of shown) if (!pointed.has(id)) visit(id);
  for (const id of shown) visit(id);
  return out;
}

const WAYS: Readonly<Record<Way, readonly [number, number]>> = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1],
};

/** Where an arrow goes by the tree as drawn: away from the parent to
 *  the child drawn nearest level with the topic, towards the parent to
 *  the parent, and up or down to the nearest sibling drawn that way on
 *  the same side. Undefined when the tree has nowhere that way. */
function walk(ctx: KindDrawn, here: Id, way: Way): Id | undefined {
  const kids = new Map<Id, Id[]>();
  const up = new Map<Id, Id>();
  for (const e of ctx.doc.edges) {
    if (!ctx.lines.has(e.id) || e.from === e.to || !ctx.boxes.has(e.to))
      continue;
    if (up.has(e.to) || !ctx.boxes.has(e.from)) continue;
    up.set(e.to, e.from);
    kids.set(e.from, [...(kids.get(e.from) ?? []), e.to]);
  }
  const parent = up.get(here);
  const a = ctx.boxes.get(here);
  if (!a) return undefined;
  const cx = (r: Rect) => r.x + r.w / 2;
  const cy = (r: Rect) => r.y + r.h / 2;
  const pb = parent === undefined ? undefined : ctx.boxes.get(parent);
  const nearest = (ids: readonly Id[], keep: (b: Rect) => boolean) => {
    let best: Id | undefined;
    let d = Number.POSITIVE_INFINITY;
    for (const id of ids) {
      const b = ctx.boxes.get(id);
      if (!b || !keep(b)) continue;
      // The nearest level with it; of two as near, the first in order.
      const dist = Math.abs(cy(b) - cy(a));
      if (dist < d - 0.5) {
        d = dist;
        best = id;
      }
    }
    return best;
  };
  const [wx, wy] = WAYS[way];
  if (wx !== 0) {
    if (pb && Math.sign(cx(pb) - cx(a)) === wx) return parent;
    return nearest(kids.get(here) ?? [], b => Math.sign(cx(b) - cx(a)) === wx);
  }
  if (parent === undefined || !pb) return undefined;
  const side = Math.sign(cx(a) - cx(pb));
  const sibs = (kids.get(parent) ?? []).filter(id => id !== here);
  return nearest(
    sibs,
    b => Math.sign(cx(b) - cx(pb)) === side && (cy(b) - cy(a)) * wy > 0
  );
}

/** How far from a topic's edge the middle of a plus stands, in screen
 *  pixels. */
const PLUS_OFF = 18;

/**
 * Two plus handles by the topic that is selected alone: one on the side
 * its children grow, which adds a child, and one below, which adds the
 * next sibling. The root has only the first. Each runs the command its
 * key runs (Tab and Enter).
 */
function handles(ctx: KindContext, thing: KindThing): KindHandle[] {
  if (!thing.selected || ctx.selection.length !== 1) return [];
  if (!ctx.node(thing.id)) return [];
  const tree = treeOf(ctx.doc, ctx.boxes);
  let root = thing.id;
  for (
    let up = tree.parent.get(root);
    up !== undefined;
    up = tree.parent.get(root)
  )
    root = up;
  const { box } = thing;
  const isRoot = root === thing.id;
  const rootBox = ctx.boxes.get(root);
  // Children grow away from the root: on the side of it the topic is
  // drawn, and for the root itself the side a map is read towards.
  const left =
    !isRoot && rootBox
      ? box.x + box.w / 2 < rootBox.x + rootBox.w / 2
      : ctx.direction === 'RL';
  const out: KindHandle[] = [
    {
      name: 'addChild',
      at: { x: left ? box.x : box.x + box.w, y: box.y + box.h / 2 },
      offset: { x: left ? -PLUS_OFF : PLUS_OFF, y: 0 },
      run: 'addChild',
    },
  ];
  if (!isRoot)
    out.push({
      name: 'addSibling',
      at: { x: box.x + box.w / 2, y: box.y + box.h },
      offset: { x: 0, y: PLUS_OFF },
      run: 'addSibling',
    });
  return out;
}

/**
 * The library's mind map as a kind. An editor edits mind maps by it
 * unless the host gives a kind of the same name, `mindmap`, in `kinds`:
 * start one from this (`defineKind({ extends: mindMap, name: 'mindmap',
 * ... })`) to
 * change a key, a move, a handle, a word, where a new topic lands, the
 * order it is read in or where an arrow goes, and keep the rest. Its
 * plus handles are shown when the host gives it, or one started from
 * it, in `kinds`. How a mind map is laid out and drawn stays the
 * library's under that name, so a saved mind map draws the same with no
 * kind given: a kind of the host's own name (`custom:<name>`) started
 * from this one is laid out and drawn by what it says.
 */
export const mindMap: Kind<OwnKindTypes> = defineKind<OwnKindTypes>({
  name: 'mindmap',
  label: 'Mind map',
  words: {
    keysHelp:
      'Mind map. Tab adds a child, Enter a sibling, Space folds a branch. To leave the map, press Escape, then Tab.',
  },
  layout: 'radial',
  lines: 'branches',
  look,
  editing: {
    byPosition: false,
    bends: false,
    ends: false,
    moves: { topic },
    add,
    order,
    walk,
  },
  keys: {
    Tab: 'addChild',
    Enter: 'addSibling',
    'Shift+Tab': 'outdent',
    'Alt+ArrowUp': { command: 'moveSibling', args: { dir: 'before' } },
    'Alt+ArrowDown': { command: 'moveSibling', args: { dir: 'after' } },
    Space: 'setCollapsed',
    ArrowLeft: { walk: 'left', repeat: true },
    ArrowRight: { walk: 'right', repeat: true },
    ArrowUp: { walk: 'up', repeat: true },
    ArrowDown: { walk: 'down', repeat: true },
  },
  handles,
});
