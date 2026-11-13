import rehypeStringify from 'rehype-stringify';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDrawsmithCache } from './cache';
import type { DrawsmithMarkdownOptions } from './draw';
import { remarkDrawsmith } from './remark';
import { filesIn, temporaryFolder } from './test-node';

const drawn = vi.hoisted(() => ({ count: 0 }));

vi.mock('@drawsmith/core/render', async original => {
  const real = await original<typeof import('@drawsmith/core/render')>();
  return {
    ...real,
    renderDiagram: (...args: Parameters<typeof real.renderDiagram>) => {
      drawn.count++;
      return real.renderDiagram(...args);
    },
  };
});

const PAGE = [
  '```mermaid',
  'flowchart TD',
  '  A[Cached] --> B[Once]',
  '```',
  '',
  '```mermaid',
  'flowchart LR',
  '  C --> D',
  '```',
].join('\n');

async function build(options: DrawsmithMarkdownOptions = {}): Promise<string> {
  const file = await unified()
    .use(remarkParse)
    .use(remarkDrawsmith, options)
    .use(remarkRehype)
    .use(rehypeStringify)
    .process(PAGE);
  return String(file);
}

describe('the cache', () => {
  beforeEach(() => {
    clearDrawsmithCache();
    drawn.count = 0;
  });
  afterEach(() => clearDrawsmithCache());

  it('draws each diagram once in a process', async () => {
    const first = await build();
    expect(drawn.count).toBe(2);
    const second = await build();
    expect(drawn.count).toBe(2);
    expect(second).toBe(first);
  });

  it('draws again when an option changes, and not with the cache off', async () => {
    await build();
    await build({ colors: 'dark' });
    expect(drawn.count).toBe(4);
    await build({ cache: false });
    await build({ cache: false });
    expect(drawn.count).toBe(8);
  });

  it('keeps drawings in a folder across processes', async () => {
    const folder = temporaryFolder();
    try {
      const first = await build({ cacheDir: folder.dir });
      // Two diagrams, and the small ones that print the drawing code.
      const afterFirst = drawn.count;
      expect(filesIn(folder.dir).filter(f => f.endsWith('.json'))).toHaveLength(
        2
      );
      clearDrawsmithCache();
      const second = await build({ cacheDir: folder.dir });
      // The memory was emptied, so both came from the folder.
      expect(drawn.count).toBe(afterFirst);
      expect(second).toBe(first);
      expect(filesIn(folder.dir).filter(f => f.endsWith('.tmp'))).toEqual([]);
    } finally {
      folder.remove();
    }
  });
});
