/*
 * Each view laid out once by the library, with its places written back
 * into the document (`placeFrom`). The map is then handed documents whose
 * every node has a place, so a switch draws no layout of its own and the
 * viewer carries each card from where it was to where it now is.
 */

import type { DiagramDoc } from '@drawsmith/core';
import { drawDiagram } from '@drawsmith/react';
import { buildDocument, placeFrom, type ViewId } from './document';
import { DRAWING } from './options';

const cache = new Map<string, Promise<DiagramDoc>>();

async function layOut(doc: DiagramDoc): Promise<DiagramDoc> {
  const result = await drawDiagram({ doc }, DRAWING);
  if (result?.status !== 'ok')
    throw new Error(
      result?.status === 'error'
        ? result.message
        : 'The map could not be drawn.'
    );
  // Anything the library could not draw as asked (a font with no face, an
  // icon no set has) is said here while the app is being worked on.
  if (import.meta.env.DEV)
    for (const w of result.warnings) console.warn(`[${w.code}] ${w.message}`);
  return placeFrom(doc, result.geometry);
}

/** The document a view shows, laid out. The team and zone views are made
 *  once; the unhealthy view is made for the services unwell now. */
export function viewDocument(
  view: ViewId,
  unwell: ReadonlySet<string> = new Set()
): Promise<DiagramDoc> {
  const key = view === 'unhealthy' ? `${view}:${[...unwell].sort()}` : view;
  let doc = cache.get(key);
  if (!doc) {
    const built = buildDocument(view, { unwell });
    // The unhealthy view remembers which services it was drawn for.
    if (view === 'unhealthy')
      built.meta = { ...built.meta, unwell: [...unwell].sort().join(' ') };
    doc = layOut(built);
    cache.set(key, doc);
    doc.catch(() => cache.delete(key));
  }
  return doc;
}
