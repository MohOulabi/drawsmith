/* The host's say on what comes into an editor and what leaves it: the
   store's `onImport` and `onExport` (`EditPolicy`), asked in one place. */

import { coerceDoc, type DiagramDoc } from '@drawsmith/core';
import type {
  EditPolicy,
  ExportEvent,
  ImportEvent,
} from '@drawsmith/core/edit';

/** What `policy.onImport` says of `event`: the document to bring in,
 *  read through `coerceDoc`, or false when it refuses or throws. With no
 *  `onImport`, the document as it came. */
export function admitImport(
  policy: EditPolicy,
  event: ImportEvent
): DiagramDoc | false {
  const ask = policy.onImport;
  if (!ask) return event.doc;
  try {
    const out = ask(event);
    return out === false ? false : coerceDoc(out).doc;
  } catch {
    return false;
  }
}

/** What `policy.onExport` says of `event`: the document to let out, or
 *  false when it refuses or throws. With no `onExport`, the document as
 *  it is. */
export function admitExport(
  policy: EditPolicy,
  event: ExportEvent
): DiagramDoc | false {
  const ask = policy.onExport;
  if (!ask) return event.doc;
  try {
    const out = ask({ ...event, doc: JSON.parse(JSON.stringify(event.doc)) });
    return out === false ? false : coerceDoc(out).doc;
  } catch {
    return false;
  }
}
