/* A prepared document as an ELK graph, and ELK's answer read back as
   geometry.

   Groups become compound nodes, nested as the document nests them, so ELK
   keeps each group's members together and sizes its frame. Edges may start
   or end on a group. Labels go to ELK as edge labels so it leaves room for
   them. A side named in `fromPort` or `toPort` becomes a port of that end
   fixed to that side, the ports on a side centred on it. Everything is
   read back relative to the root.

   ELK ids are made here (`n0`, `g0`, `e0`), not taken from the document:
   document ids can be any string, and the suffixes for ports and labels
   must never collide with one. */

import { type Rotated, rotatedBounds } from '../geometry/angle';
import type { Flips } from '../geometry/flip';
import type {
  EdgePath,
  Geometry,
  GroupBox,
  NodeBox,
  Rect,
  Size,
} from '../geometry/types';
import type { DiagramDoc, DiagramEdge, Id, Point, Side } from '../model';
import { ENDS, type EndName, endOf } from '../model/ends';
import { shareMiddle } from '../router/ports';
import { ROUTER_DEFAULTS } from '../router/types';
import { clipEnds, type OutlineOf } from '../routing/clip-ends';
import { type EndSpec, moveEndTo, sideHit } from '../routing/end-point';
import { portSide } from '../routing/ends';
import type { OutlinePolygon } from '../shapes/outline';
import type { ShapeRegistry } from '../shapes/registry';
import { edgesToReverse } from './cycles';
import { rootOptions } from './elk-options';
import type {
  ElkEdge,
  ElkGraph,
  ElkLabel,
  ElkPoint,
  ElkPort,
} from './elk-types';
import { endOnFrame } from './frame-ends';
import { type FreshFrames, pushed } from './fresh-frames';
import {
  ancestry,
  frameLeast,
  frameRoom,
  type Prepared,
  turned,
} from './graph';

const ELK_SIDE: Record<Side, string> = {
  top: 'NORTH',
  right: 'EAST',
  bottom: 'SOUTH',
  left: 'WEST',
};

/** A node with ends on named sides: each end keeps its side, the ends on
 *  one side in a row at its middle, which `shareSides` then spaces as the
 *  router does. */
const PORT_OPTIONS: Record<string, string> = {
  'elk.portConstraints': 'FIXED_SIDE',
  'elk.portAlignment.default': 'CENTER',
};

/** Which of the three labels of an edge an ELK label is. */
type LabelKind = 'label' | 'fromLabel' | 'toLabel';
const LABEL_SUFFIX: Record<LabelKind, string> = {
  label: 'c',
  fromLabel: 't',
  toLabel: 'h',
};

/** A graph ready for ELK, with what is needed to read the answer back. */
export interface BuiltGraph {
  graph: ElkGraph;
  /** Document id of each ELK node id, and whether it is a group. */
  byElkId: Map<string, { id: Id; group: boolean }>;
  /** Document edge of each ELK edge id, for edges that are drawn. */
  edgeByElkId: Map<string, Id>;
  /** Edges handed to ELK reversed by the cycle pass. */
  reversed: Set<Id>;
}

