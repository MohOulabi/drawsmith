import { describe, expect, it } from 'vitest';
import { here, readText } from '../schema/test-files';
import { validateFile } from '../schema/validate-file';
import {
  addPage,
  coerceFile,
  type DiagramFile,
  duplicatePage,
  movePage,
  pageLink,
  readPageLink,
  removePage,
  renamePage,
} from '.';

/** The docs site's reference page site/content/docs/reference/files-with-pages.mdx. */
const PAGE = readText(
  here('../../../../site/content/docs/reference/files-with-pages.mdx')
);

/** The lines of this file between `// docs:<name>` and `// docs:end`,
 *  their common indent taken off, as the page quotes them. */
function quoted(name: string): string {
  const source = readText(here('../file/docs.test.ts'));
  const start = source.indexOf(`// docs:${name}\n`);
  const end = source.indexOf('// docs:end', start);
  const lines = source
    .slice(source.indexOf('\n', start) + 1, end)
    .split('\n')
    .filter((line, i, all) => i < all.length - 1 || line.trim() !== '');
  const indent = Math.min(
    ...lines.filter(l => l.trim()).map(l => /^ */.exec(l)?.[0].length ?? 0)
  );
  return lines.map(l => l.slice(indent)).join('\n');
}

/** The page's first fence of a language, its text. */
function fence(language: string): string {
  const open = PAGE.indexOf(`\`\`\`${language}\n`);
  const start = PAGE.indexOf('\n', open) + 1;
  return PAGE.slice(start, PAGE.indexOf('```', start));
}

const FILE: DiagramFile = {
  version: 1,
  pages: [
    {
      id: 'overview',
      name: 'Overview',
      doc: {
        version: 1,
        nodes: [{ id: 'more', label: 'More', link: '#page=page:2' }],
        edges: [],
      },
    },
    { id: 'page:2', doc: { version: 1, nodes: [], edges: [] } },
  ],
};

describe('the page on files with pages', () => {
  it('shows a valid file', () => {
    const shown = JSON.parse(fence('json')) as unknown;
    expect(validateFile(shown).ok).toBe(true);
    expect(coerceFile(shown).file).toEqual(shown);
  });

  it('reads a file as the page shows', () => {
    const text = JSON.stringify({
      version: 1,
      pages: [{ id: 'a', doc: { nodes: [{ id: 'n', shape: 'blob' }] } }],
    });
    const said: string[] = [];
    const opened: [DiagramFile, string][] = [];
    const console = {
      warn: (...words: (string | undefined)[]) => said.push(words.join(' ')),
    };
    const open = (file: DiagramFile, from: string) => opened.push([file, from]);
    // docs:read
    const read = coerceFile(JSON.parse(text));
    for (const n of read.notes) console.warn(n.page, n.path, n.message);
    open(read.file, read.from);
    // docs:end
    expect(opened[0]?.[1]).toBe('file');
    expect(said).toContain(
      'a pages[0].doc.version No version: read as a version 1 document and wrote version 1.'
    );
    expect(PAGE).toContain(quoted('read'));
  });

  it('checks a file strictly as the page shows', () => {
    const said: string[] = [];
    const console = {
      warn: (issues: { path: string; code: string }[]) =>
        said.push(...issues.map(i => `${i.path} ${i.code}`)),
    };
    const file = { version: 1, pages: [{ id: 'a b', doc: {} }] };
    // docs:validate
    const checked = validateFile(file);
    if (!checked.ok) console.warn(checked.issues);
    // docs:end
    expect(said[0]).toBe('pages[0].id invalid-value');
    expect(PAGE).toContain(quoted('validate'));
  });

  it('changes the pages as the page shows', () => {
    const file = FILE;
    // docs:change
    let next = addPage(file, { name: 'Details' });
    next = renamePage(next, 'overview', 'Summary');
    next = movePage(next, 'overview', 1);
    next = duplicatePage(next, 'overview');
    next = removePage(next, 'page:2');
    // docs:end
    expect(next.pages.map(p => [p.id, p.name])).toEqual([
      ['overview', 'Summary'],
      ['page:3', 'Summary'],
      ['page:1', 'Details'],
    ]);
    expect(validateFile(next).ok).toBe(true);
    expect(PAGE).toContain(quoted('change'));
  });

  it('follows a link to a page as the page shows', () => {
    const file = FILE;
    const shown: string[] = [];
    const opened: string[] = [];
    const showPage = (id: string) => shown.push(id);
    const window = { open: (href: string) => opened.push(href) };
    // docs:links
    const link = pageLink('details');

    function follow(href: string) {
      const id = readPageLink(href);
      if (id && file.pages.some(p => p.id === id)) showPage(id);
      else window.open(href);
    }
    // docs:end
    follow(FILE.pages[0]?.doc.nodes[0]?.link as string);
    follow(link);
    follow('https://example.com');
    expect(shown).toEqual(['page:2']);
    expect(opened).toEqual(['#page=details', 'https://example.com']);
    expect(PAGE).toContain(quoted('links'));
  });
});
