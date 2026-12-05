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

/** The fragments of sequence diagrams among `selection`, each followed
 *  by the messages it holds that are shown. */
function fragmentsWithMessages(
  doc: DiagramDoc,
  selection: readonly Id[]
): Id[] {
  const out: Id[] = [];
  let messages: Id[] | undefined;
  for (const id of selection) {
    const found = lookup(doc, id);
    if (found?.kind !== 'node' || found.el.shape !== 'fragment') continue;
    const range = found.el.messageRange;
    if (!range) continue;
    messages ??= doc.edges.filter(e => e.variant === 'message').map(e => e.id);
    out.push(id);
    for (const m of messages.slice(range.from, range.to + 1))
      if (lookup(doc, m)?.el.hidden !== true) out.push(m);
  }
  return [...new Set(out)];
}

/**
 * The selection that picks out what the selected frames hold: every node
 * and group directly inside each (groups, then nodes, each in document
 * order), each one as a click on it selects it (a frame's members are
 * picked one by one), with the group entered left as it was. One group that is not drawn, selected
 * alone, is entered, as a double click enters it, with everything in it
 * selected. Hidden members and what a collapsed frame holds are passed
 * over. A selected fragment of a sequence diagram stays selected and the
 * messages it holds are selected with it, so a drag by it or by one of
 * them moves them together. Null when nothing selected holds anything, so
 * nothing would change.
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
  const held = fragmentsWithMessages(doc, selection);
  const ids = [
    ...new Set([
      ...groups
        .filter(g => g.frame !== false)
        .flatMap(g => childrenOf(doc, g.id).filter(shown)),
      ...held,
    ]),
  ];
  // Fragments alone, with every message they hold selected already.
  if (
    ids.length === held.length &&
    ids.length === selection.length &&
    ids.every(id => selection.includes(id))
  )
    return null;
  return ids.length > 0 ? { ids, entered } : null;
}