/** Builds the ELK graph for a prepared document. */
export function buildElkGraph(
  doc: DiagramDoc,
  p: Prepared,
  shapes: ShapeRegistry
): BuiltGraph {
  const byElkId = new Map<string, { id: Id; group: boolean }>();
  const elkId = new Map<Id, string>();
  p.nodes.forEach((n, i) => {
    elkId.set(n.id, `n${i}`);
    byElkId.set(`n${i}`, { id: n.id, group: false });
  });
  /* Only groups that hold a visible node go to ELK, and only edges between
     what ELK holds. A group holding none has no box from ELK: it is drawn
     at its own bounds or not at all, as it is from positions (see
     fresh-frames.ts), and its edges are routed after. */
  const held = new Set<Id>();
  for (const n of p.nodes)
    for (
      let g = p.nodeGroup.get(n.id);
      g !== undefined && !held.has(g);
      g = p.groupParent.get(g)
    )
      held.add(g);
  const groups = p.groups.filter(g => held.has(g.id));
  const inside = (id: Id) => p.nodeSize.has(id) || held.has(id);
  const elkEdges = p.edges.filter(e => inside(e.from) && inside(e.to));
  groups.forEach((g, i) => {
    elkId.set(g.id, `g${i}`);
    byElkId.set(`g${i}`, { id: g.id, group: true });
  });

  /* Model order: nodes in document order, each group where its first
     member is. */
  const groupOrder = new Map<Id, number>();
  for (const n of p.nodes) {
    const o = p.order.get(n.id) ?? 0;
    for (
      let g = p.nodeGroup.get(n.id);
      g !== undefined;
      g = p.groupParent.get(g)
    ) {
      if (o < (groupOrder.get(g) ?? Number.POSITIVE_INFINITY))
        groupOrder.set(g, o);
      else break;
    }
  }
  const orderOf = (id: Id) => groupOrder.get(id) ?? p.order.get(id) ?? 0;
  const isGroup = (id: Id) => groupOrder.has(id) && !p.nodeSize.has(id);

  const reversed = edgesToReverse(elkEdges, id => ancestry(p, id), orderOf);

  const nodeById = new Map(p.nodes.map(n => [n.id, n]));
  const ports = new Map<Id, ElkPort[]>();
  const endpoint = (id: Id, port: string | undefined, end: string): string => {
    const own = elkId.get(id) as string;
    const node = nodeById.get(id);
    if (!node) return own;
    // A mirrored or turned node's port faces the page side its own side
    // is drawn on.
    const side = portSide(shapes, node, port, turned(p, { id }));
    if (!side) return own;
    // A port of its own for each end, so the ends on a side share it
    // about its middle (see `PORT_OPTIONS`) rather than meeting at one
    // point.
    const portId = `${own}:${side}:${end}`;
    let list = ports.get(id);
    if (!list) {
      list = [];
      ports.set(id, list);
    }
    if (!list.some(x => x.id === portId))
      list.push({
        id: portId,
        width: 0,
        height: 0,
        layoutOptions: { 'elk.port.side': ELK_SIDE[side] },
      });
    return portId;
  };

  const edges: ElkEdge[] = [];
  const edgeByElkId = new Map<string, Id>();
  elkEdges.forEach((e, i) => {
    const rev = reversed.has(e.id);
    const id = `e${i}`;
    if (!e.hidden) edgeByElkId.set(id, e.id);
    const labels: ElkLabel[] = [];
    const sizes = e.hidden ? undefined : p.labels.get(e.id);
    const add = (kind: LabelKind, placement: string) => {
      const s = sizes?.[kind];
      if (!s) return;
      labels.push({
        id: `${id}:${LABEL_SUFFIX[kind]}`,
        // ELK leaves a label without text unplaced; the text is never drawn.
        text: kind,
        width: s.w,
        height: s.h,
        layoutOptions: { 'elk.edgeLabels.placement': placement },
      });
    };
    add('label', 'CENTER');
    // End labels stay at their own end when the edge is handed over flipped.
    add('fromLabel', rev ? 'HEAD' : 'TAIL');
    add('toLabel', rev ? 'TAIL' : 'HEAD');
    const from = endpoint(e.from, e.fromPort, `${id}t`);
    const to = endpoint(e.to, e.toPort, `${id}h`);
    edges.push({
      id,
      sources: [rev ? to : from],
      targets: [rev ? from : to],
      ...(labels.length > 0 ? { labels } : {}),
    });
  });

  const children = new Map<Id | undefined, Id[]>();
  const all = [...groups.map(g => g.id), ...p.nodes.map(n => n.id)].sort(
    (a, b) => orderOf(a) - orderOf(b) || Number(isGroup(b)) - Number(isGroup(a))
  );
  for (const id of all) {
    const parent = p.nodeSize.has(id)
      ? p.nodeGroup.get(id)
      : p.groupParent.get(id);
    const list = children.get(parent);
    if (list) list.push(id);
    else children.set(parent, [id]);
  }

  /* ELK reads spacing from the graph that holds the nodes, even with the
     whole hierarchy laid out at once, so a group without the root's spacing
     packs its members 20 units apart and leaves no room for arrowheads. */
  let maxStroke = 0;
  for (const e of elkEdges)
    if (!e.hidden) maxStroke = Math.max(maxStroke, e.style?.strokeWidth ?? 0);
  const root = rootOptions(
    doc.kind,
    doc.direction,
    p.nodes.length,
    maxStroke || undefined,
    elkEdges.length
  );
  const spacing: Record<string, string> = {};
  for (const [k, v] of Object.entries(root))
    if (k.includes('.spacing.')) spacing[k] = v;
  /* Between layers inside a group, room for an edge to bend: a run out and
     a run in, no wider; the whole diagram's wider gap would spread groups
     out for nothing. */
  const run = Number(root['elk.layered.spacing.edgeNodeBetweenLayers'] ?? 20);
  spacing['elk.layered.spacing.nodeNodeBetweenLayers'] = String(2 * run);
  spacing['elk.spacing.nodeNode'] = String(
    Math.min(28, Number(root['elk.spacing.nodeNode'] ?? 40))
  );
  /* A frame wider than its members (for its title) must come out as the
     positioned path fits one, members at its left, so writing the places
     back draws the same frame. With the hierarchy laid out at once, ELK
     reads a group's minimum size after turning the graph to run left to
     right, so for a diagram drawn down or up the two numbers go the other
     way round; and it mirrors a right-to-left diagram, members and all, so
     there the members are pushed to the right to come out at the left. */
  const direction = doc.direction ?? 'TB';
  const vertical = direction === 'TB' || direction === 'BT';
  const minimum = (w: number, h: number) =>
    vertical ? `(${h}, ${w})` : `(${w}, ${h})`;
  const make = (id: Id): ElkGraph => {
    const own = elkId.get(id) as string;
    const size = slotSize(p, id);
    if (size) {
      const list = ports.get(id);
      return {
        id: own,
        width: Math.max(1, size.w),
        height: Math.max(1, size.h),
        ...(list
          ? {
              ports: list,
              layoutOptions: PORT_OPTIONS,
            }
          : {}),
      };
    }
    const title = p.titles.get(id);
    const pad = p.padding.get(id);
    const [t, r, b, l] = frameRoom(title, pad);
    const minW = frameLeast(title, pad);
    return {
      id: own,
      children: (children.get(id) ?? []).map(make),
      layoutOptions: {
        ...spacing,
        'elk.padding': `[top=${t},left=${l},bottom=${b},right=${r}]`,
        'elk.nodeSize.constraints': 'MINIMUM_SIZE',
        'elk.nodeSize.minimum': minimum(minW, t + b),
        ...(direction === 'RL' ? { 'elk.contentAlignment': 'H_RIGHT' } : {}),
      },
    };
  };

  const graph: ElkGraph = {
    id: 'root',
    layoutOptions: root,
    children: (children.get(undefined) ?? []).map(make),
    edges,
  };
  return { graph, byElkId, edgeByElkId, reversed };
}

