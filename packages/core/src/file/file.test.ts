import { describe, expect, it } from 'vitest';

import { isUsableLink } from '../coerce/link';
import type { DiagramDoc } from '../model/types';
import { validateFile } from '../schema/validate-file';
import { coerceFile, isDiagramFile } from './coerce';
import { FILE_LIMITS } from './limits';
import { pageLink, readPageLink } from './links';
import {
  addPage,
  duplicatePage,
  movePage,
  newPageId,
  removePage,
  renamePage,
  setPageDoc,
} from './pages';
import type { DiagramFile } from './types';

const ONE: DiagramDoc = {
  version: 1,
  nodes: [{ id: 'a', label: 'A' }],
  edges: [],
};
const TWO: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'b', label: 'B', link: '#page=overview' },
    { id: 'c', label: 'C' },
  ],
  edges: [{ id: 'e', from: 'b', to: 'c' }],
};
const FILE: DiagramFile = {
  version: 1,
  pages: [
    { id: 'overview', name: 'Overview', doc: ONE },
    { id: 'page:2', doc: TWO },
  ],
  meta: { host: { saved: 3 } },
};

/** What coerceFile gives must always pass validateFile, and coercing it
 *  again must change nothing. */
function settled(input: unknown) {
  const read = coerceFile(input);
  const valid = validateFile(read.file);
  expect(valid.ok ? [] : valid.issues).toEqual([]);
  const again = coerceFile(read.file);
  expect(again.file).toEqual(read.file);
  expect(again.notes).toEqual([]);
  return read;
}

describe('coerceFile', () => {
  it('gives a valid file back as it is, with no notes', () => {
    const read = settled(FILE);
    expect(read.file).toEqual(FILE);
    expect(read.file).not.toBe(FILE);
    expect(read.notes).toEqual([]);
    expect(read.from).toBe('file');
    expect(validateFile(FILE).ok).toBe(true);
  });

  it('reads a document as a file of one page', () => {
    const read = settled(ONE);
    expect(read.from).toBe('document');
    expect(read.file).toEqual({
      version: 1,
      pages: [{ id: 'page:1', doc: ONE }],
    });
    expect(read.notes).toEqual([]);
  });

  it('carries a document page notes under its path and with its id', () => {
    const read = settled({
      version: 1,
      pages: [
        { id: 'one', doc: ONE },
        { id: 'two', doc: { nodes: [{ id: 'x', shape: 'blob' }] } },
      ],
    });
    const codes = read.notes.map(n => [n.path, n.code, n.page]);
    expect(codes).toContainEqual([
      'pages[1].doc.version',
      'added-version',
      'two',
    ]);
    expect(codes).toContainEqual([
      'pages[1].doc.nodes[0].shape',
      'kept-unknown-value',
      'two',
    ]);
    expect(read.notes.every(n => n.page === 'two')).toBe(true);
  });

  it('notes for a document read whole keep their own paths', () => {
    const read = settled({ nodes: [{ id: 'x', shape: 'blob' }] });
    expect(read.notes.map(n => n.path)).toContain('nodes[0].shape');
    expect(read.notes.every(n => n.page === 'page:1')).toBe(true);
  });

  it('makes page ids unique and stable', () => {
    const input = {
      version: 1,
      pages: [
        { id: 'a', doc: ONE },
        { id: 'a', doc: ONE },
        { doc: ONE },
        { id: 'has space', doc: ONE },
        { id: 'page:1', doc: ONE },
      ],
    };
    const read = settled(input);
    expect(read.file.pages.map(p => p.id)).toEqual([
      'a',
      'page:2',
      'page:3',
      'page:4',
      'page:1',
    ]);
    expect(coerceFile(input).file).toEqual(read.file);
    expect(read.notes.map(n => n.code)).toEqual([
      'renamed-id',
      'minted-id',
      'minted-id',
    ]);
  });

  it('keeps fields it does not know under the file meta', () => {
    const read = settled({
      version: 1,
      layers: ['x'],
      pages: [{ id: 'p', doc: ONE, color: 'red' }],
      meta: { host: 1 },
    });
    expect(read.file.meta).toEqual({
      host: 1,
      $drawsmith: { layers: ['x'], pages: { p: { color: 'red' } } },
    });
    expect(read.notes.map(n => n.code)).toEqual([
      'kept-unknown-field',
      'kept-unknown-field',
    ]);
  });

  it('reads a newer version as far as it goes', () => {
    const read = settled({ version: 2, pages: [{ id: 'p', doc: ONE }] });
    expect(read.file.version).toBe(1);
    expect(read.file.meta).toEqual({ $drawsmith: { version: 2 } });
    expect(read.notes[0]?.code).toBe('unsupported-version');
  });

  it('always gives at least one page and at most the limit', () => {
    expect(settled({ pages: [] }).file.pages).toHaveLength(1);
    expect(settled({ pages: 'x' }).file.pages).toHaveLength(1);
    const many = Array.from({ length: FILE_LIMITS.pages + 3 }, () => ({
      doc: ONE,
    }));
    const read = settled({ version: 1, pages: many });
    expect(read.file.pages).toHaveLength(FILE_LIMITS.pages);
  });

  it('reads a page written as a document, and a page with no document', () => {
    const read = settled({ version: 1, pages: [ONE, { id: 'q' }] });
    expect(read.file.pages[0]?.doc).toEqual(ONE);
    expect(read.file.pages[1]).toEqual({
      id: 'q',
      doc: { version: 1, nodes: [], edges: [] },
    });
  });

  it('repairs names, meta and anything else', () => {
    const read = settled({
      version: '1',
      pages: [{ id: 'p', name: 'x'.repeat(300), doc: ONE }, 4, null],
      meta: 'no',
    });
    expect(read.file.pages[0]?.name).toHaveLength(FILE_LIMITS.pageName);
    for (const input of [null, 3, 'text', [], { pages: [{ name: 5 }] }])
      settled(input);
  });
});

