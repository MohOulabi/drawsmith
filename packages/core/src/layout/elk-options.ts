/* ELK option sets for layered layout, per diagram kind and graph size. The
   values were measured on the test corpus: they give the group order and
   label placement readers expect, and switch to cheaper strategies where
   the default ones cost ten times more. */

import type { DiagramKind, Direction } from '../model/types';
import type { ElkOptions } from './elk-types';
import { BASE_SPACING, KIND_SPACING } from './spacing';

const ELK_DIRECTION: Record<Direction, string> = {
  TB: 'DOWN',
  BT: 'UP',
  LR: 'RIGHT',
  RL: 'LEFT',
};

/** Above this many nodes, network-simplex placement and model order cost
 *  about ten times more (1.5 s against 0.13 s on a 150-node workflow). */
export const LARGE_GRAPH_NODES = 100;
/** Above this many nodes, lower thoroughness halves the time for about 0.1
 *  percent more crossings. */
export const HUGE_GRAPH_NODES = 1_000;

const BASE: ElkOptions = {
  'elk.algorithm': 'layered',
  'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.padding': '[top=24,left=24,bottom=24,right=24]',
  // Cycles are broken before ELK sees the graph (see cycles.ts). GREEDY
  // leaves an acyclic graph alone; MODEL_ORDER would also flip edges that
  // are in no cycle but run against declaration order.
  'elk.layered.cycleBreaking.strategy': 'GREEDY',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  'elk.layered.crossingMinimization.forceNodeModelOrder': 'false',
  'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
  'elk.layered.nodePlacement.favorStraightEdges': 'true',
  'elk.spacing.nodeNode': String(BASE_SPACING.node),
  'elk.layered.spacing.nodeNodeBetweenLayers': String(BASE_SPACING.rank),
  'elk.spacing.edgeNode': '20',
  'elk.spacing.edgeEdge': '14',
  'elk.layered.spacing.edgeNodeBetweenLayers': '20',
  'elk.layered.spacing.edgeEdgeBetweenLayers': '12',
  'elk.spacing.edgeLabel': '6',
  'elk.spacing.labelNode': '8',
  'elk.spacing.componentComponent': '48',
  'elk.edgeLabels.inline': 'false',
  'elk.layered.edgeLabels.sideSelection': 'SMART_DOWN',
  'elk.layered.mergeEdges': 'false',
  'elk.separateConnectedComponents': 'true',
  // Read every position back relative to the root, not the parent.
  'org.eclipse.elk.json.shapeCoords': 'ROOT',
  'org.eclipse.elk.json.edgeCoords': 'ROOT',
};

const LARGE: ElkOptions = {
  'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
  'elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED',
  'elk.layered.nodePlacement.favorStraightEdges': 'false',
  'elk.layered.considerModelOrder.strategy': 'NONE',
};

const HUGE: ElkOptions = { 'elk.layered.thoroughness': '1' };

/** Above this many edges (hidden ones included), the channels between
 *  layers, not the nodes, set a graph's size: each edge that changes height
 *  between two layers takes a track of its own there, 12 units from the
 *  next. On a 2,000-node service map with 5,065 edges in 42 groups that
 *  made the drawing about 127,000 by 103,000 units, under 0.2 percent of it
 *  nodes; narrower tracks (`CROWDED`) make it about 102,000 by 94,000, and
 *  halve the height of a 5,000-node dependency graph with 10,844 edges.
 *  The largest diagrams in the test corpus other than those two have under
 *  800 edges, so 2,000 leaves them, and anything drawn by hand, as they
 *  were. Placing nodes in linear segments as well made the service map
 *  smaller still (98,000 by 71,000) but took the dependency graph from 36 s
 *  to more than half an hour, so placement is left alone. */
export const CROWDED_GRAPH_EDGES = 2_000;

/** For graphs above `CROWDED_GRAPH_EDGES`: parallel lines 6 to 8 units
 *  apart instead of 12 to 14, still apart at any zoom a reader can use.
 *  Groups take these from the root, as they take all its spacing (see
 *  `elk-graph.ts`). */
const CROWDED: ElkOptions = {
  'elk.layered.spacing.edgeEdgeBetweenLayers': '6',
  'elk.spacing.edgeEdge': '8',
};

const BRANDES_KOEPF: ElkOptions = {
  'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
  'elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED',
};

/** The spacing of `kind` as ELK options, where it differs. */
function kindSpacing(kind: DiagramKind): ElkOptions {
  const k = KIND_SPACING[kind] ?? {};
  return {
    ...(k.node === undefined ? {} : { 'elk.spacing.nodeNode': String(k.node) }),
    ...(k.rank === undefined
      ? {}
      : { 'elk.layered.spacing.nodeNodeBetweenLayers': String(k.rank) }),
  };
}

const BY_KIND: Partial<Record<DiagramKind, ElkOptions>> = {
  // Big boxes and few edges: balanced placement keeps them compact.
  class: { ...BRANDES_KOEPF, ...kindSpacing('class') },
  er: { ...BRANDES_KOEPF, ...kindSpacing('er') },
  state: kindSpacing('state'),
  network: kindSpacing('network'),
  org: { ...BRANDES_KOEPF, ...kindSpacing('org') },
};

/* The scene draws an arrowhead 10 units long at a stroke of 1.6, growing
   with the square root of the stroke, and rounds each corner with a radius
   of 8. The last run into a node must hold a corner and a head, or the head
   sits on a stretch shorter than itself. */
const HEAD = 10;
const HEAD_STROKE = 1.6;
const CORNER = 8;

/** The room between a node and the first bend of an edge, for the thickest
 *  stroke in the diagram: a corner, a head, and a little air. */
export function edgeRoom(maxStroke: number): number {
  const scale = Math.max(1, Math.sqrt(maxStroke / HEAD_STROKE));
  return Math.max(20, Math.ceil(CORNER + HEAD * scale + 4));
}

/** The options for the root of the graph. */
export function rootOptions(
  kind: DiagramKind | undefined,
  direction: Direction | undefined,
  nodes: number,
  maxStroke = HEAD_STROKE,
  edges = 0
): ElkOptions {
  const room = edgeRoom(maxStroke);
  return {
    ...BASE,
    ...(kind ? BY_KIND[kind] : undefined),
    ...(nodes > LARGE_GRAPH_NODES ? LARGE : undefined),
    ...(nodes > HUGE_GRAPH_NODES ? HUGE : undefined),
    ...(edges > CROWDED_GRAPH_EDGES ? CROWDED : undefined),
    'elk.layered.spacing.edgeNodeBetweenLayers': String(room),
    'elk.direction': ELK_DIRECTION[direction ?? 'TB'],
  };
}
