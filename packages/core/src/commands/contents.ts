/* Selecting what a frame or a group holds, in one step. */

import type { DiagramDoc, Id } from '../model/types';
import { childrenOf, lookup } from './model';

/** A selection and the group it is made inside. */
export interface ContentsSelection {
  /** What to select. */
  readonly ids: readonly Id[];
  /** The group entered, as the store's `entered`. */
  readonly entered: Id | null;
}

/**
 * The selection that picks out what the selected frames hold: every node
 * and group directly inside each (groups, then nodes, each in document
 * order), each one as a click on it selects it (a frame's members are
 * picked one by one), with the group entered left as it was. One group that is not drawn, selected
 * alone, is entered, as a double click enters it, with everything in it
 * selected. Hidden members and what a collapsed frame holds are passed
 * over. Null when nothing selected holds anything, so nothing would
 * change.
 */
export function contentsSelection(
  doc: DiagramDoc,
  selection: readonly Id[],
  entered: Id | null
): ContentsSelection | null {
  const groups = selection.flatMap(id => {
    const found = lookup(doc, id);
    return found?.kind === 'group' && !found.el.collapsed ? [found.el] : [];
  });
  const shown = (id: Id) => lookup(doc, id)?.el.hidden !== true;
  const one = groups.length === 1 && selection.length === 1 ? groups[0] : null;
  if (one && one.frame === false) {
    const ids = childrenOf(doc, one.id).filter(shown);
    return ids.length > 0 ? { ids, entered: one.id } : null;
  }
  const ids = groups
    .filter(g => g.frame !== false)
    .flatMap(g => childrenOf(doc, g.id).filter(shown));
  return ids.length > 0 ? { ids, entered } : null;
}
