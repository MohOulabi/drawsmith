/* Finding a kind among those a host gave, and what its layout is run as.
   Read from the list as given, never a registry: the answers guard edits,
   so they must hold for a list that has a problem elsewhere in it. */

import type { BuiltinLayout, DiagramDoc } from '../model/types';
import type { LayoutEngine } from '../parts/layouts';
import type { Kind } from './kind';

/** The kind named `name` among `kinds`, or undefined: a name that is not
 *  `custom:<name>` names none.
 *  @internal */
export function kindNamed(
  kinds: readonly Kind[] | undefined,
  name: string | undefined
): Kind | undefined {
  if (!name?.startsWith('custom:') || !Array.isArray(kinds)) return undefined;
  return kinds.find(k => k?.name === name);
}

/** The kind `doc` names, when `kinds` holds it.
 *  @internal */
export function kindOf(
  doc: DiagramDoc,
  kinds: readonly Kind[] | undefined
): Kind | undefined {
  return kindNamed(kinds, doc.kind);
}

/** What the kind named `name` among `kinds` says of being one unit
 *  (`Kind.grouped`), or undefined when it says nothing or no such kind
 *  was given.
 *  @internal */
export function groupedOf(
  kinds: readonly Kind[] | undefined,
  name: string | undefined
): Kind['grouped'] {
  const grouped = kindNamed(kinds, name)?.grouped;
  return grouped === 'always' || grouped === 'never' ? grouped : undefined;
}

/** The built-in layout a kind names as its `layout`, or undefined when it
 *  has a layout of its own or none. A name that is no built-in layout,
 *  which `kindProblems` reports, is laid out layered.
 *  @internal */
export function kindBuiltinLayout(kind: Kind): BuiltinLayout | undefined {
  return typeof kind.layout === 'string' ? kind.layout : undefined;
}

/** A kind's own layout as the engine layout runs, under the kind's name,
 *  or undefined when the kind names a built-in layout or none.
 *  @internal */
export function kindEngine(kind: Kind): LayoutEngine | undefined {
  const layout = kind.layout;
  if (!layout || typeof layout !== 'object') return undefined;
  return { name: kind.name, run: (doc, options) => layout.run(doc, options) };
}
