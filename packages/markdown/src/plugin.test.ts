import { evaluate } from '@mdx-js/mdx';
import rehypeRaw from 'rehype-raw';
import rehypeStringify from 'rehype-stringify';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import { describe, expect, it } from 'vitest';
import type { DiagramEvent, DrawsmithMarkdownOptions } from './draw';
import { rehypeDrawsmith } from './rehype';
import { remarkDrawsmith } from './remark';

const FLOW = 'flowchart LR\n  A[Write] --> B[Build] --> C[Ship]';
const SEQUENCE =
  'sequenceDiagram\n  Reader->>Site: Open page\n  Site-->>Reader: Diagram';
const GANTT = 'gantt\n  title Plan\n  section One\n  Task :a1, 2024-01-01, 3d';

function fence(lang: string, body: string, meta = ''): string {
  return `\`\`\`${lang}${meta ? ` ${meta}` : ''}\n${body}\n\`\`\`\n`;
}

async function viaRemark(
  markdown: string,
  options: DrawsmithMarkdownOptions = {}
): Promise<{ html: string; messages: string[] }> {
  const file = await unified()
    .use(remarkParse)
    .use(remarkDrawsmith, options)
    .use(remarkRehype)
    .use(rehypeStringify)
    .process(markdown);
  return { html: String(file), messages: file.messages.map(m => m.reason) };
}

async function viaRehype(
  markdown: string,
  options: DrawsmithMarkdownOptions = {},
  raw = false
): Promise<{ html: string; messages: string[] }> {
  const parsed = unified()
    .use(remarkParse)
    .use(remarkRehype, { allowDangerousHtml: raw });
  const file = await (raw ? parsed.use(rehypeRaw) : parsed)
    .use(rehypeDrawsmith, options)
    .use(rehypeStringify)
    .process(markdown);
  return { html: String(file), messages: file.messages.map(m => m.reason) };
}

function ids(html: string): string[] {
  return [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1] as string);
}

