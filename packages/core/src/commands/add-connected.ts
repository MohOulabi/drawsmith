/* Adding a node beside another, connected to it, as draw.io's arrows on a
   hovered shape do: the way to build a flow a step at a time.

   Where the new node goes. It stands beyond the side it was asked for,
   its middle in line with the middle of the node it comes from, with the
   room the layered layout leaves there: between ranks along the flow,
   between the nodes of a rank across it (`layerSpacing`). When something
   is in the way it goes further along that one direction, by the layout
   keeper's rule for a free spot: a spot is taken when it comes within that
   room of another box, and the next spot to try is the one that just
   clears what took it. Only that direction is searched, so a run of the
   command makes a row or a column and never puts a node on top of
   another.

   Which frame it joins. The innermost frame round the node it comes from
   that holds the new node, or can grow to hold it without covering
   anything it does not hold: the keeper's rule for where frames may grow.
   A node placed at a point (a line dropped on empty canvas) joins the
   innermost frame under that point, as a dropped node does. A group that
   is not drawn round the node it comes from is joined whenever the frame
   round it is (or it is at the top and no frame is joined). */

import { layerSpacing } from '../layout/spacing';
import { backdropIds, isSequenceDoc } from '../model/backdrop';
import { layoutOf } from '../model/layout-of';
import type {
  DiagramDoc,
  DiagramNode,
  Id,
  Point,
  PortName,
  Side,
} from '../model/types';
import type { EdgeContent, NodeContent, Op } from '../ops/types';
import { kindEnds } from './elements';
import type { Box } from './geometry';
import { ancestors, childrenOf, isLocked, lookup } from './model';
import type { Command, CommandContext, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** The room between a frame and what it holds, for a frame that holds
 *  nothing drawn to measure it by. */
const FRAME_PAD = 24;

/** The side of a new node that faces the node it was added beside. */
const FACING: Record<Side, Side> = {
  top: 'bottom',
  right: 'left',
  bottom: 'top',
  left: 'right',
};

/** Arguments of `addConnectedNode`. */
export interface AddConnectedNodeArgs {
  /** The side of the node the new one goes beyond, and the side the line
   *  leaves by. */
  side: Side;
  /** The node to connect from. Absent: the one selected node. */
  id?: Id;
  /** The node to add. Absent: a copy of the node it connects from, with its
   *  shape, size and style and no text. */
  node?: Omit<NodeContent, 'x' | 'y' | 'group'>;
  /** Where the new node's middle goes, as when a line is dropped on empty
   *  canvas. Absent: beyond `side`, as the top of this file says. */
  at?: Point;
  /** The size to place a node by that has none of its own (the size it
   *  will be drawn at). Absent: the size of the node it connects from. */
  size?: { w: number; h: number };
  /** The point the line leaves by: a port the shape names. Absent: the
   *  middle of `side`. */
  fromPort?: PortName;
  /** The point the line arrives at. Absent: the middle of the new node's
   *  side that faces the node it comes from. */
  toPort?: PortName;
  /** Where nodes and frames are drawn, by id. Absent: the places and sizes
   *  the document gives them. */
  boxes?: Readonly<Record<Id, Box>>;
}

/** What `addConnectedNode` would add: the node with its place and frame,
 *  and the line to it. @internal */
export interface ConnectedNodePlan {
  /** The node it connects from. */
  from: Id;
  node: NodeContent & { id: Id; x: number; y: number };
  edge: Omit<EdgeContent, 'from' | 'to'> & { id: Id };
}

function boxOf(
  doc: DiagramDoc,
  boxes: AddConnectedNodeArgs['boxes'],
  id: Id
): Box | undefined {
  const given = boxes?.[id];
  if (given) return given;
  const found = lookup(doc, id);
  if (!found || found.kind === 'edge') return undefined;
  const { x, y, w, h } = found.el as DiagramNode;
  if (x === undefined || y === undefined || w === undefined || h === undefined)
    return undefined;
  return { x, y, w, h };
}

/** Whether `a` comes within `room` of `b`. */
function meets(a: Box, b: Box, room: number): boolean {
  return (
    a.x < b.x + b.w + room &&
    b.x < a.x + a.w + room &&
    a.y < b.y + b.h + room &&
    b.y < a.y + a.h + room
  );
}

function union(a: Box, b: Box): Box {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  };
}

/** Whether `id` is `group` or inside it. */
function within(doc: DiagramDoc, id: Id, group: Id): boolean {
  return id === group || ancestors(doc, id).includes(group);
}

/** Frame `f` drawn at `frame`, grown to hold `box` with the room it keeps
 *  round what it holds now. */