/** The room a node takes in the layout: its size, or for a turned node the
 *  size of its bounds, the box round it as drawn. */
function slotSize(p: Prepared, id: Id): Size | undefined {
  const size = p.nodeSize.get(id);
  const angle = p.angles.get(id);
  if (!size || angle === undefined) return size;
  const b = rotatedBounds({ x: 0, y: 0, w: size.w, h: size.h, angle });
  return { w: b.w, h: b.h };
}

/** A node's own box with its angle and flips, in the middle of the slot
 *  `slot` the layout gave it; the slot itself for a node that is not
 *  turned. */
function inSlot(p: Prepared, id: Id, slot: Rect): Rect & Rotated & Flips {
  const angle = p.angles.get(id);
  const size = p.nodeSize.get(id);
  const { x, y, w, h } = slot;
  if (angle === undefined || !size) return turned(p, { id, x, y, w, h });
  return turned(p, {
    id,
    x: slot.x + (slot.w - size.w) / 2,
    y: slot.y + (slot.h - size.h) / 2,
    w: size.w,
    h: size.h,
  });
}

/** The clearance the router keeps between what neighbouring ends draw:
 *  its spacing. */
const SPACING = ROUTER_DEFAULTS.spacing;

function sameSpot(a: ElkPoint, b: ElkPoint): boolean {
  return Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01;
}

