import rehypeStringify from 'rehype-stringify';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import { describe, expect, it } from 'vitest';
import type { DiagramEvent, DrawsmithMarkdownOptions } from './draw';
import { parseMeta } from './meta';
import { remarkDrawsmith } from './remark';

/** A file of two pages, the second with a repair to make. */
const FILE = JSON.stringify({
  version: 1,
  pages: [
    {
      id: 'overview',
      name: 'Overview',
      doc: { version: 1, nodes: [{ id: 'a', label: 'First page' }], edges: [] },
    },
    {
      id: 'details',
      name: 'Sign in',
      doc: {
        version: 1,
        nodes: [{ id: 'b', label: 'Second page', shape: 'blob' }],
        edges: [],
      },
    },
  ],
});

function fence(body: string, meta = ''): string {
  return `\`\`\`drawsmith${meta ? ` ${meta}` : ''}\n${body}\n\`\`\`\n`;
}

async function page(
  markdown: string,
  options: DrawsmithMarkdownOptions = {}
): Promise<{ html: string; events: DiagramEvent[] }> {
  const events: DiagramEvent[] = [];
  const file = await unified()
    .use(remarkParse)
    .use(remarkDrawsmith, { ...options, onDiagram: e => events.push(e) })
    .use(remarkRehype)
    .use(rehypeStringify)
    .process(markdown);
  return { html: String(file), events };
}

describe('a fence holding a file of pages', () => {
  it('reads page= by id or by name, quoted or not', () => {
    expect(parseMeta('page=details').page).toBe('details');
    expect(parseMeta('page="Sign in" title=x').page).toBe('Sign in');
    expect(parseMeta('page=').page).toBeUndefined();
  });

  it('draws the first page without page=', async () => {
    const { html, events } = await page(fence(FILE));
    expect(html).toContain('<figure class="drawsmith">');
    expect(html).toContain('First page');
    expect(html).not.toContain('Second page');
    expect(events[0]?.status).toBe('ok');
  });

  it('draws the page named by its id or its name, with its repairs said', async () => {
    const { html, events } = await page(
      [fence(FILE, 'page=details'), fence(FILE, 'page="Sign in"')].join('\n')
    );
    expect(html).toContain('Second page');
    expect(html).not.toContain('First page');
    const [byId, byName] = events;
    expect(byId?.result.warnings).toEqual([
      expect.objectContaining({
        from: 'document',
        code: 'kept-unknown-value',
        path: 'pages[1].doc.nodes[0].shape',
      }),
    ]);
    const svgs = html.match(/<svg[\s\S]*?<\/svg>/g) ?? [];
    expect(svgs).toHaveLength(2);
    expect(byName?.status).toBe('ok');
  });

  it('keys each page apart, and leaves a drawing without page= as it was', async () => {
    const first = await page(fence(FILE, 'page=overview'), { cache: false });
    const plain = await page(fence(FILE), { cache: false });
    const ids = (html: string): string[] =>
      [...html.matchAll(/id="(drawsmith-[0-9a-f]{12})/g)].map(m => m[1] ?? '');
    expect(ids(first.html)[0]).not.toBe(ids(plain.html)[0]);
    const other = await page(fence(FILE, 'page=details'), { cache: false });
    expect(ids(other.html)[0]).not.toBe(ids(first.html)[0]);
  });

  it('fails on a page that is not there, as any block that cannot be drawn', async () => {
    const { html, events } = await page(fence(FILE, 'page=nope'));
    expect(events[0]?.status).toBe('error');
    expect(html).toContain('This diagram is not drawn: no page is "nope"');
    expect(html).toContain('<pre><code class="language-drawsmith">');
    await expect(
      page(fence(FILE, 'page=nope'), { failure: 'throw' })
    ).rejects.toThrow(/no page is "nope"/);
    const one = await page(
      fence('{"version":1,"nodes":[{"id":"a"}],"edges":[]}', 'page=a')
    );
    expect(one.events[0]?.status).toBe('error');
    expect(one.html).toContain('this block holds one diagram');
  });
});
