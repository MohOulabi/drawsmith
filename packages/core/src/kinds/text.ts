/* Text of a host's kind, in and out: the kinds given are asked in their
   order, and the first whose `read` takes the text reads it. */

import { coerceDoc } from '../coerce';
import type { DiagramDoc } from '../model/types';
import type { Kind, KindReadOptions, KindWarning } from './kind';

/** What `readKindText` gives for text a kind took. */
export interface KindTextRead {
  /** The kind that read it. */
  readonly kind: Kind;
  /** The document it read, through `coerceDoc`, its `kind` the kind's
   *  name. */
  readonly doc: DiagramDoc;
  /** What the kind's `read` said, then what `coerceDoc` repaired. */
  readonly warnings: readonly (KindWarning & {
    readonly severity: 'warning' | 'info';
  })[];
}

/**
 * Asks each kind in `kinds` that has a `read`, in the list's order, for
 * `text`, and gives what the first that takes it read, or null when none
 * does. A `read` that throws, or gives something that is not a document,
 * counts as not taking it. Paste and the import dialog ask this before
 * draw.io, PlantUML and Mermaid, and after our own copies and JSON, which
 * no kind's text can be. It never throws.
 */
export function readKindText(
  text: string,
  kinds: readonly Kind[] | undefined,
  options: KindReadOptions = {}
): KindTextRead | null {
  if (!Array.isArray(kinds)) return null;
  for (const kind of kinds) {
    if (typeof kind?.read !== 'function') continue;
    let got: ReturnType<NonNullable<Kind['read']>>;
    try {
      got = kind.read(text, options);
    } catch {
      continue;
    }
    if (!got || typeof got !== 'object' || !got.doc) continue;
    const { doc, notes } = coerceDoc({ ...got.doc, kind: kind.name });
    return {
      kind,
      doc,
      warnings: [
        ...(Array.isArray(got.warnings) ? got.warnings : []).map(w => ({
          ...w,
          severity:
            w?.severity === 'info' ? ('info' as const) : ('warning' as const),
        })),
        ...notes.map(n => ({
          code: n.code,
          severity: n.severity,
          message: n.message,
        })),
      ],
    };
  }
  return null;
}

/** The text of `doc` as the kind it names writes it, with that kind, or
 *  null when `kinds` holds no such kind or the kind writes no text. A
 *  `write` that throws gives null too. */
export function writeKindText(
  doc: DiagramDoc,
  kinds: readonly Kind[] | undefined
): { readonly kind: Kind; readonly text: string } | null {
  // Found here rather than with `kindOf`: the main entry holds this file,
  // and `kinds/find.ts` is shared by entries that may not load from it.
  const kind =
    doc.kind?.startsWith('custom:') && Array.isArray(kinds)
      ? kinds.find(k => k?.name === doc.kind)
      : undefined;
  if (typeof kind?.write !== 'function') return null;
  try {
    const text = kind.write(doc);
    return typeof text === 'string' ? { kind, text } : null;
  } catch {
    return null;
  }
}
