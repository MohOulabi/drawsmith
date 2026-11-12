/* ELK option sets for layered layout, per diagram kind and graph size. The
   values were measured on the test corpus: they give the group order and
   label placement readers expect, and switch to cheaper strategies where
   the default ones cost ten times more. */

import type { DiagramKind, Direction } from '../model/types';
import type { ElkOptions } from './elk-types';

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
  'elk.spacing.nodeNode': '40',
  'elk.layered.spacing.nodeNodeBetweenLayers': '56',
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

const BRANDES_KOEPF: ElkOptions = {
  'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
  'elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED',
};

const BY_KIND: Partial<Record<DiagramKind, ElkOptions>> = {
  // Big boxes and few edges: balanced placement keeps them compact.
  class: {
    ...BRANDES_KOEPF,
    'elk.spacing.nodeNode': '48',
    'elk.layered.spacing.nodeNodeBetweenLayers': '64',
  },
  er: {
    ...BRANDES_KOEPF,
    'elk.spacing.nodeNode': '44',
    'elk.layered.spacing.nodeNodeBetweenLayers': '72',
  },
  state: { 'elk.layered.spacing.nodeNodeBetweenLayers': '48' },
  network: {
    'elk.spacing.nodeNode': '36',
    'elk.layered.spacing.nodeNodeBetweenLayers': '64',
  },
  org: {
    ...BRANDES_KOEPF,
    'elk.spacing.nodeNode': '28',
    'elk.layered.spacing.nodeNodeBetweenLayers': '48',
  },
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
  maxStroke = HEAD_STROKE
): ElkOptions {
  const room = edgeRoom(maxStroke);
  return {
    ...BASE,
    ...(kind ? BY_KIND[kind] : undefined),
    ...(nodes > LARGE_GRAPH_NODES ? LARGE : undefined),
    ...(nodes > HUGE_GRAPH_NODES ? HUGE : undefined),
    'elk.layered.spacing.edgeNodeBetweenLayers': String(room),
    'elk.direction': ELK_DIRECTION[direction ?? 'TB'],
  };
}