function grownFrame(
  doc: DiagramDoc,
  boxes: AddConnectedNodeArgs['boxes'],
  f: Id,
  frame: Box,
  box: Box
): Box {
  let held: Box | undefined;
  for (const id of childrenOf(doc, f)) {
    const b = boxOf(doc, boxes, id);
    if (b) held = held ? union(held, b) : b;
  }
  const top = held ? held.y - frame.y : FRAME_PAD;
  const right = held ? frame.x + frame.w - (held.x + held.w) : FRAME_PAD;
  const bottom = held ? frame.y + frame.h - (held.y + held.h) : FRAME_PAD;
  const left = held ? held.x - frame.x : FRAME_PAD;
  return union(frame, {
    x: box.x - left,
    y: box.y - top,
    w: box.w + left + right,
    h: box.h + top + bottom,
  });
}

/** The group the new node joins with its box at `box`: see the top of this
 *  file. With `at`, the innermost drawn frame under that point, as a
 *  dropped node joins one; else the innermost frame round `from` that holds
 *  the box or can grow to hold it without covering anything it does not
 *  hold. Either way the groups that are not drawn between `from` and that
 *  frame are joined too, the innermost of them taking the node. */
function joinedGroup(
  doc: DiagramDoc,
  boxes: AddConnectedNodeArgs['boxes'],
  from: Id,
  box: Box,
  at?: Point
): Id | undefined {
  const chain = ancestors(doc, from);
  const drawn = (g: Id): boolean => {
    const found = lookup(doc, g);
    return found?.kind === 'group' && found.el.frame !== false;
  };
  let frame: Id | undefined;
  if (at) {
    let area = Number.POSITIVE_INFINITY;
    for (const g of doc.groups ?? []) {
      const b = boxOf(doc, boxes, g.id);
      if (!b || g.frame === false || g.hidden || g.collapsed) continue;
      const inside =
        at.x >= b.x && at.x <= b.x + b.w && at.y >= b.y && at.y <= b.y + b.h;
      if (inside && b.w * b.h < area) {
        frame = g.id;
        area = b.w * b.h;
      }
    }
  } else
    for (const g of chain) {
      if (!drawn(g)) continue;
      const b = boxOf(doc, boxes, g);
      if (!b) continue;
      const grown = grownFrame(doc, boxes, g, b, box);
      const covers = (id: Id, other: Box): boolean =>
        !within(doc, id, g) &&
        !chain.slice(chain.indexOf(g) + 1).includes(id) &&
        meets(grown, other, 0) &&
        !meets(b, other, 0);
      const blocked =
        doc.nodes.some(n => {
          const o = !n.hidden && boxOf(doc, boxes, n.id);
          return o ? covers(n.id, o) : false;
        }) ||
        (doc.groups ?? []).some(o => {
          const ob = o.frame !== false && !o.hidden && boxOf(doc, boxes, o.id);
          return ob ? covers(o.id, ob) : false;
        });
      if (!blocked) {
        frame = g;
        break;
      }
    }
  // The groups that are not drawn between `from` and its first frame sit
  // in that frame (or at the top): joined when that is where it goes.
  const first = chain.findIndex(drawn);
  const outer = first === -1 ? undefined : chain[first];
  const joined =
    first !== 0 && chain.length > 0 && outer === frame ? chain[0] : frame;
  return joined;
}

/**
 * Where `addConnectedNode` would put its node and the line to it, or null
 * when it would add nothing: no single source, a source that is locked,
 * hidden or not drawn, or a sequence diagram or a mind map, whose places
 * are layout's. The policy's switches and `canConnect` are not asked.
 * @internal
 */
