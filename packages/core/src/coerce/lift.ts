/**
 * Lifting: a release that knows a field an older one kept under the reserved
 * `meta` key puts it back on the element. The rules, for each kept key the
 * element's spec knows:
 *
 * - An object field the element also has (a `style`) is lifted key by key.
 * - Any other value is read with the field's coercer. When that read keeps
 *   something again (this release still does not know all of it), or fails,
 *   or changes anything, the kept value stays as it is.
 * - A field the element lacks takes the value read; a field it has keeps its
 *   own, and the kept value, which an older editor has since replaced, goes.
 * - A list is kept whole beside the list the older release read from it,
 *   or alone when that release did not know the field at all. An element
 *   with no list takes the kept one whole: an older release that removes a
 *   list it knows takes the kept copy with it (`dropKeptLists` in the ops),
 *   so a kept list alone is one it could not read. Otherwise the kept list
 *   replaces the element's only when that list still matches it: the same
 *   length and, item by item, every field the element's item has equal in
 *   the kept item (which may have more). Otherwise the list was edited since
 *   and the kept one goes.
 * - Runs are matched character by character (`runsCover`), since the
 *   element's runs are in their one form and the kept ones as written, and
 *   must spell the label; runs tidied away entirely count as no list.
 *
 * Each lift and each drop is noted. A kept value that stays makes no note,
 * so a document holding only such values comes back unchanged.
 */

import { RUN_FIELDS, runsCover } from '../model/runs';
import type { TextRun } from '../model/types';
import type { Coercer, Field, Rec, Spec } from './fields';
import { isRec, own } from './fields';
import type { Notes } from './notes';
import { note } from './notes';

/** Fields `coerceDoc` reads itself; never lifted. `version` is kept by an
 *  unsupported version, and `edges` holds kept edges. */
const OWN = ['version', 'nodes', 'edges', 'groups'];

/** True when `a` holds everything `b` holds: the same list item by item, and
 *  every field of an object of `b` equal in `a`. */
export function covers(a: unknown, b: unknown): boolean {
  if (Array.isArray(b))
    return (
      Array.isArray(a) &&
      a.length === b.length &&
      b.every((x, i) => covers(a[i], x))
    );
  if (isRec(b))
    return isRec(a) && Object.keys(b).every(k => covers(own(a, k), b[k]));
  return a === b;
}

/** True when the kept list `v`, read, may replace the element's `has`
 *  under the key `key`, by the list rule above. */
function listHolds(el: Rec, key: string, v: unknown[], has: unknown): boolean {
  const label = RUN_FIELDS.find(([, runs]) => runs === key)?.[0];
  if (label !== undefined)
    return (
      typeof el[label] === 'string' &&
      runsCover(
        v as TextRun[],
        has as TextRun[] | undefined,
        el[label] as string
      )
    );
  return has === undefined || covers(v, has);
}

/**
 * Lifts what `kept` holds back onto `el`, by the rules above, removing each
 * key it lifts or drops from `kept`. Both are the caller's own. `at` is the
 * path of `kept` in the input, for notes.
 */
export function lift(
  el: Rec,
  kept: Rec,
  spec: Spec,
  f: Field,
  at: PropertyKey[]
): void {
  for (const key of Object.keys(kept)) {
    const read = own(spec, key) as Coercer | undefined;
    if (!read || OWN.includes(key)) continue;
    const value = kept[key];
    const has = own(el, key);
    const path = [...at, key];
    if (read.spec && isRec(value) && isRec(has)) {
      lift(has, value, read.spec, f, path);
      if (Object.keys(value).length === 0) delete kept[key];
      continue;
    }
    let lost = false;
    const quiet: Notes = { list: [], more: 0 };
    const v = read(value, {
      copy: { ...f.copy, notes: quiet },
      path,
      rel: [],
      keep() {
        lost = true;
      },
    });
    if (lost || v === undefined || (!read.list && quiet.list.length > 0))
      continue;
    delete kept[key];
    if (
      read.list ? listHolds(el, key, v as unknown[], has) : has === undefined
    ) {
      el[key] = v;
      note(
        f.copy.notes,
        path,
        'lifted-kept-value',
        `This release reads "${key}", kept under meta; put it back.`
      );
    } else
      note(
        f.copy.notes,
        path,
        'dropped-kept-value',
        read.list
          ? `The list "${key}" was changed after it was kept under meta; dropped the kept one.`
          : `The element has its own "${key}", which wins; dropped the one kept under meta.`
      );
  }
}
