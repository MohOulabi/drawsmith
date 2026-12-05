// The library's own diagram kinds as an editor holds them: each a kind
// object, found by the built-in name of the diagram its things are edited
// as (`mindmap`, `sequence`). A kind of the same name the host gives takes
// its place.

import type { Kind } from '@drawsmith/core';
import { mindMap, sequence } from '@drawsmith/core/kinds';

/** The library's own kinds an editor edits by. */
export const OWN_KINDS: readonly Kind[] = [mindMap, sequence];

/**
 * The kind the things edited as `model` are of: the one of that name the
 * host gave, else the library's own. `given` says which, since the
 * library's own shows its handles only when the host gives it.
 */
export function kindInForce(
  model: string | null | undefined,
  kinds: readonly Kind[] | undefined,
  own: readonly Kind[] = OWN_KINDS
): { kind: Kind; given: boolean } | undefined {
  if (!model) return undefined;
  const host = Array.isArray(kinds)
    ? kinds.find(k => k?.name === model)
    : undefined;
  if (host) return { kind: host, given: true };
  const ours = own.find(k => k.name === model);
  return ours ? { kind: ours, given: false } : undefined;
}
