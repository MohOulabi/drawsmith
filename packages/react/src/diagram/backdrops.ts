// The backdrops of the document a viewer shows, for the parts of the view
// that draw them apart from other nodes (the far-away drawing, a host's
// content). The viewer loads the engine only to draw, so the answer comes
// from the engine's own function once it is loaded, and only for a
// document that has a node marked as one.

import type { DiagramDoc, Id } from '@drawsmith/core';
import { useEffect, useState } from 'react';

/** The ids `backdropIds` gives for `doc`; undefined until known, and for
 *  a document with no node marked a backdrop. */
export function useBackdrops(
  doc: DiagramDoc | undefined
): ReadonlySet<Id> | undefined {
  const [found, setFound] = useState<{
    doc: DiagramDoc;
    ids: ReadonlySet<Id>;
  } | null>(null);
  useEffect(() => {
    if (!doc?.nodes.some(n => n.backdrop === true)) return;
    let alive = true;
    import('@drawsmith/core/document')
      .then(document => {
        if (alive) setFound({ doc, ids: document.backdropIds(doc) });
      })
      .catch(() => {
        // Without the engine nothing is drawn either.
      });
    return () => {
      alive = false;
    };
  }, [doc]);
  return found && found.doc === doc ? found.ids : undefined;
}