/* Where an edge crosses a group's border, ELK joins the pieces of its
   route with a step of under a pixel, so a segment comes out a hair off
   horizontal or vertical. Each such segment is made straight by moving its
   far end across it, which leaves the next segment as straight as it was.
   On the last segment the far end is the edge's end: it slides along the
   side of its node, which the segment meets square on. */
function straighten(points: ElkPoint[]): void {
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i] as ElkPoint;
    const b = points[i + 1] as ElkPoint;
    const dx = Math.abs(a.x - b.x);
    const dy = Math.abs(a.y - b.y);
    if (dy > 0 && dy < 1 && dx >= 1) b.y = a.y;
    else if (dx > 0 && dx < 1 && dy >= 1) b.x = a.x;
  }
}

/** Where `side` of `box` runs, from its low end to its high end. */
function sideSpan(box: Rect, side: Side): [number, number] {
  return side === 'top' || side === 'bottom'
    ? [box.x, box.x + box.w]
    : [box.y, box.y + box.h];
}

/**
 * The ends on a named side with no place, which ELK puts in a row at the
 * side's middle at its own spacing: where what they draw (their heads)
 * would not keep the router's spacing between them there, they are placed
 * where the router places them (`shareMiddle`), each on the outline, in
 * ELK's order. Rows whose heads fit are left as ELK drew them.
 */
function shareSides(
  routes: Map<Id, EdgePath>,
  edgeById: Map<Id, DiagramEdge>,
  nodeBoxes: Map<Id, Rect>,
  outline: (id: Id) => OutlinePolygon[] | undefined,
  hooks: ElkReadHooks
): void {
  const sides = new Map<
    string,
    {
      id: Id;
      side: Side;
      ends: {
        edge: Id;
        end: 'from' | 'to';
        at: number;
        width: number;
        bus?: string;
      }[];
    }
  >();
  for (const [id, path] of routes) {
    const e = edgeById.get(id);
    if (!e) continue;
    for (const end of ENDS) {
      const node = endOf(e, end).id;
      const box = nodeBoxes.get(node);
      const spec = box && hooks.end(e, end, box, outline(node), nodeBoxes);
      if (spec?.kind !== 'middle') continue;
      const p = (end === 'from' ? path.points[0] : path.points.at(-1)) as
        | Point
        | undefined;
      if (!p) continue;
      const { side } = spec;
      const key = `${node}\n${side}`;
      const at = side === 'top' || side === 'bottom' ? p.x : p.y;
      const { width, bus } = hooks.drawn(e, end);
      const one = {
        edge: id,
        end,
        at,
        width,
        ...(bus !== undefined && { bus }),
      };
      const list = sides.get(key);
      if (list) list.ends.push(one);
      else sides.set(key, { id: node, side, ends: [one] });
    }
  }
  for (const { id, side, ends } of [...sides.values()]) {
    const box = nodeBoxes.get(id) as Rect;
    ends.sort((a, b) => a.at - b.at || (a.edge < b.edge ? -1 : 1));
    // ELK's own spacing stands where what the ends draw fits in it.
    let fits = true;
    for (let k = 1; k < ends.length; k++) {
      const a = ends[k - 1] as (typeof ends)[number];
      const b = ends[k] as (typeof ends)[number];
      if (b.at - a.at < (a.width + b.width) / 2 + SPACING - 1e-9) fits = false;
    }
    // The ends of one bus are one row, at the place of the first; these
    // routes are ELK's, used only where the router is not (above
    // `AUTO_ROUTE_LIMIT` edges), so a bus's lines meet at its one point
    // and part from there as a fan, with no shared bar.
    const rows: (typeof ends)[] = [];
    const byBus = new Map<string, typeof ends>();
    for (const x of ends) {
      const row = x.bus === undefined ? undefined : byBus.get(x.bus);
      if (row) {
        row.push(x);
        continue;
      }
      const fresh = [x];
      if (x.bus !== undefined) byBus.set(x.bus, fresh);
      rows.push(fresh);
    }
    if (fits && rows.length === ends.length) continue;
    const [lo, hi] = sideSpan(box, side);
    const places = shareMiddle(
      lo,
      hi,
      rows.map(r => Math.max(...r.map(x => x.width))),
      SPACING
    );
    rows.forEach((row, k) => {
      const p = sideHit(box, outline(id), side, places[k] as number);
      for (const x of row) {
        const path = routes.get(x.edge) as EdgePath;
        path.points = moveEndTo(path.points, x.end === 'from', { ...p, side });
      }
    });
  }
}

