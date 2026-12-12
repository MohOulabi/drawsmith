/* A delete that keeps the flow joined: a step taken out of a chain leaves
   the steps either side connected. The editor's own delete stays one plain
   delete; this is a command a host opts into and binds to its delete keys.

   For each line from outside into the deleted steps, it follows the chain
   of deleted steps that have exactly one line in and one line out, and
   joins the line in to where the chain's last line goes: the line keeps its
   source, its port, its look and its label, and takes the far end's step
   and port. It joins only where the store's `canConnect` allows that line
   in the document as the delete leaves it, and where no such line is there
   already; otherwise the steps go as a plain delete takes them. All of it
   is one undo step, and the order the steps were selected in changes
   nothing. */

import type { DiagramDoc, DiagramEdge, Id } from '@drawsmith/core';
import {
  applyOps,
  type CanConnect,
  type CanConnectQuestion,
  type Command,
  connectRuleOf,
  type DeleteArgs,
  deleteElements,
  type KindCommand,
  type Op,
  type TargetArgs,
} from '@drawsmith/core/edit';
import { type GraphLink, readGraph } from '@drawsmith/core/graph';

/** The command's name, for a host's `commands` and its key bindings. */
export const DELETE_AND_JOIN = 'custom:workflow/deleteAndJoin' as const;

/** Whether `canConnect` says yes; a rule that throws counts as yes, as it
 *  does everywhere in the editor. */
function allowed(
  canConnect: CanConnect | undefined,
  question: CanConnectQuestion
): boolean {
  if (!canConnect) return true;
  try {
    const answer = canConnect(question);
    return typeof answer === 'boolean' ? answer : answer.allowed;
  } catch {
    return true;
  }
}

/**
 * Deletes the selection (or `ids`) as `deleteElements` does, joining the
 * flow across each deleted chain of nodes with one line in and one line
 * out. Opt in by listing it in `commands` with `needs: ['delete']`, so the
 * delete switch governs it as it does the built-in delete, and bind the
 * delete keys to it, or give the workflow's kind `deleteAndJoinKindCommand`.
 */
export const deleteAndJoin: Command<TargetArgs> = (ctx, args) => {
  const plain = deleteElements(ctx, args);
  if (plain.ops.length === 0) return plain;
  const doc = ctx.doc;
  const after = applyOps(doc, plain.ops);
  if (!after.ok) return plain;
  // What the plain delete takes: the nodes it removes, and the lines
  // named to go, which are never joined.
  const kept = new Set(after.doc.nodes.map(n => n.id));
  const gone = (id: Id) => !kept.has(id);
  const named = new Set(args.ids ?? ctx.selection);
  const graph = readGraph(doc);
  const read = new Set(graph.edges);
  const lines = new Map(doc.edges.map(e => [e.id, e]));

  // The editor's rule, and the rules of the kinds the line is in.
  const rule = connectRuleOf(ctx.policy.canConnect, ctx.kinds);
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
    const question: CanConnectQuestion = {
      from: { id: line.from, port: line.fromPort },
      to: { id: to, port: toPort },
      dragging: 'to',
      doc: next,
    };
    if (!allowed(rule, question)) continue;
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
  // The joins first: a line that no longer ends on a deleted node is not
  // taken with it.
  return { ...plain, ops: [...ops, ...plain.ops] };
};

/**
 * The delete that keeps the flow joined, as a kind's own form of the
 * built-in delete: given a workflow's kind as its `deleteElements`, it
 * runs in the built-in's place whenever everything deleted lies in the
 * workflow, whatever deleted it (a key, a menu, a cut), and the delete
 * switch governs it as it does the built-in.
 *
 * ```ts
 * const kind = defineKind({
 *   extends: steps.kind,
 *   name: steps.kind.name,
 *   commands: { deleteElements: deleteAndJoinKindCommand },
 * });
 * ```
 */
export const deleteAndJoinKindCommand: KindCommand<DeleteArgs> = {
  run: (ctx, args) => deleteAndJoin(ctx, args),
};
