/* The flow of a document: its steps and the edges between their ports.
   The connection rule, the rules and the runner all read a document this
   one way, so they never disagree about which edge is in the flow. */

import {
  type DiagramDoc,
  type DiagramNode,
  type Direction,
  type Id,
  SIDES,
  type Side,
} from '@drawsmith/core';
import { readGraph } from '@drawsmith/core/graph';
import type { StepPorts, StepTypes } from './types';

/** One step of a flow. */
export interface FlowStep {
  readonly node: DiagramNode;
  readonly stepType: string;
  /** The node's place in `doc.nodes`. */
  readonly index: number;
  readonly ports: StepPorts;
}

/** An edge in the flow, with both its ports named. */
export interface FlowEdge {
  readonly id: Id;
  readonly from: Id;
  readonly fromPort: string;
  readonly to: Id;
  readonly toPort: string;
}

/** A document read as a flow.
 *  @internal */
export interface Flow {
  /** The steps, in document order. */
  readonly steps: ReadonlyMap<Id, FlowStep>;
  /** The edges in the flow, in document order. */
  readonly edges: readonly FlowEdge[];
  /** The edges leaving a step by a port, in document order. */
  out(step: Id, port: string): readonly FlowEdge[];
  /** The edges arriving at a step's port, in document order. */
  in(step: Id, port: string): readonly FlowEdge[];
}

const SIDE_NAMES: readonly string[] = SIDES;

/** The side ins sit on and the side outs sit on, by the flow's way.
 *  @internal */
export const SIDES_BY_DIRECTION: Readonly<
  Record<Direction, readonly [Side, Side]>
> = {
  LR: ['left', 'right'],
  RL: ['right', 'left'],
  TB: ['top', 'bottom'],
  BT: ['bottom', 'top'],
};

/** Whether `port` names one of the four sides.
 *  @internal */
export function isSideName(port: string | undefined): port is Side {
  return port !== undefined && SIDE_NAMES.includes(port);
}

/** A port with the most lines it holds. */
interface Room {
  readonly name: string;
  readonly maxEdges?: number;
}

/**
 * The port one end of a line is at, among a step's outs (`end` is `from`)
 * or its ins (`end` is `to`), or null when the end is not at one, which
 * keeps the line out of the flow. No port: the first. A port it names:
 * that one, when the step has it. A side, under the flow's `direction`:
 * on the side the end's own ports sit on, the first with room (`held`
 * counts a port's lines), or the first when none has room; on the other
 * ports' side, none; on the two sides across the flow, the first.
 * @internal
 */
export function readEnd(
  direction: Direction,
  end: 'from' | 'to',
  port: string | undefined,
  ports: readonly Room[],
  held: (port: string) => number = () => 0
): string | null {
  if (port === undefined) return ports[0]?.name ?? null;
  if (!isSideName(port)) return ports.some(p => p.name === port) ? port : null;
  const [inSide, outSide] = SIDES_BY_DIRECTION[direction];
  const [own, other] = end === 'from' ? [outSide, inSide] : [inSide, outSide];
  if (port === other) return null;
  if (port !== own) return ports[0]?.name ?? null;
  const free = ports.find(
    p => p.maxEdges === undefined || held(p.name) < p.maxEdges
  );
  return (free ?? ports[0])?.name ?? null;
}

/**
 * Reads `doc` as a flow of `stepTypes`' steps. An edge is in it when
 * `readGraph` reads it, both its ends are steps, and each end is at a port
 * by `readEnd`: an out of the one and an in of the other. An end on the
 * side its ports sit on is given the first port with room once the lines
 * that name their ports are counted, in document order.
 * @internal
 */
export function readFlow(stepTypes: StepTypes, doc: DiagramDoc): Flow {
  const steps = new Map<Id, FlowStep>();
  doc.nodes.forEach((node, index) => {
    const stepType = stepTypes.typeOf(node);
    if (stepType !== undefined && !steps.has(node.id))
      steps.set(node.id, {
        node,
        stepType,
        index,
        ports: stepTypes.portsOf(node),
      });
  });
  const read = new Set(readGraph(doc).edges);
  const outs = new Map<string, FlowEdge[]>();
  const ins = new Map<string, FlowEdge[]>();
  const key = (step: Id, port: string) => `${step}\n${port}`;
  const add = (map: Map<string, FlowEdge[]>, k: string, e: FlowEdge) => {
    const list = map.get(k);
    if (list) list.push(e);
    else map.set(k, [e]);
  };
  const placed = new Map<Id, FlowEdge>();
  const place = (e: FlowEdge) => {
    placed.set(e.id, e);
    add(outs, key(e.from, e.fromPort), e);
    add(ins, key(e.to, e.toPort), e);
  };
  const direction = stepTypes.direction;
  // Lines whose ends name their ports first, then those on a side, which
  // take the first port with room among what is placed.
  for (const late of [false, true])
    for (const e of doc.edges) {
      if (!read.has(e.id)) continue;
      const a = steps.get(e.from);
      const b = steps.get(e.to);
      if (!a || !b) continue;
      if (isSideName(e.fromPort) || isSideName(e.toPort)) {
        if (!late) continue;
      } else if (late) continue;
      const fromPort = readEnd(
        direction,
        'from',
        e.fromPort,
        a.ports.outs,
        p => outs.get(key(e.from, p))?.length ?? 0
      );
      const toPort = readEnd(
        direction,
        'to',
        e.toPort,
        b.ports.ins,
        p => ins.get(key(e.to, p))?.length ?? 0
      );
      if (fromPort === null || toPort === null) continue;
      place({ id: e.id, from: e.from, fromPort, to: e.to, toPort });
    }
  // Every list in document order.
  const order = new Map(doc.edges.map((e, i) => [e.id, i]));
  const byDoc = (x: FlowEdge, y: FlowEdge) =>
    (order.get(x.id) ?? 0) - (order.get(y.id) ?? 0);
  for (const list of [...outs.values(), ...ins.values()]) list.sort(byDoc);
  return {
    steps,
    edges: [...placed.values()].sort(byDoc),
    out: (step, port) => outs.get(key(step, port)) ?? [],
    in: (step, port) => ins.get(key(step, port)) ?? [],
  };
}