/** What reading ELK's answer asks of the document. */
export interface ElkReadHooks {
  /** Fits the groups round ELK's node boxes, and may push nodes apart. */
  frames: (nodes: Map<Id, Rect>) => FreshFrames;
  /** The route of an edge ELK gave none, from the boxes of every node (a
   *  turned node's box before turning, with its angle) and group, drawn or
   *  not, its labels kept clear of `nodes`, the slots nodes take. */
  fallback: (
    edge: DiagramEdge,
    boxes: Map<Id, Rect>,
    nodes: readonly Rect[]
  ) => EdgePath | undefined;
  /** How an end meets its node at `box` (`endSpec`; a turned node's box
   *  before turning, with its angle), with the boxes of every node, which
   *  the ends on a bar are placed by. */
  end: (
    edge: DiagramEdge,
    which: EndName,
    box: Rect,
    outline: OutlinePolygon[] | undefined,
    boxes: ReadonlyMap<Id, Rect>
  ) => EndSpec;
  /** What an end draws across its line (its head), and the bus it rides,
   *  for ends that share the middle of a side. */
  drawn: (edge: DiagramEdge, which: EndName) => { width: number; bus?: string };
}

/** ELK's answer as geometry, in document order, before rounding, with the
 *  box of every group, drawn or not, as `ends`. Only ELK's node boxes are
 *  read; `hooks.frames` fits the groups round them (and may push nodes
 *  apart, which the routes follow). Edge ends on nodes are moved onto the
 *  outline `outlineOf` gives, and ends on groups onto the fitted frame
 *  (see frame-ends.ts); `broken` says one could not be. A fixed end is
 *  moved onto its point, and ends sharing the middle of a side are spread
 *  along it (`shareSides`). An edge ELK gave no route gets the one
 *  `hooks.fallback` makes. */
