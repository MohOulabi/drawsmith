/* The pages of the registry's editor, imported from the registry's source
   as a host's copy runs it: where a tab dragged along the strip lands,
   the element a page link names, and every word the strip says in both
   dictionaries. The strip itself is driven in a browser by the gallery's
   check-pages.ts. */

import { pageLink } from '@drawsmith/core/file';
import { describe, expect, it } from 'vitest';
import { linkedElement } from '@/components/editor/file-pages';
import { EDITOR_LABELS } from '@/components/editor/labels';
import { EDITOR_LABELS_AR } from '@/components/editor/labels-ar';
import { dropPlace } from '@/components/editor/page-strip';

describe('a tab dragged along the strip', () => {
  const middles = [50, 150, 250, 350];

  it('lands after every other tab whose middle it passed', () => {
    expect(dropPlace(middles, 10, false, 2)).toBe(0);
    expect(dropPlace(middles, 200, false, 0)).toBe(1);
    expect(dropPlace(middles, 400, false, 0)).toBe(3);
  });

  it('stays where it is between its own neighbours', () => {
    expect(dropPlace(middles, 260, false, 2)).toBe(2);
    expect(dropPlace(middles, 240, false, 2)).toBe(2);
  });

  it('reads from the right in a right to left strip', () => {
    const rtl = [350, 250, 150, 50];
    expect(dropPlace(rtl, 10, true, 0)).toBe(3);
    expect(dropPlace(rtl, 400, true, 3)).toBe(0);
  });
});

describe('the element a page link names', () => {
  it('is read after the page, and absent without one', () => {
    expect(linkedElement(`${pageLink('payments')}&element=card`)).toBe('card');
    expect(linkedElement(pageLink('payments'))).toBeUndefined();
    expect(linkedElement('#page=a&element=link%3A4')).toBe('link:4');
  });
});

describe('the words of the strip', () => {
  const keys = [
    'pages',
    'pageName',
    'pageTab',
    'pageKeys',
    'addPage',
    'pageActions',
    'renamePage',
    'duplicatePage',
    'movePageEarlier',
    'movePageLater',
    'deletePage',
    'pageNameField',
    'lastPage',
    'pageShown',
    'pageAdded',
    'pageRenamed',
    'pageMoved',
    'pageDeleted',
    'pageRestored',
    'undoDelete',
    'importPagesFound',
    'importOpenPages',
    'importAddPages',
    'importReplacePage',
    'importNewPage',
    'exportPages',
    'exportThisPage',
    'exportEveryPage',
    'linkToPage',
    'linkNoPage',
    'goToPage',
  ] as const;

  it('are in both dictionaries, and the Arabic ones in Arabic', () => {
    for (const key of keys) {
      for (const words of [EDITOR_LABELS, EDITOR_LABELS_AR]) {
        const word = words[key];
        const said =
          typeof word === 'function'
            ? (word as (...a: unknown[]) => string)('Order', 2, 3)
            : word;
        expect(said, key).toBeTypeOf('string');
        expect(said.length, key).toBeGreaterThan(0);
      }
      const ar = EDITOR_LABELS_AR[key];
      const arSaid =
        typeof ar === 'function'
          ? (ar as (...a: unknown[]) => string)('Order', 2, 3)
          : ar;
      expect(arSaid, key).toMatch(/[؀-ۿ]/);
    }
  });
});
