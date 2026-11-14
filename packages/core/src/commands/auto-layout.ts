/* Laying a diagram out again, all of it or the selection. Laying out needs
   the layout engine, which a command cannot run: it is asynchronous and
   lives behind `@drawsmith/core/layout`. So `autoLayoutRequest` says what to lay
   out, the caller lays it out, and `autoLayout` or `autoLayoutSelection` writes the
   places it found as one change. The editing session does all three.

   Locked nodes, and the members of locked frames, keep their places. */

import { backdropIds } from '../model/backdrop';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Direction,
  Id,
  Point,
} from '../model/types';
import type { Op } from '../ops/types';
import type { TargetArgs } from './elements';
import { ancestors, isLocked, lookup, targets, withDescendants } from './model';
import { allows } from './policy';
import type { Command, CommandContext, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** Arguments of `autoLayout`. */
export interface AutoLayoutArgs {
  /** The direction to lay out in. With `autoLayout` the document's direction is
   *  set too, so later layouts agree; `autoLayoutSelection` leaves it. Absent:
   *  the document's. */
  direction?: Direction;
  /** Where layout put each node laid out, as the top-left corner of its
   *  box. Rounded to whole units when written. Absent: nothing to do. */
  places?: Readonly<Record<Id, Point>>;
}

/** Arguments of `autoLayoutSelection`. */
export interface AutoLayoutSelectionArgs extends AutoLayoutArgs, TargetArgs {}

/** What to lay out for an auto layout.
 *  @internal */
export interface AutoLayoutRequest {
  /** The document to lay out, in the direction asked. For the whole
   *  diagram: the document with the positions of the nodes laid out taken
   *  away, with the bends of their edges and the bounds of the frames
   *  round them, so pinned nodes keep theirs. For a selection: only the
   *  nodes laid out, the edges among them and the frames that hold
   *  nothing else. */
  doc: DiagramDoc;
  /** The nodes laid out, in document order. */
  nodes: Id[];
  /** The nodes that keep their places, in document order: backdrops,
   *  locked nodes and the members of locked frames. Empty for a
   *  selection, whose pinned nodes are simply left out. */
  pinned: Id[];
}

/** Nodes that keep their places: backdrops, and nodes locked or inside a
 *  locked frame. */
function pinnedSet(ctx: CommandContext): Set<Id> {
  const out = new Set<Id>();
  const backdrops = backdropIds(ctx.doc);
  for (const n of ctx.doc.nodes)
    if (
      backdrops.has(n.id) ||
      isLocked(ctx, n.id) ||
      ancestors(ctx.doc, n.id).some(g => isLocked(ctx, g))
    )
      out.add(n.id);
  return out;
}

interface Scope {
  /** The nodes laid out. */
  nodes: Set<Id>;
  pinned: Set<Id>;
  /** The frames whose bounds go, so they fit what they hold again: for
   *  the whole diagram, every frame holding a node that is not pinned; for
   *  a selection, the frames that hold only what is laid out. */
  frames: Set<Id>;
}

/** What an auto layout of everything, or of `ids` (the selection when absent),
 *  lays out. */
function scopeOf(
  ctx: CommandContext,
  whole: boolean,
  ids?: readonly Id[]
): Scope {
  const pinned = pinnedSet(ctx);
  const nodes = new Set<Id>();
  const reach = whole
    ? null
    : new Set(withDescendants(ctx.doc, targets(ctx, ids)));
  for (const n of ctx.doc.nodes)
    if (!n.hidden && !pinned.has(n.id) && (!reach || reach.has(n.id)))
      nodes.add(n.id);
  const frames = new Set<Id>();
  for (const g of ctx.doc.groups ?? []) {
    if (isLocked(ctx, g.id) || (reach && !reach.has(g.id))) continue;
    const held = withDescendants(ctx.doc, [g.id]).filter(
      id => lookup(ctx.doc, id)?.kind === 'node'
    );
    // For the whole diagram, a frame is fitted again unless everything in
    // it keeps its place: the keeper grows it round what it places, and a
    // drawing from the document must show it as the keeper did. For a
    // selection, only frames that hold nothing else come along.
    if (
      held.length > 0 &&
      (whole
        ? !held.every(id => pinned.has(id))
        : held.every(id => nodes.has(id) || lookup(ctx.doc, id)?.el.hidden))
    )
      frames.add(g.id);
  }
  return { nodes, pinned, frames };
}

function withoutBounds(g: DiagramGroup): DiagramGroup {
  const { x: _x, y: _y, w: _w, h: _h, ...rest } = g;
  return rest;
}

function withoutBends(e: DiagramEdge): DiagramEdge {
  const { waypoints: _w, ...rest } = e;
  return rest;
}

/**
 * What to lay out for an auto layout of the whole diagram (`whole`) or the selection
 * (`ids`, else the selection), in `direction` (else the document's).
 * Null when there is nothing to lay out: no node free to move, or fewer
 * than two in a selection, or a policy that keeps things from moving.
 * @internal
 */
export function autoLayoutRequest(
  ctx: CommandContext,
  whole: boolean,
  args: AutoLayoutSelectionArgs = {}
): AutoLayoutRequest | null {
  if (!allows(ctx, 'move')) return null;
  const { doc } = ctx;
  const s = scopeOf(ctx, whole, args.ids);
  if (s.nodes.size < (whole ? 1 : 2)) return null;
  const direction = args.direction ?? doc.direction;
  const laid = doc.nodes.filter(n => s.nodes.has(n.id)).map(n => n.id);
  const loose = (e: DiagramEdge) => s.nodes.has(e.from) || s.nodes.has(e.to);
  if (whole) {
    const out: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map(n => {
        if (!s.nodes.has(n.id)) return n;
        const { x: _x, y: _y, ...rest } = n;
        return rest;
      }),
      edges: doc.edges.map(e =>
        e.waypoints && loose(e) ? withoutBends(e) : e
      ),
      ...(doc.groups
        ? {
            groups: doc.groups.map(g =>
              s.frames.has(g.id) ? withoutBounds(g) : g
            ),
          }
        : {}),
    };
    if (direction) out.direction = direction;
    return {
      doc: out,
      nodes: laid,
      pinned: doc.nodes.filter(n => s.pinned.has(n.id)).map(n => n.id),
    };
  }
  // A selection on its own: the frames that hold only what is laid out
  // come along, each node and frame in the nearest of them round it.
  const nearest = (id: Id): Id | undefined =>
    ancestors(doc, id).find(a => s.frames.has(a));
  const nodes: DiagramNode[] = [];
  for (const n of doc.nodes) {
    if (!s.nodes.has(n.id)) continue;
    const { x: _x, y: _y, group: _g, lifeline: _l, ...rest } = n;
    const group = nearest(n.id);
    nodes.push(group === undefined ? rest : { ...rest, group });
  }
  const groups: DiagramGroup[] = [];
  for (const g of doc.groups ?? []) {
    if (!s.frames.has(g.id)) continue;
    const { group: _p, ...rest } = withoutBounds(g);
    const parent = nearest(g.id);
    groups.push(parent === undefined ? rest : { ...rest, group: parent });
  }
  const out: DiagramDoc = {
    version: 1,
    nodes,
    edges: doc.edges
      .filter(e => s.nodes.has(e.from) && s.nodes.has(e.to))
      .map(withoutBends),
  };
  if (groups.length > 0) out.groups = groups;
  if (doc.kind) out.kind = doc.kind;
  if (doc.layout) out.layout = doc.layout;
  if (direction) out.direction = direction;
  return { doc: out, nodes: laid, pinned: [] };
}