describe('isDiagramFile', () => {
  it('tells a file from a document', () => {
    expect(isDiagramFile(FILE)).toBe(true);
    expect(isDiagramFile(ONE)).toBe(false);
    expect(isDiagramFile({ pages: [], nodes: [] })).toBe(false);
    expect(isDiagramFile(null)).toBe(false);
  });
});

describe('validateFile', () => {
  it('names each problem with its path', () => {
    const result = validateFile({
      version: 2,
      extra: true,
      pages: [
        { id: 'a', doc: ONE },
        { id: 'a', doc: { version: 1, nodes: [{ id: 3 }], edges: [] } },
        { id: 'bad id', name: 4 },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.map(i => [i.path, i.code])).toEqual([
      ['extra', 'unknown-key'],
      ['version', 'unsupported-version'],
      ['pages[1].id', 'duplicate-id'],
      ['pages[1].doc.nodes[0].id', 'invalid-type'],
      ['pages[2].id', 'invalid-value'],
      ['pages[2].name', 'invalid-type'],
      ['pages[2].doc', 'required'],
    ]);
  });

  it('refuses a file with no pages', () => {
    const result = validateFile({ version: 1, pages: [] });
    expect(result.ok ? [] : result.issues.map(i => i.code)).toEqual([
      'too-small',
    ]);
  });
});

describe('page helpers', () => {
  it('add a page with the next free id, where asked', () => {
    expect(newPageId(FILE)).toBe('page:1');
    const added = addPage(FILE, { name: 'Notes' }, 1);
    expect(added.pages.map(p => p.id)).toEqual([
      'overview',
      'page:1',
      'page:2',
    ]);
    expect(added.pages[1]).toEqual({
      id: 'page:1',
      name: 'Notes',
      doc: { version: 1, nodes: [], edges: [] },
    });
    expect(FILE.pages).toHaveLength(2);
    expect(addPage(FILE, { id: 'overview' }).pages[2]?.id).toBe('page:1');
    expect(addPage(FILE, { id: 'mine' }).pages[2]?.id).toBe('mine');
    expect(validateFile(added).ok).toBe(true);
  });

  it('rename, move and remove, never below one page', () => {
    expect(renamePage(FILE, 'page:2', 'Details').pages[1]?.name).toBe(
      'Details'
    );
    expect(renamePage(FILE, 'overview', '').pages[0]).toEqual({
      id: 'overview',
      doc: ONE,
    });
    expect(renamePage(FILE, 'nope', 'x')).toBe(FILE);
    expect(movePage(FILE, 'overview', 5).pages.map(p => p.id)).toEqual([
      'page:2',
      'overview',
    ]);
    expect(movePage(FILE, 'overview', 0)).toBe(FILE);
    const one = removePage(FILE, 'overview');
    expect(one.pages.map(p => p.id)).toEqual(['page:2']);
    expect(removePage(one, 'page:2')).toBe(one);
  });

  it('duplicate a page as a whole copy after it', () => {
    const copied = duplicatePage(FILE, 'overview');
    expect(copied.pages.map(p => [p.id, p.name])).toEqual([
      ['overview', 'Overview'],
      ['page:1', 'Overview'],
      ['page:2', undefined],
    ]);
    expect(copied.pages[1]?.doc).toEqual(ONE);
    expect(copied.pages[1]?.doc).not.toBe(ONE);
  });

  it('set a page document', () => {
    const doc: DiagramDoc = { version: 1, nodes: [], edges: [] };
    expect(setPageDoc(FILE, 'page:2', doc).pages[1]?.doc).toBe(doc);
    expect(setPageDoc(FILE, 'page:2', TWO)).toBe(FILE);
  });
});

describe('page links', () => {
  it('are links a document keeps', () => {
    for (const id of ['page:1', 'overview', 'a.b_c-d:9'])
      expect(isUsableLink(pageLink(id))).toBe(true);
  });

  it('read back to the page they name', () => {
    expect(readPageLink(pageLink('page:12'))).toBe('page:12');
    expect(readPageLink('#page=a&element=n1')).toBe('a');
    expect(readPageLink('#top')).toBeUndefined();
    expect(readPageLink('#page=')).toBeUndefined();
    expect(readPageLink('https://x.test/#page=a')).toBeUndefined();
  });
});
