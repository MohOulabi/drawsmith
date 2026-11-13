// Which lines a workflow allows, as one connection rule the editor asks
// while a line is dragged, when an end is moved and for Alt+C. Each answer
// names its reason, in the page's words, so the canvas can show it.

import type { DiagramDoc, DiagramNode, Id } from '@drawsmith/core';
import type { ConnectionRule } from '@drawsmith/react/edit';
import { INPUT, KIND_INFO, kindOf } from './kinds';

/** Why a line is refused, one sentence each. */
export interface Reasons {
  triggerInput: string;
  endOutput: string;
  outputToInput: string;
  outputUsed: string;
  itself: string;
  loop: string;
}

/** Whether a line from `from` back to `to` would close a loop with no wait
 *  step in it: a way from `to` to `from` along existing lines (but the one
 *  being moved) through steps that are not waits. */
function loopWithoutWait(
  doc: DiagramDoc,
  from: Id,
  to: Id,
  moving: Id | undefined
): boolean {
  const byId = new Map(doc.nodes.map(n => [n.id, n]));
  const waits = (id: Id) => kindOf(byId.get(id)) === 'wait';
  if (waits(from) || waits(to)) return false;
  const seen = new Set<Id>([to]);
  const queue: Id[] = [to];
  while (queue.length) {
    const at = queue.shift() as Id;
    if (at === from) return true;
    for (const e of doc.edges)
      if (e.id !== moving && e.from === at && !seen.has(e.to) && !waits(e.to)) {
        seen.add(e.to);
        queue.push(e.to);
      }
  }
  return false;
}

/** The middles of a box's sides, which every node offers; a step's own
 *  points are its input and its outputs. */
const SIDES = ['top', 'right', 'bottom', 'left'];
const named = (port: string | undefined): boolean =>
  port !== undefined && !SIDES.includes(port);

/**
 * The workflow's connection rule. A line leaves an output point and
 * arrives at an input point. When the person drops a line on a step's
 * body (no point), the rule says no without a reason, and the editor takes
 * the nearest point the rule allows on it.
 */
export function workflowRule(reasons: Reasons): ConnectionRule {
  return ({ from, to, edge, doc, dragging }) => {
    const node = (id: Id): DiagramNode | undefined =>
      doc.nodes.find(n => n.id === id);
    const fromKind = kindOf(node(from.id));
    const toKind = kindOf(node(to.id));
    const no = (reason: string) => ({ allowed: false, reason });
    if (!fromKind || !toKind) return true;
    if (from.id === to.id) return no(reasons.itself);
    if (toKind === 'trigger') return no(reasons.triggerInput);
    if (fromKind === 'end') return no(reasons.endOutput);
    // A body, or the middle of a side, for the end being chosen: no
    // reason, so the editor looks for a step's own point there. The other
    // end must be one already.
    const [chosen, fixed] = dragging === 'to' ? [to, from] : [from, to];
    if (!named(fixed.port)) return no(reasons.outputToInput);
    if (!named(chosen.port)) return false;
    if (
      !KIND_INFO[fromKind].outputs.includes(from.port ?? '') ||
      to.port !== INPUT
    )
      return no(reasons.outputToInput);
    const used = doc.edges.some(
      e => e.from === from.id && e.fromPort === from.port && e.id !== edge?.id
    );
    if (used) return no(reasons.outputUsed);
    if (loopWithoutWait(doc, from.id, to.id, edge?.id)) return no(reasons.loop);
    return true;
  };
}
