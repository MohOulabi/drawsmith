/* Finding a kind among those a host gave, and what its layout is run as.
   Read from the list as given, never a registry: the answers guard edits,
   so they must hold for a list that has a problem elsewhere in it. */

import { isSequenceDoc } from '../model/backdrop';
import type { DiagramDoc } from '../model/types';
import type { LayoutEngine } from '../parts/layouts';
import type { Kind, KindBuiltinLayout } from './kind';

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

/** The fields every kind of `kinds` names as holding ids
 *  (`Kind.editing.idFields`), each once, in the order given; read once
 *  per list. */
const ID_FIELDS = new WeakMap<object, readonly string[]>();
const NO_FIELDS: readonly string[] = [];

/** The fields every kind among `kinds` says hold the id of another
 *  element (`Kind.editing.idFields`), each once: what a copy renames.
 *  @internal */
export function kindIdFields(
  kinds: readonly Kind[] | undefined
): readonly string[] {
  if (!Array.isArray(kinds)) return NO_FIELDS;
  let out = ID_FIELDS.get(kinds);
  if (!out) {
    const all = new Set<string>();
    for (const kind of kinds) {
      const fields: unknown = kind?.editing?.idFields;
      if (Array.isArray(fields))
        for (const f of fields) if (typeof f === 'string' && f) all.add(f);
    }
    out = all.size > 0 ? [...all] : NO_FIELDS;
    ID_FIELDS.set(kinds, out);
  }
  return out;
}

/** The built-in layout a kind names as its `layout`, or undefined when it
 *  has a layout of its own or none. A name that is no built-in layout,
 *  which `kindProblems` reports, is laid out layered.
 *  @internal */
export function kindBuiltinLayout(kind: Kind): KindBuiltinLayout | undefined {
  return typeof kind.layout === 'string' ? kind.layout : undefined;
}

/** The built-in rule a region's rule draws as: for a host's kind among
 *  `kinds` laid out by a built-in layout (`layout: 'sequence'`, or
 *  `'radial'`, as a kind made with `extends: sequence` or `extends:
 *  mindMap` has), that layout; else the rule itself.
 *  @internal */
export function ruleDrawnAs(
  rule: string | undefined,
  kinds: readonly Kind[] | undefined
): string | undefined {
  const kind = kindNamed(kinds, rule);
  return (kind && kindBuiltinLayout(kind)) ?? rule;
}

/** Whether a region with the rule `rule` is laid out, drawn and edited as
 *  a sequence diagram: the built-in `sequence` rule, or one naming a
 *  host's kind among `kinds` laid out by the sequence layout. The one
 *  answer layout, the commands and the editor ask of a region.
 *  @internal */
export function isSequenceRule(
  rule: string | undefined,
  kinds: readonly Kind[] | undefined
): boolean {
  return ruleDrawnAs(rule, kinds) === 'sequence';
}

/** Whether the canvas of `doc` is laid out, drawn and edited as a
 *  sequence diagram: its `kind` names a host's kind among `kinds` laid
 *  out by the sequence layout, even with nothing in it yet, or it names
 *  no kind with a layout and is one (`isSequenceDoc`). The one answer
 *  asked of a whole document.
 *  @internal */
export function isSequenceCanvas(
  doc: DiagramDoc,
  kinds: readonly Kind[] | undefined
): boolean {
  const kind = kindOf(doc, kinds);
  if (kind?.layout) return kindBuiltinLayout(kind) === 'sequence';
  return isSequenceDoc(doc);
}

/** A kind's own layout as the engine layout runs, under the kind's name,
 *  or undefined when the kind names a built-in layout or none.
 *  @internal */
export function kindEngine(kind: Kind): LayoutEngine | undefined {
  const layout = kind.layout;
  if (!layout || typeof layout !== 'object') return undefined;
  return { name: kind.name, run: (doc, options) => layout.run(doc, options) };
}
