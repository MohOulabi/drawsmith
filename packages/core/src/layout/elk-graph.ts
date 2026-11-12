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
import {
  type DiagramDoc,
  type DiagramEdge,
  type DiagramNode,
  type Id,
  SIDES,
  type Side,
} from '../model';
import { shapePorts } from '../shapes/ports';
import type { ShapeRegistry } from '../shapes/registry';
import { clipEnds, type OutlineOf } from './clip-ends';
import { edgesToReverse } from './cycles';
import { rootOptions } from './elk-options';
import type {
  ElkEdge,
  ElkGraph,
  ElkLabel,
  ElkPoint,
  ElkPort,
} from './elk-types';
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

/**
 * The side a port name stands for on `node`: the side itself, or the side
 * a named port of its shape faces (its direction, else the nearest side).
 * Undefined when the shape has no such port.
 */
export function portSide(
  shapes: ShapeRegistry,
  node: DiagramNode,
  port: string | undefined
): Side | undefined {
  if (port === undefined) return undefined;
  if ((SIDES as readonly string[]).includes(port)) return port as Side;
  const p = shapePorts(shapes.get(node.shape), node).find(q => q.name === port);
  if (!p) return undefined;
  if (p.dir) return p.dir;
  const d: [Side, number][] = [
    ['top', p.y],
    ['right', 1 - p.x],
    ['bottom', 1 - p.y],
    ['left', p.x],
  ];
  let best = d[0] as [Side, number];
  for (const x of d) if (x[1] < best[1]) best = x;
  return best[0];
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
  p.groups.forEach((g, i) => {
    elkId.set(g.id, `g${i}`);
    byElkId.set(`g${i}`, { id: g.id, group: true });
  });

  /* Model order: nodes in document order, each group where its first
     member is, empty groups after every node. */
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
  p.groups.forEach((g, i) => {
    if (!groupOrder.has(g.id)) groupOrder.set(g.id, doc.nodes.length + i);
  });
  const orderOf = (id: Id) => groupOrder.get(id) ?? p.order.get(id) ?? 0;
  const isGroup = (id: Id) => groupOrder.has(id) && !p.nodeSize.has(id);

  const reversed = edgesToReverse(p.edges, id => ancestry(p, id), orderOf);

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
  p.edges.forEach((e, i) => {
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
  const all = [...p.groups.map(g => g.id), ...p.nodes.map(n => n.id)].sort(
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
  for (const e of p.edges)
    if (!e.hidden) maxStroke = Math.max(maxStroke, e.style?.strokeWidth ?? 0);
  const root = rootOptions(
    doc.kind,
    doc.direction,
    p.nodes.length,
    maxStroke || undefined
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
    const inner = children.get(id);
    if (!inner) {
      // A group with nothing inside is laid out as a plain box.
      return { id: own, width: Math.max(minW, 64), height: t + b + 24 };
    }
    return {
      id: own,
      children: inner.map(make),
      layoutOptions: {
        ...spacing,
        'elk.padding': `[top=${t},left=${l},bottom=${b},right=${r}]`,
        'elk.nodeSize.constraints': 'MINIMUM_SIZE',
        'elk.nodeSize.minimum': `(${minW}, ${t + b})`,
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

/** ELK's answer as geometry, in document order, before rounding. Edge ends
 *  on nodes are moved onto the outline `outlineOf` gives. An edge ELK gave
 *  no route gets the one `fallback` makes from the boxes of every node and
 *  group, drawn or not, keeping its labels clear of `nodes`. */
export function readElkGraph(
  laid: ElkGraph,
  built: BuiltGraph,
  p: Prepared,
  outlineOf: OutlineOf,
  fallback: (
    edge: DiagramEdge,
    boxes: Map<Id, Rect>,
    nodes: readonly Rect[]
  ) => EdgePath | undefined
): Omit<Geometry, 'bounds'> {
  const nodeBoxes = new Map<Id, Rect>();
  const groupBoxes = new Map<Id, Rect>();
  const walk = (n: ElkGraph) => {
    for (const c of n.children ?? []) {
      const at = built.byElkId.get(c.id);
      if (at) {
        const box = {
          x: c.x ?? 0,
          y: c.y ?? 0,
          w: c.width ?? 0,
          h: c.height ?? 0,
        };
        (at.group ? groupBoxes : nodeBoxes).set(at.id, box);
      }
      walk(c);
    }
  };
  walk(laid);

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
    const fromBox = nodeBoxes.get(edge.from);
    const toBox = nodeBoxes.get(edge.to);
    const path: EdgePath = {
      id,
      points: clipEnds(
        points,
        fromBox && outlineOf(edge.from, fromBox),
        toBox && outlineOf(edge.to, toBox)
      ),
    };
    for (const l of e.labels ?? []) {
      const suffix = l.id.slice(l.id.lastIndexOf(':') + 1);
      const kind = (Object.keys(LABEL_SUFFIX) as LabelKind[]).find(
        k => LABEL_SUFFIX[k] === suffix
      );
      if (kind)
        path[kind] = {
          x: l.x ?? 0,
          y: l.y ?? 0,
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
  const groups: GroupBox[] = [];
  for (const g of p.groups) {
    const b = groupBoxes.get(g.id);
    if (b && p.drawn.has(g.id)) groups.push({ id: g.id, ...b });
  }
  const edges: EdgePath[] = [];
  const boxes = new Map([...nodeBoxes, ...groupBoxes]);
  for (const e of p.edges) {
    if (e.hidden) continue;
    const r = routes.get(e.id) ?? fallback(e, boxes, nodes);
    if (r) edges.push(r);
  }
  return { nodes, groups, edges };
}
