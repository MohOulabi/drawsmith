/* Which nodes are activation bars. */

import type { DiagramNode, Id } from './types';

/** Whether `node` is an activation bar: pinned to a lifeline for a range
 *  of messages, and neither a note nor a fragment. `nodes` finds the
 *  lifeline it names. A bar is painted with its lifeline, after the
 *  message lines and beneath every word of the diagram.
 *  @internal */
export function isActivationBar(
  node: DiagramNode,
  nodes: ReadonlyMap<Id, DiagramNode>
): boolean {
  return (
    node.lifeline !== undefined &&
    node.messageRange !== undefined &&
    node.shape !== 'note' &&
    node.shape !== 'fragment' &&
    nodes.get(node.lifeline)?.shape === 'lifeline'
  );
}
