import { afterEach, describe, expect, it, vi } from 'vitest';

import { fromMermaid } from './from-mermaid';
import { loadMermaid } from './load';
import { mermaidFiles, stressFiles } from './test-helpers';

/* `loadMermaid` gives exactly what `fromMermaid` gives, loading the reader
   for a type when its header is seen; a reader that cannot be loaded ends
   in a plain failure, and is tried again next time. */

const FILES = [
  ...mermaidFiles('flowchart'),
  ...mermaidFiles('architecture'),
  ...mermaidFiles('messy'),
  ...mermaidFiles('sequence'),
  ...mermaidFiles('class'),
  ...mermaidFiles('er'),
  ...mermaidFiles('state'),
  ...mermaidFiles('mindmap'),
  ...mermaidFiles('timeline'),
  ...mermaidFiles('journey'),
  ...mermaidFiles('kanban'),
];

describe('loadMermaid', () => {
  afterEach(() => {
    vi.doUnmock('./read/flowchart');
    vi.resetModules();
  });

  it('has files to check', () => {
    expect(FILES.length).toBeGreaterThanOrEqual(48);
  });

  it.each(FILES)(
    '%s reads as fromMermaid does, whole and at every line',
    async (_, text) => {
      const cuts = [0];
      for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1))
        cuts.push(i, i + 1);
      cuts.push(text.length);
      const failures: number[] = [];
      for (const k of cuts)
        for (const streaming of [false, true]) {
          const prefix = text.slice(0, k);
          const want = JSON.stringify(fromMermaid(prefix, { streaming }));
          const got = JSON.stringify(await loadMermaid(prefix, { streaming }));
          if (got !== want) failures.push(k);
        }
      expect(failures.slice(0, 5)).toEqual([]);
    }
  );

  it('reads the stress flowcharts as fromMermaid does', async () => {
    for (const [, text] of stressFiles())
      expect(JSON.stringify(await loadMermaid(text))).toBe(
        JSON.stringify(fromMermaid(text))
      );
  });

  it.each([
    ['no text', ''],
    ['prose', 'Here is what I would do.\n'],
    ['a type not read', 'pie\n  "a" : 1\n'],
    ['text that is not a string', 42 as unknown as string],
  ])('needs no reader for %s', async (_, text) => {
    expect(await loadMermaid(text)).toEqual(fromMermaid(text));
  });

  it('ends in a plain failure when a reader cannot be loaded, and tries again', async () => {
    vi.resetModules();
    vi.doMock('./read/flowchart', () => {
      throw new Error('offline');
    });
    const { loadMermaid: load } = await import('./load');
    const failed = await load('flowchart LR\n  a --> b\n');
    expect(failed.status).toBe('empty');
    expect(failed.warnings.map(w => w.code)).toEqual(['reader-not-loaded']);
    expect(failed.warnings[0]?.message).toMatch(
      /^The reader for flowchart diagrams could not be loaded: /
    );
    // Other types are not held back by it.
    expect((await load('sequenceDiagram\n  a ->> b: hi\n')).status).toBe('ok');

    vi.doUnmock('./read/flowchart');
    const again = await load('flowchart LR\n  a --> b\n');
    expect(again).toEqual(fromMermaid('flowchart LR\n  a --> b\n'));
  });
});
