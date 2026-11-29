import { type DiagramNode, SIDES, type Side } from '../model';
import { isSide } from '../model/constants';
import { validPorts } from './check';
import type { ShapeRegistry } from './registry';
import type { ShapeBox, ShapeDefinition, ShapePort } from './types';

/** Where an edge attaches, in canvas units. */
export interface PortAnchor {
  /** A side, or the name of a port the shape defines. */
  name: string;
  x: number;
  y: number;
  /** The direction an edge should leave in. Absent: the router chooses. */
  dir?: Side;
}

/** Side anchors sit at the middle of each side of the box. */
const SIDE_AT: Record<Side, readonly [number, number]> = {
  top: [0.5, 0],
  right: [1, 0.5],
  bottom: [0.5, 1],
  left: [0, 0.5],
};

/** The node's box in canvas units: its position (0,0 when layout has not
 *  placed it yet) and its size, or the shape's default size. */
export function shapeBox(registry: ShapeRegistry, node: DiagramNode): ShapeBox {
  const { size } = registry.get(node.shape);
  return {
    x: node.x ?? 0,
    y: node.y ?? 0,
    w: node.w ?? size.w,
    h: node.h ?? size.h,
  };
}

/**
 * The named ports of a node's shape, as the definition declares them for this
 * node. Never throws: ports that break the rules, repeats and a ports
 * function that throws are left out.
 */
export function shapePorts(
  definition: ShapeDefinition,
  node: DiagramNode
): ShapePort[] {
  const ports = definition.ports;
  if (!ports) return [];
  try {
    const list = typeof ports === 'function' ? ports(node) : ports;
    return Array.isArray(list) ? validPorts(list) : [];
  } catch {
    return [];
  }
}

function place(
  box: ShapeBox,
  name: string,
  fx: number,
  fy: number,
  dir?: Side
) {
  const anchor: PortAnchor = {
    name,
    x: box.x + fx * box.w,
    y: box.y + fy * box.h,
  };
  if (dir) anchor.dir = dir;
  return anchor;
}

/**
 * Where an edge naming `port` attaches to `node`: a side, or a named port of
 * its shape. Undefined when the port is absent or the shape does not define
 * it, which means the router chooses.
 */
export function resolvePort(
  registry: ShapeRegistry,
  node: DiagramNode,
  port: string | undefined
): PortAnchor | undefined {
  if (port === undefined) return undefined;
  const box = shapeBox(registry, node);
  if (isSide(port)) {
    const [fx, fy] = SIDE_AT[port];
    return place(box, port, fx, fy, port);
  }
  const p = shapePorts(registry.get(node.shape), node).find(
    q => q.name === port
  );
  return p && place(box, p.name, p.x, p.y, p.dir);
}

/** Whether `node` is drawn as a fork or join bar, which takes lines only
 *  along its two long sides. */
export function isBar(node: DiagramNode): boolean {
  return node.shape === 'bar';
}

/** The two long sides of a bar at `box`: top and bottom for a bar as wide
 *  as it is tall or wider, left and right for a taller one. */
export function longSides(box: {
  w: number;
  h: number;
}): readonly [Side, Side] {
  return box.w >= box.h ? ['top', 'bottom'] : ['left', 'right'];
}

/** Every anchor of a node: the four sides (a bar's two long sides only),
 *  then its shape's named ports. */
export function nodeAnchors(
  registry: ShapeRegistry,
  node: DiagramNode
): PortAnchor[] {
  const box = shapeBox(registry, node);
  const sides = isBar(node) ? longSides(box) : SIDES;
  const out = sides.map(s => place(box, s, SIDE_AT[s][0], SIDE_AT[s][1], s));
  for (const p of shapePorts(registry.get(node.shape), node))
    out.push(place(box, p.name, p.x, p.y, p.dir));
  return out;
}
