/* The layout a document is drawn with: the one its kind has, when the
   host gave that kind; else its own `layout`, or the one the host gives
   documents that name none, or the one its built-in kind implies.
   Layout, sizing, the scene, the editor and the command that sets a layout
   all ask it, so they agree. */

import { kindBuiltinLayout, kindOf } from '../kinds/find';
import type { DefaultLayout, HostLayouts } from '../parts/layouts';
import type { DiagramDoc, DiagramKind, Id, LayoutName } from './types';

/** What `layoutOf` reads of what a host says. */
type Host = Pick<HostLayouts, 'defaultLayout' | 'kinds'>;

/**
 * The layout `doc` is laid out with. A document of a host's kind
 * (`kind: 'custom:<name>'`) that `host.kinds` holds and that has a layout
 * is laid out by the kind: the built-in layout it names, or its own,
 * under the kind's name, as is one laid out as a sequence diagram. The kind wins over the document's `layout` and
 * the host's default. Otherwise: `layout` when the document names one;
 * else the host's `defaultLayout` for a document of its kind, when `host`
 * gives one; else `radial` for a mind map, `tree` for an org chart that
 * is a forest, and `layered` for anything else. A kind the host did not
 * give, or one with no layout, is read as `free`. A sequence diagram is
 * laid out as one whatever this says.
 */
export function layoutOf(doc: DiagramDoc, host?: Host): LayoutName {
  const kind = kindOf(doc, host?.kinds);
  if (kind?.layout) {
    // The sequence layout is no document layout: a kind laid out by it
    // is laid out under its own name, which layout reads back to it.
    const builtin = kindBuiltinLayout(kind);
    return builtin && builtin !== 'sequence'
      ? builtin
      : (kind.name as LayoutName);
  }
  if (doc.layout) return doc.layout;
  const given = host?.defaultLayout;
  const named =
    typeof given === 'string'
      ? given
      : given?.[
          doc.kind?.startsWith('custom:')
            ? 'free'
            : ((doc.kind ?? 'free') as DiagramKind)
        ];
  if (named) return named;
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

/** Whether two default layouts say the same: the same name, or the same
 *  layout for every kind. A host may give a new object on every render,
 *  and nothing is drawn again for one that says what the last did.
 *  @internal */
export function sameDefaultLayout(
  a: DefaultLayout | undefined,
  b: DefaultLayout | undefined
): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a === 'string' || typeof b === 'string') return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys)
    if (a[k as keyof typeof a] !== b[k as keyof typeof b]) return false;
  return true;
}

/** The copy made for each document read under a host's default, so the
 *  same document gives the same copy while the default says the same. */
const NAMED = new WeakMap<DiagramDoc, DiagramDoc>();

/**
 * `doc` as the steps that draw it read it under a host's default layout
 * and kinds: itself when what the host says changes nothing for it, else a
 * copy that names the layout `layoutOf` gives. The steps that take
 * `defaultLayout` and `kinds` (sizing, layout, routing, the scene, the
 * index) read the document through this once, so nothing inside them asks
 * again and all of them agree with `layoutOf`. The document itself is
 * never changed.
 * @internal
 */
export function laidOutAs(doc: DiagramDoc, host?: Host): DiagramDoc {
  if (!host?.defaultLayout && !host?.kinds?.length) return doc;
  const layout = layoutOf(doc, host);
  if (layout === layoutOf(doc)) return doc;
  const made = NAMED.get(doc);
  if (made?.layout === layout) return made;
  const copy = { ...doc, layout };
  NAMED.set(doc, copy);
  return copy;
}
