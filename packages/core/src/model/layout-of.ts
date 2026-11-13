/* The layout a document is drawn with: its own `layout`, or the one its
   kind implies. Layout, the scene and the command that sets a layout all
   ask it, so they agree. */

import type { DiagramDoc, Id, LayoutName } from './types';

/**
 * The layout `doc` is laid out with: `layout` when it names one; else
 * `radial` for a mind map, `tree` for an org chart that is a forest, and
 * `layered` for anything else.
 */
export function layoutOf(doc: DiagramDoc): LayoutName {
  if (doc.layout) return doc.layout;
  if (doc.kind === 'mindmap') return 'radial';
  return doc.kind === 'org' && isForest(doc) ? 'tree' : 'layered';
}

/** Whether `doc` is a forest: every visible node the end of at most one
 *  visible edge between visible nodes. */
function isForest(doc: DiagramDoc): boolean {
  const shown = new Set<Id>();
  for (const n of doc.nodes) if (!n.hidden) shown.add(n.id);
  const ended = new Set<Id>();
  for (const e of doc.edges) {
    if (e.hidden || !shown.has(e.from) || !shown.has(e.to)) continue;
    if (ended.has(e.to)) return false;
    ended.add(e.to);
  }
  return true;
}
