/* A prepared document as an ELK graph, and ELK's answer read back as
   geometry.

   Groups become compound nodes, nested as the document nests them, so ELK
   keeps each group's members together and sizes its frame. Edges may start
   or end on a group. Labels go to ELK as edge labels so it leaves room for
   them. A side named in `fromPort` or `toPort` becomes a port fixed to that
   side. Everything is read back relative to the root.

   ELK ids are made here (`n0`, `g0`, `e0`), not taken from the document:
   document ids can be any string, and the suffixes for ports and labels
   must never collide with one. */

import type {
  EdgePath,
  Geometry,
  GroupBox,
  NodeBox,
  Rect,
} from '../geometry/types';
import type { DiagramDoc, DiagramEdge, Id, Side } from '../model';
import { clipEnds, type OutlineOf } from '../routing/clip-ends';
import { portSide } from '../routing/ends';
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
import { ancestry, frameInsets, frameMinWidth, type Prepared } from './graph';

const ELK_SIDE: Record<Side, string> = {
  top: 'NORTH',
  right: 'EAST',
  bottom: 'SOUTH',
  left: 'WEST',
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
  const endpoint = (id: Id, port: string | undefined): string => {
    const own = elkId.get(id) as string;
    const node = nodeById.get(id);
    if (!node) return own;
    const side = portSide(shapes, node, port);
    if (!side) return own;
    const portId = `${own}:${side}`;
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
    const from = endpoint(e.from, e.fromPort);
    const to = endpoint(e.to, e.toPort);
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
    const size = p.nodeSize.get(id);
    if (size) {
      const list = ports.get(id);
      return {
        id: own,
        width: Math.max(1, size.w),
        height: Math.max(1, size.h),
        ...(list
          ? {
              ports: list,
              layoutOptions: { 'elk.portConstraints': 'FIXED_SIDE' },
            }
          : {}),
      };
    }
    const title = p.titles.get(id);
    const [t, r, b, l] = frameInsets(title);
    const minW = frameMinWidth(title);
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

/** ELK's answer as geometry, in document order, before rounding, with the
 *  box of every group, drawn or not, as `ends`. Only ELK's node boxes are
 *  read; `frames` fits the groups round them (and may push nodes apart,
 *  which the routes follow). Edge ends on nodes are moved onto the outline
 *  `outlineOf` gives, and ends on groups onto the fitted frame (see
 *  frame-ends.ts); `broken` says one could not be. An edge ELK
 *  gave no route gets the one `fallback` makes from the boxes of every node
 *  and group, drawn or not, keeping its labels clear of `nodes`. */
export function readElkGraph(
  laid: ElkGraph,
  built: BuiltGraph,
  p: Prepared,
  outlineOf: OutlineOf,
  frames: (nodes: Map<Id, Rect>) => FreshFrames,
  fallback: (
    edge: DiagramEdge,
    boxes: Map<Id, Rect>,
    nodes: readonly Rect[]
  ) => EdgePath | undefined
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
  const fitted = frames(nodeBoxes);
  const move = (q: ElkPoint): ElkPoint => {
    let { x, y } = q;
    for (const push of fitted.pushes)
      if (push.axis === 'x') x = pushed(x, push);
      else y = pushed(y, push);
    return { x, y };
  };
  const outline = (id: Id) => {
    const node = nodeBoxes.get(id);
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

  const nodes: NodeBox[] = [];
  for (const n of p.nodes) {
    const b = nodeBoxes.get(n.id);
    if (b) nodes.push({ id: n.id, ...b });
  }
  const ends: GroupBox[] = [];
  for (const g of p.groups) {
    const b = fitted.boxes.get(g.id);
    if (b) ends.push({ id: g.id, ...b });
  }
  const edges: EdgePath[] = [];
  const boxes = new Map([...nodeBoxes, ...fitted.boxes]);
  for (const e of p.edges) {
    if (e.hidden) continue;
    const r = routes.get(e.id) ?? fallback(e, boxes, nodes);
    if (r) edges.push(r);
  }
  return { nodes, groups: fitted.groups, edges, ends, broken };
}
