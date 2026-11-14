/* Finding elements by their words, over the document of an `EditorRoot`
   (`findElements` in `editor/elements/find.ts` is the rule). */

import { useMemo } from 'react';
import { type ElementMatch, findElements } from '../editor/elements/find';
import { useRootContext, useStoreSelector } from './context';

/** `findElements` over the document of the `EditorRoot` this is in:
 *  found again when the document or the query changes, and the same
 *  array while neither does. */
export function useFindElements(query: string): readonly ElementMatch[] {
  const { store } = useRootContext('useFindElements');
  const doc = useStoreSelector(store, s => s.doc, []);
  return useMemo(() => findElements(doc, query), [doc, query]);
}