export function readElkGraph(
  laid: ElkGraph,
  built: BuiltGraph,
  p: Prepared,
  outlineOf: OutlineOf,
  hooks: ElkReadHooks
): Omit<Geometry, 'bounds'> & { ends: GroupBox[]; broken: boolean } {
  const nodeBoxes = new Map<Id, Rect>();
  const walk = (n: ElkGraph) => {
    for (const c of n.children ?? []) {
      const at = built.byElkId.get(c.id);
      if (at && !at.group)
        nodeBoxes.set(at.id, {
          x: c.x ?? 0,
          y: c.y ?? 0,
          w: c.width ?? 0,
          h: c.height ?? 0,
        });
      walk(c);
    }
  };
  walk(laid);
  const fitted = hooks.frames(nodeBoxes);
  /* ELK placed each node's slot, which for a turned node is its bounds:
     its own box stands in the middle, turned, and its lines end on its
     turned outline. */
  const own = new Map<Id, Rect & Rotated & Flips>();
  for (const [id, slot] of nodeBoxes) own.set(id, inSlot(p, id, slot));
  const move = (q: ElkPoint): ElkPoint => {
    let { x, y } = q;
    for (const push of fitted.pushes)
      if (push.axis === 'x') x = pushed(x, push);
      else y = pushed(y, push);
    return { x, y };
  };
  const outline = (id: Id) => {
    const node = own.get(id);
    return node && outlineOf(id, node);
  };
  const boxOf = (id: Id) => nodeBoxes.get(id) ?? fitted.boxes.get(id);
  let broken = false;
  /** Moves an end on a group onto its fitted frame; false when it cannot
   *  be done square to the border. */
  const onFrame = (pts: ElkPoint[], end: Id, other: Id, start: boolean) => {
    const frame = fitted.boxes.get(end);
    if (!frame || nodeBoxes.has(end)) return pts;
    const o = boxOf(other);
    const outward =
      !o ||
      o.x + o.w / 2 <= frame.x ||
      o.x + o.w / 2 >= frame.x + frame.w ||
      o.y + o.h / 2 <= frame.y ||
      o.y + o.h / 2 >= frame.y + frame.h;
    const moved = endOnFrame(pts, start, frame, outward);
    if (!moved) broken = true;
    return moved ?? pts;
  };

  const edgeById = new Map(p.edges.map(e => [e.id, e]));
  const routes = new Map<Id, EdgePath>();
  for (const e of laid.edges ?? []) {
    const id = built.edgeByElkId.get(e.id);
    if (id === undefined) continue;
    const points: ElkPoint[] = [];
    for (const s of e.sections ?? [])
      for (const q of [s.startPoint, ...(s.bendPoints ?? []), s.endPoint]) {
        const last = points[points.length - 1];
        if (!last || !sameSpot(last, q)) points.push({ x: q.x, y: q.y });
      }
    if (points.length < 2) continue;
    straighten(points);
    if (built.reversed.has(id)) points.reverse();
    const edge = edgeById.get(id) as DiagramEdge;
    let pts = clipEnds(points.map(move), outline(edge.from), outline(edge.to));
    pts = onFrame(pts, edge.from, edge.to, true);
    pts = onFrame(pts, edge.to, edge.from, false);
    // ELK keeps an end to its side only; a fixed end is moved onto its
    // point, as an end on a group is moved onto its fitted frame.
    for (const end of ENDS) {
      const node = endOf(edge, end).id;
      const box = own.get(node);
      const spec = box && hooks.end(edge, end, box, outline(node), own);
      if (spec?.kind === 'fixed')
        pts = moveEndTo(pts, end === 'from', spec.point);
    }
    const path: EdgePath = { id, points: pts };
    for (const l of e.labels ?? []) {
      const suffix = l.id.slice(l.id.lastIndexOf(':') + 1);
      const kind = (Object.keys(LABEL_SUFFIX) as LabelKind[]).find(
        k => LABEL_SUFFIX[k] === suffix
      );
      if (kind)
        path[kind] = {
          ...move({ x: l.x ?? 0, y: l.y ?? 0 }),
          w: l.width ?? 0,
          h: l.height ?? 0,
        };
    }
    routes.set(id, path);
  }
  shareSides(routes, edgeById, own, outline, hooks);

  const nodes: NodeBox[] = [];
  const slots: Rect[] = [];
  for (const n of p.nodes) {
    const b = own.get(n.id);
    if (b) nodes.push(turned(p, { id: n.id, ...b }));
    const slot = nodeBoxes.get(n.id);
    if (slot) slots.push(slot);
  }
  const ends: GroupBox[] = [];
  for (const g of p.groups) {
    const b = fitted.boxes.get(g.id);
    if (b) ends.push({ id: g.id, ...b });
  }
  const edges: EdgePath[] = [];
  const boxes = new Map<Id, Rect>([...own, ...fitted.boxes]);
  for (const e of p.edges) {
    if (e.hidden) continue;
    const r = routes.get(e.id) ?? hooks.fallback(e, boxes, slots);
    if (r) edges.push(r);
  }
  return { nodes, groups: fitted.groups, edges, ends, broken };
}
