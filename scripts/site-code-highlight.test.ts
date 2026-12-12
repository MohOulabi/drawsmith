/* Every code block on the site is coloured the same way in every build.
   Shiki gives up on a line that takes longer than its time limit to read
   and leaves the rest of it in one plain span. The first line a grammar
   reads in a build process is slow (its patterns are compiled then), and
   a busy machine makes it slower, so with a limit the same block came out
   coloured in one build and plain in the next. Here the clock jumps a
   second on every reading, as on the busiest machine, and the blocks must
   still be coloured. */

import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CODE_HIGHLIGHT,
  CODE_LANGUAGES,
  HIGHLIGHT_OPTIONS,
} from '../site/lib/code-highlight';

/* Fumadocs is the site's dependency, so it is found from the site. */
const fromSite = createRequire(
  join(import.meta.dirname, '../site/package.json')
);
const load = (name: string) =>
  import(pathToFileURL(fromSite.resolve(name)).href);
const { highlightHast } = await load('fumadocs-core/highlight');
const { rehypeCode } = await load('fumadocs-core/mdx-plugins/rehype-code');

interface Node {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: Node[];
}

/** A clock that has moved on a second each time it is read. */
function slowClock() {
  let now = Date.now();
  vi.spyOn(Date, 'now').mockImplementation(() => (now += 1000));
}

afterEach(() => {
  vi.restoreAllMocks();
});

/** The colours of the spans in each line of a coloured block. */
function lineColours(tree: Node): string[][] {
  const lines: string[][] = [];
  const walk = (node: Node) => {
    if (node.tagName === 'span' && hasClass(node, 'line')) {
      lines.push(
        (node.children ?? [])
          .filter(c => c.tagName === 'span')
          .map(c => String(c.properties?.style ?? ''))
      );
      return;
    }
    for (const child of node.children ?? []) walk(child);
  };
  walk(tree);
  return lines;
}

function hasClass(node: Node, name: string): boolean {
  const c = node.properties?.className ?? node.properties?.class;
  return Array.isArray(c) ? c.includes(name) : String(c ?? '').includes(name);
}

/** A page's code fence, as the Markdown reader leaves it. */
function fence(lang: string, code: string): Node {
  return {
    type: 'root',
    children: [
      {
        type: 'element',
        tagName: 'pre',
        properties: {},
        children: [
          {
            type: 'element',
            tagName: 'code',
            properties: { className: [`language-${lang}`] },
            children: [{ type: 'text', value: code }],
          },
        ],
      },
    ],
  };
}

const SAMPLES: Record<string, string> = {
  bash: 'npm install @drawsmith/react @drawsmith/core',
  tsx: "import { Diagram } from '@drawsmith/react';\nexport const a = <Diagram doc={doc} />;",
  json: '{ "nodes": [1, 2] }',
};

describe('code is coloured the same on a slow machine', () => {
  it('colours every line of a fence, however long the first reading takes', async () => {
    const run = rehypeCode(CODE_HIGHLIGHT);
    for (const [lang, code] of Object.entries(SAMPLES)) {
      const tree = fence(lang, code);
      slowClock();
      await run(tree as never, { path: 'x.mdx' } as never, () => undefined);
      vi.restoreAllMocks();
      for (const line of lineColours(tree))
        expect(
          new Set(line).size,
          `${lang}: ${line.join(' ')}`
        ).toBeGreaterThan(1);
    }
  });

  it('colours a file a component shows, however long the first reading takes', async () => {
    for (const [lang, code] of Object.entries(SAMPLES)) {
      slowClock();
      const tree = (await highlightHast(code, {
        ...HIGHLIGHT_OPTIONS,
        lang,
      })) as unknown as Node;
      vi.restoreAllMocks();
      for (const line of lineColours(tree))
        expect(
          new Set(line).size,
          `${lang}: ${line.join(' ')}`
        ).toBeGreaterThan(1);
    }
  });

  it("colours the home page's code, however long the first reading takes", async () => {
    const { highlighterFor, textOf, tokensOf } = await import(
      '../site/home/highlight'
    );
    const highlighter = await highlighterFor(['tsx', 'sh']);
    for (const [lang, code] of [
      ['tsx', "import { writeFile } from 'node:fs/promises';"],
      ['sh', SAMPLES.bash as string],
    ] as const) {
      slowClock();
      const lines = tokensOf(highlighter, code, lang);
      vi.restoreAllMocks();
      expect(textOf(lines)).toBe(code);
      for (const line of lines)
        expect(
          new Set(line.map(run => run[1])).size,
          `${lang}: ${JSON.stringify(line)}`
        ).toBeGreaterThan(1);
    }
  });

  it('names every language the samples use among the ones loaded up front', () => {
    for (const lang of ['bash', 'tsx', 'json'])
      expect(CODE_LANGUAGES).toContain(lang);
  });
});
