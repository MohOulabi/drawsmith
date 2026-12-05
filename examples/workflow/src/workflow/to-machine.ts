// A second way to run a drawn workflow: translate it into the format of an
// engine you already use, and let that engine run it. Here the format is a
// plain state machine, written by hand in the shape engines such as XState
// take (`id`, `initial`, `states`, each with `on` by event name, `always`
// for a state passed over, `type: 'final'` for an end), with no dependency
// on any engine. Each step is a state; the name of each output it can
// leave by is an event, and the line from that output is the transition.
// A loop in the drawing is a loop in the machine and needs nothing more.

import {
  type DiagramDoc,
  type DiagramEdge,
  type Id,
  SIDES,
} from '@drawsmith/core';
import { readGraph } from '@drawsmith/core/graph';
import type { StepSettings } from '@drawsmith/workflow';
import { isOff, type OrderStepTypes, type StepTypeName } from './step-types';

/** The side ins sit on and the side outs sit on, by the flow's way. */
const SIDES_BY_WAY = {
  LR: ['left', 'right'],
  RL: ['right', 'left'],
  TB: ['top', 'bottom'],
  BT: ['bottom', 'top'],
} as const;
const SIDE_NAMES: readonly string[] = SIDES;

/**
 * The out each line leaves a step by, read as the types read it: no port
 * is the first out, a port it names is that out, and a side is read by the
 * way the flow runs (the outs' side the first out with room once the lines
 * that name their outs are counted, the ins' side none, the two others the
 * first out). Its other end must be at an in the same way.
 */
function outsOf(stepTypes: OrderStepTypes, doc: DiagramDoc): Map<Id, string> {
  const [inSide, outSide] = SIDES_BY_WAY[stepTypes.direction];
  const byId = new Map(doc.nodes.map(n => [n.id, n]));
  const held = new Map<string, number>();
  const out = new Map<Id, string>();
  const atIn = (e: DiagramEdge) => {
    const to = byId.get(e.to);
    const ins = to ? stepTypes.portsOf(to).ins : [];
    if (ins.length === 0 || e.toPort === outSide) return false;
    if (e.toPort === undefined || SIDE_NAMES.includes(e.toPort)) return true;
    return ins.some(p => p.name === e.toPort);
  };
  for (const late of [false, true])
    for (const e of doc.edges) {
      const side = SIDE_NAMES.includes(e.fromPort ?? '');
      if (side !== late || !atIn(e)) continue;
      const from = byId.get(e.from);
      const outs = from ? stepTypes.portsOf(from).outs : [];
      let port: string | undefined;
      if (e.fromPort === undefined) port = outs[0]?.name;
      else if (!side)
        port = outs.some(p => p.name === e.fromPort) ? e.fromPort : undefined;
      else if (e.fromPort === inSide) port = undefined;
      else if (e.fromPort !== outSide) port = outs[0]?.name;
      else
        port = (
          outs.find(
            p =>
              p.maxEdges === undefined ||
              (held.get(`${e.from}\n${p.name}`) ?? 0) < p.maxEdges
          ) ?? outs[0]
        )?.name;
      if (port === undefined) continue;
      out.set(e.id, port);
      const key = `${e.from}\n${port}`;
      held.set(key, (held.get(key) ?? 0) + 1);
    }
  return out;
}

/** One step as a state. */
export interface MachineState {
  /** `final` for an end. */
  type?: 'final';
  /** For each output, the state its line reaches; several when one
   *  output has several lines. An output with no line has no event. */
  on?: Record<string, Id | Id[]>;
  /** A step turned off: passed over at once, by its first output. */
  always?: Id;
  /** What the engine's handlers need to do the step's work. */
  meta: { stepType: StepTypeName; name: string; settings: StepSettings };
}

/** A workflow as a state machine. */
export interface MachineConfig {
  id: string;
  /** The first trigger, in document order. */
  initial?: Id;
  states: Record<Id, MachineState>;
  /** Every trigger, for an engine that starts more than one. */
  meta: { starts: Id[] };
}

/** `doc` as a state machine named `id`. Nodes that are not steps are left
 *  out, and so are lines to them. */
export function toMachine(
  stepTypes: OrderStepTypes,
  doc: DiagramDoc,
  id = 'workflow'
): MachineConfig {
  const graph = readGraph(doc);
  const leaves = outsOf(stepTypes, doc);
  const steps = new Map(
    doc.nodes.flatMap(n => {
      const stepType = stepTypes.typeOf(n);
      return stepType ? [[n.id, { node: n, stepType }] as const] : [];
    })
  );
  const states: Record<Id, MachineState> = {};
  for (const [stepId, { node, stepType }] of steps) {
    const outputs = stepTypes.portsOf(node).outs.map(p => p.name);
    const on: Record<string, Id[]> = {};
    for (const link of graph.outgoing(stepId)) {
      if (!steps.has(link.node)) continue;
      const output = leaves.get(link.edge);
      if (output === undefined) continue;
      on[output] = [...(on[output] ?? []), link.node];
    }
    const state: MachineState = {
      meta: {
        stepType,
        name: node.label ?? stepId,
        settings: stepTypes.settingsOf(node),
      },
    };
    if (stepType === 'end') state.type = 'final';
    const first = outputs[0] === undefined ? undefined : on[outputs[0]]?.[0];
    if (isOff(node) && first !== undefined) state.always = first;
    else if (Object.keys(on).length)
      state.on = Object.fromEntries(
        Object.entries(on).map(([event, to]) => [
          event,
          to.length === 1 ? (to[0] as Id) : to,
        ])
      );
    states[stepId] = state;
  }
  const starts = graph.starts.filter(s => steps.get(s)?.stepType === 'trigger');
  return {
    id,
    ...(starts[0] === undefined ? {} : { initial: starts[0] }),
    states,
    meta: { starts },
  };
}
