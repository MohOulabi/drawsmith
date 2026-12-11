// A second way to run a drawn workflow: translate it into the format of an
// engine you already use, and let that engine run it. Here the format is a
// plain state machine, written by hand in the shape engines such as XState
// take (`id`, `initial`, `states`, each with `on` by event name, `always`
// for a state passed over, `type: 'final'` for an end), with no dependency
// on any engine. Each step is a state; the name of each output it can
// leave by is an event, and the line from that output is the transition.
// A loop in the drawing is a loop in the machine and needs nothing more.

import type { DiagramDoc, Id } from '@drawsmith/core';
import { readGraph } from '@drawsmith/core/graph';
import type { StepSettings } from '@drawsmith/workflow';
import { isOff, type OrderStepTypes, type StepTypeName } from './step-types';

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
  // A step with ins and nothing connected to them is waiting, not a start.
  const graph = readGraph(doc, {
    hasIns: n => stepTypes.portsOf(n).ins.length > 0,
  });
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
      // The out the line leaves by, read as the runner reads it.
      const output = stepTypes.lineOf(doc, link.edge)?.fromPort;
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
  const starts = graph.starts.filter(s => steps.has(s));
  return {
    id,
    ...(starts[0] === undefined ? {} : { initial: starts[0] }),
    states,
    meta: { starts },
  };
}
