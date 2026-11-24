/* How a document is edited: the one answer to whether a person's places
   count, which diagram's own commands and keys apply, and whether a line's
   bends can be set. Commands, the session and the hooks ask it rather than
   testing kinds and layouts each in their own way, so a bend is offered
   exactly where it is kept. */

import type { HostLayouts } from '../parts/layouts';
import { isSequenceDoc } from './backdrop';
import { layoutOf } from './layout-of';
import type { DiagramDoc } from './types';

/** The diagram whose own model of editing applies: a mind map's tree, a
 *  sequence diagram's lifelines and messages, or a host's layout. */
export type EditingModel = 'mindmap' | 'sequence' | `custom:${string}`;

/** How a document is edited (`editingOf`). */
export interface DocEditing {
  /** Whether the places a person gives nodes are written and drawn: false
   *  where the diagram's layout sets every place itself (a sequence
   *  diagram, a mind map, a host's layout that says so), so adding a node
   *  at a point, tidying and resizing several together do nothing
   *  there. */
  readonly byPosition: boolean;
  /** The diagram whose own commands and keys apply, or null for a plain
   *  diagram of boxes and lines (layered, or an org chart laid out as a
   *  tree). */
  readonly model: EditingModel | null;
  /** Whether a line's bends, the places of its ends along their sides
   *  and its label's place can be set, and are kept through a move: false
   *  in a sequence diagram and a mind map, whose layouts draw every line
   *  themselves, and under a host's layout that says so. A tree keeps
   *  them: a line a person bent leaves the shared
   *  stem and is drawn through its bends, the others as the tree draws
   *  them. The session offers bend, end and label handles only where this
   *  is true, and the commands that set them do nothing where it is
   *  false. */
  readonly bends: boolean;
}

/**
 * How `doc` is edited. A sequence diagram (`kind: 'sequence'`, or any
 * lifeline or message) is laid out by its own rules; otherwise the
 * document's layout (`layoutOf`, with the host's default) decides: radial
 * is a mind map, a tree is edited as a plain diagram is, and layered is
 * plain. A host's layout is its own model, and says what it keeps in its
 * `editing` (`LayoutEngine.editing`), read from `host.layouts`; one that
 * says nothing, or is not among them, is edited as a plain diagram is.
 */
export function editingOf(doc: DiagramDoc, host?: HostLayouts): DocEditing {
  if (isSequenceDoc(doc)) return SEQUENCE;
  const layout = layoutOf(doc, host);
  if (layout === 'radial') return MIND_MAP;
  if (layout === 'tree' || layout === 'layered') return PLAIN;
  // Read from the list as given, never a registry: this guards edits, so
  // it must answer for a list that has a problem elsewhere in it.
  const list = host?.layouts;
  const keeps = Array.isArray(list)
    ? list.find(l => l?.name === layout)?.editing
    : undefined;
  return {
    byPosition: keeps?.byPosition !== false,
    model: layout,
    bends: keeps?.bends !== false,
  };
}

const SEQUENCE: DocEditing = Object.freeze({
  byPosition: false,
  model: 'sequence',
  bends: false,
});
const MIND_MAP: DocEditing = Object.freeze({
  byPosition: false,
  model: 'mindmap',
  bends: false,
});
const PLAIN: DocEditing = Object.freeze({
  byPosition: true,
  model: null,
  bends: true,
});
