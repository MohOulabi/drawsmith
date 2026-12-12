/* The connection rule: which lines may join two steps, as the one
   `canConnect` the editor asks while a line is dragged, when an end is
   moved and for every command that connects. Each no names its reason in
   the types' words. */

import type { DiagramNode, Id } from '@drawsmith/core';
import type { CanConnect } from '@drawsmith/core/edit';
import { isSideName, readEnd, readFlow } from './flow';
import { findLoop } from './loop';
import type {
  RefusalAbout,
  StepConnectRefusal,
  StepIn,
  StepOut,
  StepTypes,
} from './types';

/** A step's name in the words: its label, or its type's words. */
export function stepName(stepTypes: StepTypes, node: DiagramNode): string {
  const stepType = stepTypes.typeOf(node);
  return (
    node.label ||
    (stepType === undefined ? node.id : stepTypes.labelOf(stepType))
  );
}

/** Whether an out's type fits what an in accepts. */
export function fits(out: StepOut, into: StepIn): boolean {
  if (out.type === undefined || into.accepts === undefined) return true;
  const accepts: readonly string[] =
    typeof into.accepts === 'string' ? [into.accepts] : into.accepts;
  return accepts.includes(out.type);
}

/** The connection rule of `stepTypes`, with loops refused under `none`. */
export function stepCanConnect(
  stepTypes: StepTypes,
  loops: 'any' | 'none'
): CanConnect {
  return ({ from, to, edge, doc, dragging }) => {
    const node = (id: Id) => doc.nodes.find(n => n.id === id);
    const a = node(from.id);
    const b = node(to.id);
    const fromType = stepTypes.typeOf(a);
    const toType = stepTypes.typeOf(b);
    if (!a || !b || fromType === undefined || toType === undefined) return true;
    const pa = stepTypes.portsOf(a);
    const pb = stepTypes.portsOf(b);
    const refuse = (
      reason: StepConnectRefusal,
      fromPort?: string,
      toPort?: string,
      full?: 'from' | 'to'
    ) => {
      const about: RefusalAbout = {
        from: stepName(stepTypes, a),
        to: stepName(stepTypes, b),
        fromPort:
          fromPort === undefined ? '' : stepTypes.labelOf(fromType, fromPort),
        toPort: toPort === undefined ? '' : stepTypes.labelOf(toType, toPort),
        ...(full ? { full } : {}),
      };
      return {
        allowed: false,
        reason: stepTypes.labels.refusals[reason](about),
      };
    };
    if (from.id === to.id) return refuse('itself');
    if (pb.ins.length === 0) return refuse('into-start');
    if (pa.outs.length === 0) return refuse('out-of-final');
    // A body or a side for the end being chosen: no reason, so the editor
    // takes the nearest port it allows there and stores it by name, and
    // a refusal it shows is that port's own. The end not being chosen is
    // read by the table below, sides included.
    const chosen = dragging === 'to' ? to : from;
    if (chosen.port === undefined || isSideName(chosen.port)) return false;
    // Each end at a port: the one it names, the first for the end not
    // being chosen when it names none, and a side read by the flow's way.
    // A line being moved is not counted.
    const flow = readFlow(stepTypes, doc);
    const held = (list: readonly { id: Id }[]) =>
      list.filter(e => e.id !== edge?.id).length;
    const fromPort = readEnd(
      stepTypes.direction,
      'from',
      from.port,
      pa.outs,
      p => held(flow.out(from.id, p))
    );
    const toPort = readEnd(stepTypes.direction, 'to', to.port, pb.ins, p =>
      held(flow.in(to.id, p))
    );
    const out = pa.outs.find(p => p.name === fromPort);
    const into = pb.ins.find(p => p.name === toPort);
    if (!out || !into)
      return refuse('direction', fromPort ?? from.port, toPort ?? to.port);
    if (!fits(out, into)) return refuse('type', out.name, into.name);
    if (
      out.maxEdges !== undefined &&
      held(flow.out(from.id, out.name)) >= out.maxEdges
    )
      return refuse('full', out.name, into.name, 'from');
    if (
      into.maxEdges !== undefined &&
      held(flow.in(to.id, into.name)) >= into.maxEdges
    )
      return refuse('full', out.name, into.name, 'to');
    if (
      loops === 'none' &&
      findLoop(doc, from.id, to.id, edge ? { without: edge.id } : {})
    )
      return refuse('loop', out.name, into.name);
    return true;
  };
}
