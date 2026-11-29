/* Which nodes are backdrops. The scene, the diagram index, layout,
   routing and the editor all ask here, so a node is drawn, hit, laid out
   and routed round by one answer. */

import { membersOf } from './region';
import type { DiagramDoc, Id } from './types';

const NONE: ReadonlySet<Id> = new Set();

const KNOWN = new WeakMap<DiagramDoc, ReadonlySet<Id>>();

/** Whether a document is a sequence diagram: its kind says so, or the
 *  canvas holds a message or a lifeline of its own. A lifeline or message
 *  inside a region is the region's, whose rule says how it is drawn.
 *  @internal */
export function isSequenceDoc(doc: DiagramDoc): boolean {
  if (doc.kind === 'sequence') return true;
  // Which elements the canvas holds is read from its members alone, and
  // each node's shape from the document itself.
  const at = membersOf(doc).at;
  return (
    doc.nodes.some(n => n.shape === 'lifeline' && !at.has(n.id)) ||
    doc.edges.some(
      e =>
        e.variant === 'message' &&
        !at.has(e.id) &&
        !at.has(e.from) &&
        !at.has(e.to)
    )
  );
}

/**
 * The ids of the nodes of `doc` drawn as backdrops: those that say
 * `backdrop: true`, in a document that is not a sequence diagram (which
 * ignores the field), and not in a region whose rule is `sequence`, which
 * ignores it too. Empty for most documents. Read once per document
 * object, which is never changed in place.
 */
export function backdropIds(doc: DiagramDoc): ReadonlySet<Id> {
  const known = KNOWN.get(doc);
  if (known) return known;
  const out = new Set<Id>();
  const plan = membersOf(doc);
  for (const n of doc.nodes)
    if (n.backdrop === true && plan.at.get(n.id)?.rule !== 'sequence')
      out.add(n.id);
  const ids = out.size > 0 && !isSequenceDoc(doc) ? out : NONE;
  KNOWN.set(doc, ids);
  return ids;
}

/** Whether the node `id` is drawn as a backdrop in `doc`: beneath the
 *  edges, out of their way, and left where it is by layout. */
export function isBackdrop(doc: DiagramDoc, id: Id): boolean {
  return backdropIds(doc).has(id);
}