export function connectedNodePlan(
  ctx: CommandContext,
  args: AddConnectedNodeArgs
): ConnectedNodePlan | null {
  const doc = ctx.doc;
  const id =
    args.id ?? (ctx.selection.length === 1 ? ctx.selection[0] : undefined);
  if (id === undefined || !FACING[args.side]) return null;
  const found = lookup(doc, id);
  if (found?.kind !== 'node' || found.el.hidden || isLocked(ctx, id))
    return null;
  if (isSequenceDoc(doc) || layoutOf(doc) === 'radial') return null;
  const source = boxOf(doc, args.boxes, id);
  if (!source) return null;
  const src = found.el;
  const content: Omit<NodeContent, 'x' | 'y' | 'group'> = args.node ?? {
    ...(src.shape === undefined ? {} : { shape: src.shape }),
    w: source.w,
    h: source.h,
    ...(src.style === undefined ? {} : { style: src.style }),
  };
  const w = content.w ?? args.size?.w ?? source.w;
  const h = content.h ?? args.size?.h ?? source.h;
  const side = args.side;
  const across = side === 'left' || side === 'right';
  const flow = doc.direction ?? 'TB';
  const along = across === (flow === 'LR' || flow === 'RL');
  const spacing = layerSpacing(doc.kind);
  const room = along ? spacing.rank : spacing.node;
  const cx = source.x + source.w / 2;
  const cy = source.y + source.h / 2;
  let box: Box;
  let group: Id | undefined;
  if (args.at) {
    box = { x: args.at.x - w / 2, y: args.at.y - h / 2, w, h };
    group = joinedGroup(doc, args.boxes, id, box, args.at);
  } else {
    box =
      side === 'right'
        ? { x: source.x + source.w + room, y: cy - h / 2, w, h }
        : side === 'left'
          ? { x: source.x - room - w, y: cy - h / 2, w, h }
          : side === 'bottom'
            ? { x: cx - w / 2, y: source.y + source.h + room, w, h }
            : { x: cx - w / 2, y: source.y - room - h, w, h };
    box = clearAlong(doc, args.boxes, id, box, side, room);
    group = joinedGroup(doc, args.boxes, id, box);
  }
  const nodeId = content.id ?? ctx.newId('node');
  const edge: ConnectedNodePlan['edge'] = {
    id: ctx.newId('edge'),
    fromPort: args.fromPort ?? side,
    toPort: args.toPort ?? FACING[side],
    ...kindEnds(doc),
  };
  return {
    from: id,
    node: {
      ...content,
      id: nodeId,
      x: Math.round(box.x),
      y: Math.round(box.y),
      ...(group === undefined ? {} : { group }),
    },
    edge,
  };
}

/** `box` moved along `side` past whatever it comes within `room` of: the
 *  boxes of the other nodes, and the frames it would not be inside. */
function clearAlong(
  doc: DiagramDoc,
  boxes: AddConnectedNodeArgs['boxes'],
  from: Id,
  start: Box,
  side: Side,
  room: number
): Box {
  const backdrops = backdropIds(doc);
  const others: Box[] = [];
  for (const n of doc.nodes) {
    if (n.hidden || backdrops.has(n.id)) continue;
    const b = boxOf(doc, boxes, n.id);
    if (b) others.push(b);
  }
  const frames: { id: Id; box: Box }[] = [];
  for (const g of doc.groups ?? []) {
    if (g.frame === false || g.hidden) continue;
    const b = boxOf(doc, boxes, g.id);
    if (b) frames.push({ id: g.id, box: b });
  }
  let box = start;
  // Each step passes at least one box, so this ends; the bound is for
  // documents with loops in their nesting.
  for (let step = 0; step <= others.length + frames.length; step++) {
    const joined = joinedGroup(doc, boxes, from, box);
    const round = new Set<Id>(
      joined === undefined ? [] : [joined, ...ancestors(doc, joined)]
    );
    const taken = [
      ...others,
      ...frames.filter(f => !round.has(f.id)).map(f => f.box),
    ].filter(b => meets(box, b, room));
    if (taken.length === 0) return box;
    // Past every box it comes too near, along the one direction.
    if (side === 'right')
      box = { ...box, x: Math.max(...taken.map(b => b.x + b.w)) + room };
    else if (side === 'left')
      box = { ...box, x: Math.min(...taken.map(b => b.x)) - room - box.w };
    else if (side === 'bottom')
      box = { ...box, y: Math.max(...taken.map(b => b.y + b.h)) + room };
    else box = { ...box, y: Math.min(...taken.map(b => b.y)) - room - box.h };
  }
  return box;
}

/**
 * Adds a node on one side of another and a line to it, as one step, and
 * selects the new node. By default the new node is a copy of the one it
 * comes from (its shape, size and style, with no text), placed as the top
 * of this file says, in the frames it lands in; the line leaves by the
 * middle of `side` and arrives at the middle of the facing side, with the
 * ends its diagram draws by default (as `connect` gives them in ER and
 * class diagrams). Nothing happens without one node to come from, when
 * that node is locked or hidden, in sequence diagrams and mind maps, or
 * while the `connect` switch is off or `canConnect` refuses the line (asked
 * with the document holding the new node, under the id it would be given
 * by default).
 */
export const addConnectedNode: Command<AddConnectedNodeArgs> = (ctx, args) => {
  const plan = connectedNodePlan(ctx, args);
  if (!plan) return NOTHING;
  const ops: Op[] = [
    { op: 'add', node: plan.node },
    { op: 'connect', from: plan.from, to: plan.node.id, edge: plan.edge },
  ];
  return { ops, select: [plan.node.id] };
};
