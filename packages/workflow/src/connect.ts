/* The connection rule: which lines may join two steps, as the one
   `canConnect` the editor asks while a line is dragged, when an end is
   moved and for every command that connects. Each no names its reason in
   the kinds' words. */

import type { DiagramNode, Id } from '@drawsmith/core';
import type { CanConnect } from '@drawsmith/core/edit';
import { isSideName, readEnd, readFlow } from './flow';
import { findLoop } from './loop';
import type {
  ConnectRefusal,
  RefusalAbout,
  StepIn,
  StepKinds,
  StepOut,
} from './types';

/** A step's name in the words: its label, or its kind's words. */
export function stepName(kinds: StepKinds, node: DiagramNode): string {
  const kind = kinds.kindOf(node);
  return node.label || (kind === undefined ? node.id : kinds.labelOf(kind));
}

/** Whether an out's type fits what an in accepts. */
export function fits(out: StepOut, into: StepIn): boolean {
  if (out.type === undefined || into.accepts === undefined) return true;
  const accepts: readonly string[] =
    typeof into.accepts === 'string' ? [into.accepts] : into.accepts;
  return accepts.includes(out.type);
}

/** The connection rule of `kinds`, with loops refused under `none`. */
export function stepCanConnect(
  kinds: StepKinds,
  loops: 'any' | 'none'
): CanConnect {
  return ({ from, to, edge, doc, dragging }) => {
    const node = (id: Id) => doc.nodes.find(n => n.id === id);
    const a = node(from.id);
    const b = node(to.id);
    const fromKind = kinds.kindOf(a);
    const toKind = kinds.kindOf(b);
    if (!a || !b || fromKind === undefined || toKind === undefined) return true;
    const pa = kinds.portsOf(a);
    const pb = kinds.portsOf(b);
    const refuse = (
      reason: ConnectRefusal,
      fromPort?: string,
      toPort?: string,
      full?: 'from' | 'to'
    ) => {
      const about: RefusalAbout = {
        from: stepName(kinds, a),
        to: stepName(kinds, b),
        fromPort:
          fromPort === undefined ? '' : kinds.labelOf(fromKind, fromPort),
        toPort: toPort === undefined ? '' : kinds.labelOf(toKind, toPort),
        ...(full ? { full } : {}),
      };
      return { allowed: false, reason: kinds.labels.refusals[reason](about) };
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
    const flow = readFlow(kinds, doc);
    const held = (list: readonly { id: Id }[]) =>
      list.filter(e => e.id !== edge?.id).length;
    const fromPort = readEnd(kinds.direction, 'from', from.port, pa.outs, p =>
      held(flow.out(from.id, p))
    );
    const toPort = readEnd(kinds.direction, 'to', to.port, pb.ins, p =>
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
