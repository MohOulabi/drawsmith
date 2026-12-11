/**
 * The limits and the id rule of a file's pages, shared by `coerceFile`,
 * `validateFile`, the page helpers and the draw.io reader and writer.
 */

/** How far a file goes. */
export const FILE_LIMITS: {
  readonly pages: 1000;
  readonly pageName: 200;
  readonly pageId: 64;
} = {
  /** The most pages a file holds. */
  pages: 1000,
  /** The longest page name, in UTF-16 units. */
  pageName: 200,
  /** The longest page id. */
  pageId: 64,
} as const;

/** A page id: 1 to 64 of letters, digits, `.`, `_`, `:` and `-`, which a
 *  link writes after `#page=` as it is. */
export const PAGE_ID_RE: RegExp = /^[A-Za-z0-9._:-]{1,64}$/;

/** True when `value` is a page id as the format allows it. */
export function isPageId(value: unknown): value is string {
  return typeof value === 'string' && PAGE_ID_RE.test(value);
}

/**
 * The ids of a file's pages from the ids they were given, in order: a
 * usable id is kept by its first holder, and every other page is given the
 * first `page:<n>` free, counting from 1, that no page keeps. The same
 * input always gives the same ids.
 */
export function pageIds(given: readonly unknown[]): string[] {
  const out: (string | undefined)[] = [];
  const taken = new Set<string>();
  for (const id of given)
    if (isPageId(id) && !taken.has(id)) {
      taken.add(id);
      out.push(id);
    } else out.push(undefined);
  let n = 0;
  return out.map(id => {
    if (id !== undefined) return id;
    let next: string;
    do next = `page:${++n}`;
    while (taken.has(next));
    taken.add(next);
    return next;
  });
}
