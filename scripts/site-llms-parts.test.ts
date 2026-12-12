/* The files of whole pages the site writes for assistants
   (`site/lib/markdown/llms-parts.ts`): a block repeated within a file is
   written once, the reference's tables stay in each page's own Markdown,
   a long page stops at a heading, and a large group is split between
   pages, each file within its limit. */

import { describe, expect, it } from 'vitest';
import {
  LLMS_PAGE_MAX_BYTES,
  LLMS_PART_MAX_BYTES,
} from '../site/lib/markdown/llms-limit';
import {
  markdownBlocks,
  PAGE_BREAK,
  type PartPage,
  partFiles,
  sizeWords,
  slugOf,
  wholeFile,
} from '../site/lib/markdown/llms-parts';

const WORDS = { name: 'Docs', index: 'https://example.dev/llms.txt' };

function page(title: string, body: string, tablesApart = false): PartPage {
  const slug = slugOf(title);
  return {
    title,
    address: `https://example.dev/docs/${slug}`,
    markdown: `https://example.dev/docs/${slug}.md`,
    text: `# ${title}\n\nWhat ${title} is.\n\n${body}\n`,
    ...(tablesApart ? { tablesApart } : {}),
  };
}

const FILE = `**\`app/page.tsx\`**, new file:\n\n\`\`\`tsx title="app/page.tsx"\n${'export const line = 1;\n'.repeat(30)}\n\n// after a blank line\n\`\`\``;

describe('the files of whole pages', () => {
  it('cut Markdown into blocks with a fence whole', () => {
    expect(markdownBlocks('a\n\n```ts\nx\n\ny\n```\n\nb')).toEqual([
      'a',
      '```ts\nx\n\ny\n```',
      'b',
    ]);
  });

  it('write an example file once and name the page that has it', () => {
    const [file] = partFiles(
      {
        slug: 'guides',
        title: 'Guides',
        pages: [page('First', FILE), page('Second', FILE)],
      },
      WORDS
    );
    expect(file?.text.split('export const line').length).toBe(31);
    expect(file?.text).toContain('The same file as on the page "First" above.');
    expect(file?.text.split(PAGE_BREAK)).toHaveLength(3);
    expect(file?.text).toContain(
      'Address: https://example.dev/docs/second (Markdown: https://example.dev/docs/second.md)'
    );
  });

  it("leave the reference's tables in the page's own Markdown", () => {
    const table =
      '| Name | Type |\n| --- | --- |\n| `a` | `A` |\n| `b` | `B` |';
    const [file] = partFiles(
      {
        slug: 'reference-core',
        title: 'Reference: core',
        pages: [page('Store', `**Parameters:**\n\n${table}`, true)],
      },
      WORDS
    );
    expect(file?.text).not.toContain('| `a` |');
    expect(file?.text).toContain(
      "**Parameters:** 2 rows, in the page's own Markdown."
    );
  });

  it('stop a long page at a heading and name what is left', () => {
    const long = (n: number) =>
      `## Part ${n}\n\n${`A sentence that fills the page. `.repeat(200)}`;
    const body = [1, 2, 3, 4, 5, 6, 7, 8].map(long).join('\n\n');
    const [file] = partFiles(
      { slug: 'learn', title: 'Learn', pages: [page('Stability', body)] },
      WORDS
    );
    const text = file?.text ?? '';
    expect(Buffer.byteLength(text)).toBeLessThan(LLMS_PAGE_MAX_BYTES + 3000);
    expect(text).toContain('The rest of this page is in its own Markdown');
    expect(text).toContain('"Part 8"');
  });

  it('split a large group between pages, each file within its limit', () => {
    const pages = Array.from({ length: 12 }, (_, i) =>
      page(
        `Page ${i + 1}`,
        Array.from(
          { length: 6 },
          (_, j) =>
            `## Part ${j}\n\n${`Words of page ${i}, part ${j}. `.repeat(250)}`
        ).join('\n\n')
      )
    );
    const files = partFiles(
      { slug: 'guides-layout', title: 'Guides: Layout', pages },
      WORDS
    );
    expect(files.length).toBeGreaterThan(1);
    expect(files.map(f => f.name)).toEqual(
      files.map((_, i) => (i ? `guides-layout-${i + 1}` : 'guides-layout'))
    );
    for (const f of files)
      expect(Buffer.byteLength(f.text)).toBeLessThanOrEqual(
        LLMS_PART_MAX_BYTES
      );
    expect(files.flatMap(f => f.pages)).toEqual(pages.map(p => p.title));
  });

  it('name a group by its title', () => {
    expect(slugOf('@drawsmith/react/edit')).toBe('react-edit');
    expect(slugOf('Build an editor')).toBe('build-an-editor');
  });
});

describe('the one file of every page', () => {
  const long = (n: number) =>
    `## Part ${n}\n\n${'A sentence that fills the page. '.repeat(200)}`;
  const groups = [
    { slug: 'learn', title: 'Learn', pages: [page('Start', FILE)] },
    {
      slug: 'guides-layout',
      title: 'Guides: Layout',
      pages: [
        page('Layout', FILE),
        page('Stability', [1, 2, 3, 4, 5, 6, 7, 8].map(long).join('\n\n')),
      ],
    },
  ];
  const file = wholeFile(groups, WORDS);

  it('holds every page once, in order, each after a page break', () => {
    expect(file.pages).toEqual(['Start', 'Layout', 'Stability']);
    expect(file.text.split(PAGE_BREAK)).toHaveLength(4);
    for (const slug of ['start', 'layout', 'stability'])
      expect(
        file.text.split(`\nAddress: https://example.dev/docs/${slug} (`)
      ).toHaveLength(2);
    expect(file.text).toContain(
      '### Guides: Layout\n\n- Layout: https://example.dev/docs/layout\n- Stability: https://example.dev/docs/stability'
    );
  });

  it('keeps a long page whole and a repeated file once', () => {
    expect(file.text).toContain('"Part 8"'.slice(1, -1));
    expect(file.text).not.toContain('The rest of this page');
    expect(file.text.split('export const line').length).toBe(31);
    expect(file.text).toContain('The same file as on the page "Start" above.');
  });

  it('states its own size', () => {
    const bytes = Buffer.byteLength(file.text);
    expect(file.text).toContain(`3 pages, ${sizeWords(bytes)}.`);
    expect(sizeWords(1_234_567)).toBe('1.2 MB');
    expect(sizeWords(840_001)).toBe('841 KB');
  });
});
