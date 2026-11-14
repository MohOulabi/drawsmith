// The workflow's own delete, which keeps the flow joined: a step taken out
// of a chain leaves the steps either side connected. The editor's delete
// stays one plain delete; this is a command of the page's own
// (`custom:deleteSteps`), bound to Delete and Backspace in its keys.
//
// For each way into the deleted steps from outside, it follows the chain
// of deleted steps that have exactly one line in and one line out, and
// joins the line in to where the chain's last line goes: the line keeps
// its source, its output, its look and its label, and takes the far
// end's step and input. It joins only when the workflow's connection
// rules (the store's `canConnect`) allow that line in the document as the
// delete leaves it, and when no such line is there already; otherwise the
// steps go as a plain delete takes them. All of it is one undo step, and
// the order the steps were selected in changes nothing.

import type { DiagramDoc, DiagramEdge, Id } from '@drawsmith/core';
import {
  applyOps,
  type CanConnect,
  type Command,
  type CommandEntry,
  deleteElements,
  type Op,
  type TargetArgs,
} from '@drawsmith/core/edit';
import { type GraphLink, readGraph } from '@drawsmith/core/graph';

/** The command's name, as the keys and a palette name it. */
export const DELETE_STEPS = 'custom:deleteSteps';

/** Whether `canConnect` says yes; a rule that throws counts as yes, as it
 *  does everywhere in the editor. */
function allowed(
  canConnect: CanConnect | undefined,
  question: Parameters<CanConnect>[0]
): boolean {
  if (!canConnect) return true;
  try {
    const answer = canConnect(question);
    return typeof answer === 'boolean' ? answer : answer.allowed;
  } catch {
    return true;
  }
}

/** Deletes the selection (or `ids`), joining the flow across each deleted
 *  chain of steps with one line in and one out. */
export const deleteSteps: Command<TargetArgs> = (ctx, args) => {
  // The editor's switch for deleting holds for this delete too.
  if (ctx.policy.abilities?.delete === false && !ctx.ignorePolicy)
    return { ops: [] };
  const plain = deleteElements(ctx, args);
  if (plain.ops.length === 0) return plain;
  const doc = ctx.doc;
  const after = applyOps(doc, plain.ops);
  if (!after.ok) return plain;
  // What the plain delete takes: the steps it removes, and the lines
  // named to go, which are never joined (other lines at removed steps go
  // with them unless joined).
  const kept = new Set(after.doc.nodes.map(n => n.id));
  const gone = (id: Id) => !kept.has(id);
  const named = new Set(args.ids ?? ctx.selection);
  const graph = readGraph(doc);
  const read = new Set(graph.edges);
  const lines = new Map(doc.edges.map(e => [e.id, e]));

  // Each line from a step that stays into one that goes, in document
  // order, followed along the chain of deleted steps with one line in and
  // one out to the first step that stays.
  const ops: Op[] = [];
  let next: DiagramDoc = after.doc;
  for (const line of doc.edges) {
    if (!read.has(line.id) || named.has(line.id)) continue;
    if (gone(line.from) || !gone(line.to)) continue;
    let at = line.to;
    const seen = new Set<Id>();
    let last: DiagramEdge | undefined;
    while (!seen.has(at) && gone(at)) {
      seen.add(at);
      const outs = graph.outgoing(at);
      if (graph.incoming(at).length !== 1 || outs.length !== 1) {
        last = undefined;
        break;
      }
      last = lines.get((outs[0] as GraphLink).edge);
      if (!last || named.has(last.id)) {
        last = undefined;
        break;
      }
      at = last.to;
    }
    if (!last || gone(at)) continue;
    const to = last.to;
    const toPort = last.toPort;
    if (
      next.edges.some(
        e =>
          e.from === line.from &&
          e.fromPort === line.fromPort &&
          e.to === to &&
          e.toPort === toPort
      )
    )
      continue;
    const question = {
      from: { id: line.from, port: line.fromPort },
      to: { id: to, port: toPort },
      dragging: 'to' as const,
      doc: next,
    };
    if (!allowed(ctx.policy.canConnect, question)) continue;
    // Setting an end drops its port unless given, its place and the bends.
    ops.push({
      op: 'update',
      id: line.id,
      set: toPort === undefined ? { to } : { to, toPort },
    });
    const { toAt: _at, waypoints: _bends, toPort: _port, ...rest } = line;
    next = {
      ...next,
      edges: [
        ...next.edges,
        { ...rest, to, ...(toPort === undefined ? {} : { toPort }) },
      ],
    };
  }
  if (ops.length === 0) return plain;
  // The joins first: a line that no longer ends on a deleted step is not
  // taken with it.
  return { ...plain, ops: [...ops, ...plain.ops] };
};

/** The page's commands, for the editor's `commands`. */
export function workflowCommands(label: string): readonly CommandEntry[] {
  return [{ name: DELETE_STEPS, run: deleteSteps, label }];
}