/** The ops that put the nodes laid out at their places, give their edges
 *  back to the router and fit their frames again. */
function write(
  ctx: CommandContext,
  s: Scope,
  places: Readonly<Record<Id, Point>> | undefined
): Op[] {
  if (!places) return [];
  const ops: Op[] = [];
  for (const n of ctx.doc.nodes) {
    const p = s.nodes.has(n.id) ? places[n.id] : undefined;
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    if (n.x !== x || n.y !== y)
      ops.push({ op: 'update', id: n.id, set: { x, y } });
  }
  // Bends belong to where an edge's ends were.
  for (const e of ctx.doc.edges)
    if (
      e.waypoints &&
      !isLocked(ctx, e.id) &&
      (s.nodes.has(e.from) || s.nodes.has(e.to))
    )
      ops.push({ op: 'update', id: e.id, unset: ['waypoints'] });
  for (const g of ctx.doc.groups ?? [])
    if (s.frames.has(g.id) && g.x !== undefined)
      ops.push({ op: 'update', id: g.id, unset: ['x', 'y', 'w', 'h'] });
  return ops;
}

/**
 * Lays the whole diagram out again: puts every node that is not pinned
 * (locked, or in a locked frame) at the place `places` gives it, clears
 * the bends of their edges and the bounds of frames round them, and with
 * `direction` sets the document's direction. `places` comes from laying
 * out `autoLayoutRequest(ctx, true, args).doc`; without it there is nothing to
 * do.
 */
export const autoLayout: Command<AutoLayoutArgs> = (ctx, args) => {
  if (!args.places) return NOTHING;
  const ops = write(ctx, scopeOf(ctx, true), args.places);
  const direction = args.direction;
  if (direction && (ctx.doc.direction ?? 'TB') !== direction)
    ops.push(
      direction === 'TB'
        ? { op: 'document', unset: ['direction'] }
        : { op: 'document', set: { direction } }
    );
  return { ops };
};

/**
 * Lays the selection (or `ids`) out again on its own: puts each of its
 * nodes that is not pinned at the place `places` gives it, clears the
 * bends of edges at them and the bounds of frames that hold only them.
 * Nothing else moves. `places` comes from laying out
 * `autoLayoutRequest(ctx, false, args).doc` and moving the result to where the
 * selection was; without it there is nothing to do.
 */
export const autoLayoutSelection: Command<AutoLayoutSelectionArgs> = (
  ctx,
  args
) =>
  args.places
    ? { ops: write(ctx, scopeOf(ctx, false, args.ids), args.places) }
    : NOTHING;
