/* Laying a diagram out again, all of it or the selection. Laying out needs
   the layout engine, which a command cannot run: it is asynchronous and
   lives behind `@drawsmith/core/layout`. So `autoLayoutRequest` says what to lay
   out, the caller lays it out, and `autoLayout` or `autoLayoutSelection` writes the
   places it found as one change. The editing session does all three.

   Locked nodes, and the members of locked frames, keep their places, and
   merged line ends keep theirs.

   In a sequence diagram, whose places are its layout's, laying out again
   gives back the spacing a person gave: the `room` of its lifelines and
   messages, and its headers' `drop` and tails' `stem`. That needs no
   layout, so a request for a diagram that holds nothing else to place
   names no node, and the command is given no places. */

import { angleOf } from '../model/angle';
import { backdropIds } from '../model/backdrop';
import { placesByHand } from '../model/editing';
import { layoutOf } from '../model/layout-of';
import { isSeated, isStack } from '../model/stack';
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
import type { EdgeBuses } from '../routing/bus';
import { mergedPlaces } from '../routing/merged';
import type { TargetArgs } from './elements';
import { laneRefusal } from './lanes';
import { ancestors, isLocked, lookup, targets, withDescendants } from './model';
import { allows } from './policy';
import { sequenceOf } from './sequence';
import type { Command, CommandContext, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** Arguments of `autoLayout`. */
export interface AutoLayoutArgs {
  /** The direction to lay out in. With `autoLayout` the document's direction is
   *  set too, so later layouts agree; `autoLayoutSelection` leaves it. Absent:
   *  the document's. */
  direction?: Direction;
  /** Where layout put each node laid out, as the top-left corner of its
   *  box. Rounded to whole units when written. Absent: nothing to do.
   *  Empty, as for a request that names no node: only a sequence
   *  diagram's spacing is given back, and nothing else changes. */
  places?: Readonly<Record<Id, Point>>;
}

/** Arguments of `autoLayoutSelection`. */
export interface AutoLayoutSelectionArgs extends AutoLayoutArgs, TargetArgs {}

/** What to lay out for an auto layout.
 *  @internal */
export interface AutoLayoutRequest {
  /** The document to lay out, in the direction asked. For the whole
   *  diagram: the document with the positions of the nodes laid out taken
   *  away, with the bends and places of their lines and the bounds of the frames
   *  round them, so pinned nodes keep theirs. For a selection: only the
   *  nodes laid out, the edges among them without their bends and places,
   *  and the frames that hold nothing else. Locked lines keep theirs, and
   *  merged ends their places. */
  doc: DiagramDoc;
  /** The nodes laid out, in document order. Empty when all there is to
   *  do is give back a sequence diagram's spacing, which needs no layout:
   *  the command is then run with no places. */
  nodes: Id[];
  /** The nodes that keep their places, in document order: backdrops,
   *  locked nodes and the members of locked frames. Empty for a
   *  selection, whose pinned nodes are simply left out. */
  pinned: Id[];
}

/** Nodes that keep their places: backdrops, and nodes locked by their own
 *  lock or a group's (`isLocked`). */
function pinnedSet(ctx: CommandContext): Set<Id> {
  const out = new Set<Id>();
  const backdrops = backdropIds(ctx.doc);
  for (const n of ctx.doc.nodes)
    if (backdrops.has(n.id) || isLocked(ctx, n.id)) out.add(n.id);
  return out;
}

/** What a person may space by hand in a sequence diagram, by kind. */
const NODE_SPACING = ['room', 'drop', 'stem'] as const;

/** The ops that give back the spacing a person gave the lifelines and
 *  messages of sequence diagrams: all of them (`whole`), or those
 *  selected (`ids`, else the selection), a selected region standing for
 *  everything in it. Locked ones keep theirs. */
function spacingOps(
  ctx: CommandContext,
  whole: boolean,
  ids?: readonly Id[]
): Op[] {
  const { doc } = ctx;
  const picked = whole ? null : targets(ctx, ids);
  const reach = picked ? new Set(withDescendants(doc, picked)) : null;
  const inScope = (id: Id): boolean => {
    if (!reach || reach.has(id)) return true;
    const region = sequenceOf(doc, id, ctx.kinds)?.region;
    return region !== null && region !== undefined && reach.has(region);
  };
  const ops: Op[] = [];
  for (const n of doc.nodes) {
    if (n.shape !== 'lifeline') continue;
    const unset = NODE_SPACING.filter(k => n[k] !== undefined);
    if (unset.length === 0 || !inScope(n.id) || isLocked(ctx, n.id)) continue;
    if (!sequenceOf(doc, n.id, ctx.kinds)) continue;
    ops.push({ op: 'update', id: n.id, unset: [...unset] });
  }
  for (const e of doc.edges) {
    if (e.variant !== 'message' || e.room === undefined) continue;
    if (
      !inScope(e.id) ||
      isLocked(ctx, e.id) ||
      !sequenceOf(doc, e.id, ctx.kinds)
    )
      continue;
    ops.push({ op: 'update', id: e.id, unset: ['room'] });
  }
  return ops;
}

/** `doc` without the spacing `ops` give back. */
function unspaced(doc: DiagramDoc, ops: readonly Op[]): DiagramDoc {
  if (ops.length === 0) return doc;
  const gone = new Map<Id, readonly string[]>();
  for (const o of ops) if (o.op === 'update') gone.set(o.id, o.unset ?? []);
  const strip = <T extends { id: Id }>(el: T): T => {
    const keys = gone.get(el.id);
    if (!keys) return el;
    const out = { ...el } as Record<string, unknown>;
    for (const k of keys) delete out[k];
    return out as T;
  };
  return { ...doc, nodes: doc.nodes.map(strip), edges: doc.edges.map(strip) };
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

/** What Auto layout gives back on a line in its scope: its bends, its
 *  ends' places along their sides and its label's place. Sides and named
 *  ports stay, and so does the place of an end merged there with others
 *  (`keptPlaces`). */
const GIVEN_BACK: readonly (keyof DiagramEdge)[] = [
  'waypoints',
  'fromAt',
  'toAt',
  'labelAt',
  'labelOffset',
];

/** The line ends whose places Auto layout keeps, by line: those merged
 *  at a place on a side (`mergedPlaces`), where the layered layout draws
 *  the lines. A tree, a mind map and a host's layout draw their own and
 *  are given every place back. */
function keptPlaces(ctx: CommandContext): Map<Id, EdgeBuses> {
  return layoutOf(ctx.doc, ctx) === 'layered'
    ? mergedPlaces(ctx.doc)
    : new Map();
}

/** `e` without what Auto layout gives back, keeping the places of the
 *  ends `keep` names. */
function givenBack(e: DiagramEdge, keep?: EdgeBuses): DiagramEdge {
  const out: DiagramEdge = { ...e };
  for (const k of setOn(e, keep)) delete out[k];
  return out;
}

/** The keys of `e` that Auto layout gives back, keeping the places of the
 *  ends `keep` names. */
function setOn(e: DiagramEdge, keep?: EdgeBuses): (keyof DiagramEdge)[] {
  return GIVEN_BACK.filter(
    k =>
      e[k] !== undefined &&
      !(k === 'fromAt' && keep?.from !== undefined) &&
      !(k === 'toAt' && keep?.to !== undefined)
  );
}

/** The lines an auto layout gives back: for the whole diagram every line
 *  with an end laid out (one between two nodes that keep their places is
 *  not laid out again), for a selection the lines with both ends laid
 *  out; never a locked one. */
function inScope(
  ctx: CommandContext,
  s: Scope,
  whole: boolean
): (e: DiagramEdge) => boolean {
  return e =>
    !isLocked(ctx, e.id) &&
    (whole
      ? s.nodes.has(e.from) || s.nodes.has(e.to)
      : s.nodes.has(e.from) && s.nodes.has(e.to));
}

/**
 * What to lay out for an auto layout of the whole diagram (`whole`) or the selection
 * (`ids`, else the selection), in `direction` (else the document's).
 * Null when there is nothing to lay out: no node free to move, or fewer
 * than two in a selection, or a policy that keeps things from moving;
 * and where no node is placed by hand (`placesByHand`: the layout or a
 * stack places every node). Null too for a diagram with swimlanes, or a
 * selection that reaches one (`laneRefusal` says why), until a layout
 * for lanes exists.
 * @internal
 */
export function autoLayoutRequest(
  ctx: CommandContext,
  whole: boolean,
  args: AutoLayoutSelectionArgs = {}
): AutoLayoutRequest | null {
  if (!allows(ctx, 'move')) return null;
  if (refused(ctx, whole, args.ids)) return null;
  const spacing = spacingOps(ctx, whole, args.ids);
  const doc = unspaced(ctx.doc, spacing);
  const spacedOnly: AutoLayoutRequest | null =
    spacing.length > 0 ? { doc, nodes: [], pinned: [] } : null;
  if (!placesByHand(doc, ctx)) return spacedOnly;
  const s = scopeOf(ctx, whole, args.ids);
  let free = 0;
  for (const id of s.nodes) if (!isSeated(doc, id)) free++;
  if (free < (whole ? 1 : 2)) return spacedOnly;
  const direction = args.direction ?? doc.direction;
  const laid = doc.nodes.filter(n => s.nodes.has(n.id)).map(n => n.id);
  const given = inScope(ctx, s, whole);
  const kept = keptPlaces(ctx);
  if (whole) {
    const out: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map(n => {
        if (!s.nodes.has(n.id)) return n;
        const { x: _x, y: _y, ...rest } = n;
        return rest;
      }),
      edges: doc.edges.map(e =>
        given(e) && setOn(e, kept.get(e.id)).length > 0
          ? givenBack(e, kept.get(e.id))
          : e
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
      .map(e => (given(e) ? givenBack(e, kept.get(e.id)) : e)),
  };
  if (groups.length > 0) out.groups = groups;
  if (doc.kind) out.kind = doc.kind;
  if (doc.layout) out.layout = doc.layout;
  if (direction) out.direction = direction;
  return { doc: out, nodes: laid, pinned: [] };
}

/** Whether the swimlanes of the document keep it from being laid out
 *  (`laneRefusal`): the whole of it, or what the selection (or `ids`)
 *  reaches. */
function refused(
  ctx: CommandContext,
  whole: boolean,
  ids?: readonly Id[]
): boolean {
  return laneRefusal(ctx.doc, whole ? undefined : targets(ctx, ids)) !== null;
}

/* `n` to 0.01, as the places of turned nodes are kept. */
function round2(n: number): number {
  return Math.round(n * 100) / 100 + 0;
}

/** The ops that put the nodes laid out at their places, give the lines in
 *  scope back to the drawer and fit the frames again. */
function write(
  ctx: CommandContext,
  s: Scope,
  whole: boolean,
  places: Readonly<Record<Id, Point>> | undefined
): Op[] {
  if (!places) return [];
  const ops: Op[] = [];
  for (const n of ctx.doc.nodes) {
    // A seated member's place is its stack's or its region's.
    if (isSeated(ctx.doc, n.id)) continue;
    const p = s.nodes.has(n.id) ? places[n.id] : undefined;
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    // A turned node keeps a place off whole units, so it is never nudged
    // by half a unit; every other place is whole.
    const whole = angleOf(ctx.doc, n, ctx) === 0 ? Math.round : round2;
    const x = whole(p.x);
    const y = whole(p.y);
    if (n.x !== x || n.y !== y)
      ops.push({ op: 'update', id: n.id, set: { x, y } });
  }
  // A new layout over the lines: their bends and places belong to the
  // one before.
  const given = inScope(ctx, s, whole);
  const kept = keptPlaces(ctx);
  for (const e of ctx.doc.edges) {
    const unset = given(e) ? setOn(e, kept.get(e.id)) : [];
    if (unset.length > 0) ops.push({ op: 'update', id: e.id, unset });
  }
  for (const g of ctx.doc.groups ?? [])
    if (s.frames.has(g.id) && g.x !== undefined && !isStack(g))
      ops.push({ op: 'update', id: g.id, unset: ['x', 'y', 'w', 'h'] });
  return ops;
}

/**
 * Lays the whole diagram out again: puts every node that is not pinned
 * (locked, or in a locked frame) at the place `places` gives it, gives
 * back the spacing of every sequence diagram's lifelines and messages
 * that are not locked (`room`, `drop`, `stem`), gives back every line's
 * bends, places along its sides and label place (sides,
 * named ports, the places of merged ends and locked lines stay), clears the bounds of frames round
 * what moves, and with
 * `direction` sets the document's direction. `places` comes from laying
 * out `autoLayoutRequest(ctx, true, args).doc`; without it there is nothing to
 * do. A diagram with swimlanes is left as it is (`laneRefusal`), until a
 * layout for lanes exists.
 */
export const autoLayout: Command<AutoLayoutArgs> = (ctx, args) => {
  if (!args.places || refused(ctx, true)) return NOTHING;
  if (Object.keys(args.places).length === 0)
    return { ops: spacingOps(ctx, true) };
  const ops = write(ctx, scopeOf(ctx, true), true, args.places);
  ops.push(...spacingOps(ctx, true));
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
 * nodes that is not pinned at the place `places` gives it, gives back the
 * bends, places along sides (but those of merged ends) and label places
 * of the lines with both ends among them, gives back the spacing of the
 * sequence lifelines and messages among them (all of a selected
 * region's), and clears the bounds of frames that hold only them.
 * Nothing else moves. `places` comes from laying out
 * `autoLayoutRequest(ctx, false, args).doc` and moving the result to where the
 * selection was; without it there is nothing to do. A selection that
 * reaches a swimlane is left as it is (`laneRefusal`).
 */
export const autoLayoutSelection: Command<AutoLayoutSelectionArgs> = (
  ctx,
  args
) =>
  !args.places || refused(ctx, false, args.ids)
    ? NOTHING
    : Object.keys(args.places).length === 0
      ? { ops: spacingOps(ctx, false, args.ids) }
      : {
          ops: [
            ...write(ctx, scopeOf(ctx, false, args.ids), false, args.places),
            ...spacingOps(ctx, false, args.ids),
          ],
        };
