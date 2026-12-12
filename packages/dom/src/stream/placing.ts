/* Which boxes a writing may move while it is open. Every node it did not
   write is pinned. A node it wrote is pinned too when a person placed,
   sized or turned it, when the text gave its place, when a line that ends
   on it was bent, given end places or a label place by a person (or is a
   person's own line), when it or a line that ends on it is held, when it
   is locked or in a locked group, and when it is a backdrop. The rest
   start where they are and move only to make room. */

import type { DiagramDoc, Id } from '@drawsmith/core';
import { backdropIds, lockedBy } from '@drawsmith/core/document';
import type { StreamBase } from '@drawsmith/core/internal/stream';

type Rec = Record<string, unknown>;

/** A group of fields as the writing's base writes it, to compare. */
function value(el: Rec, fields: readonly string[]): string | undefined {
  const values = fields.map(f => el[f]);
  return values.every(v => v === undefined)
    ? undefined
    : JSON.stringify(values);
}

const PLACE = ['x', 'y'];
const SIZE = ['w', 'h'];
const ANGLE = ['angle'];
const RUN = ['from', 'fromPort', 'fromAt', 'to', 'toPort', 'toAt', 'waypoints'];
const LABEL_AT = ['labelAt', 'labelOffset'];

/** Whether the canvas still has what the writing wrote in `fields`, and
 *  the text did not give a place. */
function untouched(
  base: StreamBase,
  id: Id,
  el: Rec,
  fields: readonly string[]
): boolean {
  const given = base.written.get(id)?.groups.get(fields.join(','));
  return given?.value === value(el, fields);
}

/**
 * The nodes the writing wrote that may make room in `doc`: placed already,
 * by the editor, and pinned by nothing above.
 */
export function mayMakeRoom(
  doc: DiagramDoc,
  base: StreamBase,
  held: ReadonlySet<Id>
): Set<Id> {
  const out = new Set<Id>();
  const backdrops = backdropIds(doc);
  for (const n of doc.nodes) {
    const el = n as unknown as Rec;
    const place = base.written.get(n.id)?.groups.get('x,y');
    if (
      n.x === undefined ||
      place?.by !== 'editor' ||
      held.has(n.id) ||
      backdrops.has(n.id) ||
      lockedBy(doc, n.id) !== undefined ||
      !untouched(base, n.id, el, PLACE) ||
      !untouched(base, n.id, el, SIZE) ||
      !untouched(base, n.id, el, ANGLE)
    )
      continue;
    out.add(n.id);
  }
  for (const e of doc.edges) {
    if (!out.has(e.from) && !out.has(e.to)) continue;
    const el = e as unknown as Rec;
    if (
      held.has(e.id) ||
      !base.written.has(e.id) ||
      !untouched(base, e.id, el, RUN) ||
      !untouched(base, e.id, el, LABEL_AT)
    ) {
      out.delete(e.from);
      out.delete(e.to);
    }
  }
  return out;
}