/** Holds that markup can run nothing and fetch nothing. */
function expectInert(html: string): void {
  expect(html).not.toMatch(/<script/i);
  expect(html).not.toMatch(/\son[a-z]+=/i);
  expect(html).not.toMatch(/href=|src=|url\(|@import/i);
  const urls = [...html.matchAll(/[a-z]+:\/\/[^\s"')]+/gi)].map(m => m[0]);
  expect(urls.filter(u => u !== 'http://www.w3.org/2000/svg')).toEqual([]);
}

describe('remarkDrawsmith', () => {
  it('draws a mermaid fence as an inline SVG in a figure', async () => {
    const { html } = await viaRemark(`# Title\n\n${fence('mermaid', FLOW)}`);
    expect(html).toMatch(/^<h1>Title<\/h1>\n<figure class="drawsmith"><svg /);
    expect(html).toContain('role="img"');
    expect(html).toContain('<title id="');
    expect(html).toContain('<desc id="');
    expect(html).toContain('Flowchart, left to right, with 3 steps');
    expect(html).not.toContain('<pre>');
    expect(html).not.toContain('<img');
    expectInert(html);
  });

  it('draws a drawsmith fence holding a document in JSON', async () => {
    const doc = {
      version: 1,
      nodes: [
        { id: 'a', label: 'From JSON' },
        { id: 'b', label: 'Drawn' },
      ],
      edges: [{ id: 'e', from: 'a', to: 'b' }],
    };
    const { html } = await viaRemark(
      fence('drawsmith', JSON.stringify(doc, null, 2))
    );
    expect(html).toContain('<figure class="drawsmith">');
    expect(html).toContain('From JSON');
  });

  it('gives every diagram on a page its own ids', async () => {
    const page = [FLOW, SEQUENCE, FLOW]
      .map(b => fence('mermaid', b))
      .join('\n');
    const { html } = await viaRemark(page);
    expect(html.match(/<svg /g)).toHaveLength(3);
    const all = ids(html);
    expect(all).toHaveLength(9);
    expect(new Set(all).size).toBe(all.length);
    for (const [, refs = ''] of html.matchAll(/aria-labelledby="([^"]+)"/g))
      for (const ref of refs.split(' ')) expect(all).toContain(ref);
  });

  it('writes colours as the colors option says', async () => {
    const page = (await viaRemark(fence('mermaid', FLOW))).html;
    expect(page).not.toContain('<style>');
    expect(page).toContain('var(--drawsmith-');
    const light = (await viaRemark(fence('mermaid', FLOW), { colors: 'light' }))
      .html;
    const dark = (await viaRemark(fence('mermaid', FLOW), { colors: 'dark' }))
      .html;
    expect(light).toContain('<style>');
    expect(dark).toContain('<style>');
    expect(light).not.toBe(dark);
    expect(light).not.toContain('prefers-color-scheme');
    const system = (
      await viaRemark(fence('mermaid', FLOW), { colors: 'system' })
    ).html;
    expect(system).toContain('prefers-color-scheme:dark');
  });

  it('draws in the theme it is given, and keys the drawing by it', async () => {
    const { createTheme } = await import('@drawsmith/core/svg');
    const theme = createTheme({ node: { fontSize: 27, strokeWidth: 3.25 } });
    const plain = await viaRemark(fence('mermaid', FLOW), { colors: 'light' });
    const themed = await viaRemark(fence('mermaid', FLOW), {
      colors: 'light',
      theme,
    });
    expect(themed.html).toContain('font-size="27"');
    expect(themed.html).toContain('stroke-width="3.25"');
    expect(plain.html).not.toContain('font-size="27"');
    const again = await viaRemark(fence('mermaid', FLOW), {
      colors: 'light',
      theme: createTheme({ node: { fontSize: 27, strokeWidth: 3.25 } }),
    });
    expect(again.html).toBe(themed.html);
  });

  it('measures and draws with a font set, and keys the drawing by it', async () => {
    const { createFontSet } = await import('@drawsmith/core/font-set');
    const { INTER_ARABIC_400_ITALIC } = await import(
      '@drawsmith/core/text/faces/400-italic'
    );
    // the bundled italic under another name stands in for a host's font
    const fontSet = createFontSet({
      faces: [
        {
          face: { ...INTER_ARABIC_400_ITALIC, family: 'Second', italic: false },
        },
      ],
    });
    const doc = JSON.stringify({
      version: 1,
      nodes: [
        {
          id: 'a',
          label: 'Payment service and its ledger of record',
          style: { font: 'Second' },
        },
      ],
      edges: [],
    });
    const plain = await viaRemark(fence('drawsmith', doc), { colors: 'light' });
    const drawn = await viaRemark(fence('drawsmith', doc), {
      colors: 'light',
      fontSet,
    });
    expect(drawn.html).toContain('font-family="Second"');
    expect(plain.html).toContain(
      'font-family="&#x27;Second&#x27;, var(--drawsmith-font)"'
    );
    expect(drawn.html.match(/id="(drawsmith-[0-9a-f]+)"/)?.[1]).not.toBe(
      plain.html.match(/id="(drawsmith-[0-9a-f]+)"/)?.[1]
    );
  });

  it('names the diagram from the fence title', async () => {
    const { html } = await viaRemark(
      fence('mermaid', FLOW, 'title="Release flow" direction=TB')
    );
    expect(html).toMatch(/<title id="[^"]+">Release flow<\/title>/);
  });

  it('leaves a block marked nodraw as code', async () => {
    const { html } = await viaRemark(fence('mermaid', FLOW, 'nodraw'));
    expect(html).toContain('<pre><code class="language-mermaid">');
    expect(html).not.toContain('<svg');
  });

  it('draws only the languages it is given', async () => {
    const { html } = await viaRemark(fence('mermaid', FLOW), {
      languages: ['drawsmith'],
    });
    expect(html).not.toContain('<svg');
  });

  it('keeps an unsupported type as code with a note, and does not throw', async () => {
    const { html, messages } = await viaRemark(fence('mermaid', GANTT));
    expect(html).toContain(
      '<p class="drawsmith-note">This diagram is not drawn: Drawsmith does not draw <code>gantt</code> diagrams yet.</p>'
    );
    expect(html).toContain('<pre><code class="language-mermaid">gantt');
    expect(messages).toHaveLength(1);
  });

  it('keeps the block without a note when asked', async () => {
    const { html } = await viaRemark(fence('mermaid', GANTT), {
      failure: 'code',
    });
    expect(html).not.toContain('drawsmith-note');
    expect(html).toContain('<pre><code class="language-mermaid">gantt');
  });

  it('fails the file when asked to throw', async () => {
    await expect(
      viaRemark(fence('mermaid', GANTT), { failure: 'throw' })
    ).rejects.toThrow(/gantt/);
  });

  it('says an empty block and invalid JSON are not drawn', async () => {
    const empty = await viaRemark('```mermaid\n```\n');
    expect(empty.html).toContain('the block is empty.');
    expect(empty.html).toContain('<pre><code class="language-mermaid">');
    const broken = await viaRemark(fence('drawsmith', '{ "nodes": [ }'));
    expect(broken.html).toContain('not valid JSON');
    expect(broken.html).toContain('<pre><code class="language-drawsmith">');
  });

  it('tells onDiagram about every block, in page order', async () => {
    const events: DiagramEvent[] = [];
    await viaRemark(
      [
        fence('mermaid', FLOW, 'title="One"'),
        fence('mermaid', GANTT),
        fence('mermaid', FLOW, 'nodraw'),
      ].join('\n'),
      { onDiagram: e => events.push(e) }
    );
    expect(events.map(e => [e.status, e.title])).toEqual([
      ['ok', 'One'],
      ['unsupported', undefined],
    ]);
  });

  it('gives the same bytes on every run', async () => {
    const page = [FLOW, SEQUENCE].map(b => fence('mermaid', b)).join('\n');
    const a = await viaRemark(page, { cache: false });
    const b = await viaRemark(page, { cache: false });
    expect(a.html).toBe(b.html);
  });
});

describe('rehypeDrawsmith', () => {
  it('draws what remark-rehype leaves', async () => {
    const { html } = await viaRehype(
      `Text.\n\n${fence('mermaid', FLOW, 'title="Pipeline"')}`
    );
    expect(html).toContain('<figure class="drawsmith"><svg');
    expect(html).toMatch(/<title id="[^"]+">Pipeline<\/title>/);
    expectInert(html);
  });

  it('draws a block written as raw HTML', async () => {
    const { html } = await viaRehype(
      `<pre><code class="language-mermaid">${FLOW}</code></pre>\n`,
      {},
      true
    );
    expect(html).toContain('<figure class="drawsmith"><svg');
  });

  it('gives the same markup as the remark plugin', async () => {
    const page = [FLOW, SEQUENCE, GANTT]
      .map(b => fence('mermaid', b))
      .join('\n');
    expect((await viaRehype(page)).html).toBe((await viaRemark(page)).html);
  });

  it('finds nothing left to draw after the remark plugin', async () => {
    const file = await unified()
      .use(remarkParse)
      .use(remarkDrawsmith)
      .use(remarkRehype)
      .use(rehypeDrawsmith, { failure: 'throw' })
      .use(rehypeStringify)
      .process(fence('mermaid', FLOW));
    expect(String(file).match(/<svg /g)).toHaveLength(1);
  });

  it('keeps an unsupported type as code with a note', async () => {
    const { html } = await viaRehype(fence('mermaid', GANTT));
    expect(html).toContain('<p class="drawsmith-note">');
    expect(html).toContain('<pre><code class="language-mermaid">gantt');
  });
});

/** A JSX runtime that builds plain records, to read what MDX made. */
interface Made {
  type: unknown;
  props: Record<string, unknown> & { children?: unknown };
}

function make(type: unknown, props: Made['props']): Made {
  return { type, props };
}

function find(node: unknown, type: string): Made | undefined {
  if (Array.isArray(node))
    for (const child of node) {
      const hit = find(child, type);
      if (hit) return hit;
    }
  if (node && typeof node === 'object' && 'props' in node) {
    const made = node as Made;
    if (made.type === type) return made;
    if (typeof made.type === 'function')
      return find((made.type as (p: unknown) => unknown)(made.props), type);
    return find(made.props.children, type);
  }
  return undefined;
}

describe('remarkDrawsmith in MDX', () => {
  it.each(['page', 'dark'] as const)(
    'compiles a page with a diagram in %s colours',
    async colors => {
      const mdx = `# Page\n\n<Note>Hello</Note>\n\n${fence('mermaid', FLOW, 'title="In MDX"')}`;
      const module = await evaluate(mdx, {
        Fragment: 'fragment',
        jsx: make,
        jsxs: make,
        remarkPlugins: [[remarkDrawsmith, { colors }]],
      });
      const page = module.default({
        components: { Note: (p: { children?: unknown }) => p.children },
      } as never);
      const figure = find(page, 'figure');
      expect(figure?.props.className).toBe('drawsmith');
      const svg = find(page, 'svg');
      expect(svg?.props.viewBox).toMatch(/^[\d.-]+ [\d.-]+ [\d.]+ [\d.]+$/);
      expect(svg?.props.role).toBe('img');
      expect(find(page, 'title')?.props.children).toBe('In MDX');
      if (colors === 'dark')
        expect(String(find(page, 'style')?.props.children)).toContain(
          '--drawsmith-'
        );
    }
  );
});
