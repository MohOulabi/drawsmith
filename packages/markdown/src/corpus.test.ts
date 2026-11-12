import { renderDiagram } from '@drawsmith/core/render';
import rehypeStringify from 'rehype-stringify';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import { describe, expect, it } from 'vitest';
import type { DiagramEvent } from './draw';
import { remarkDrawsmith } from './remark';
import { CORPUS, listFiles, readText } from './test-node';

/** A fence long enough to hold any run of backticks in the text. */
function fenced(text: string): string {
  const longest = Math.max(
    2,
    ...[...text.matchAll(/`+/g)].map(m => m[0].length)
  );
  const ticks = '`'.repeat(longest + 1);
  return `${ticks}mermaid\n${text}\n${ticks}\n`;
}

describe('the corpus through remarkDrawsmith', () => {
  // Lays out the whole corpus.
  it('draws every supported Mermaid file and never throws', {
    timeout: 120_000,
  }, async () => {
    const files = listFiles(`${CORPUS}mermaid`, '.mmd');
    expect(files.length).toBeGreaterThan(40);
    for (const path of files) {
      const text = readText(path);
      const events: DiagramEvent[] = [];
      const html = String(
        await unified()
          .use(remarkParse)
          .use(remarkDrawsmith, { onDiagram: e => events.push(e) })
          .use(remarkRehype)
          .use(rehypeStringify)
          .process(fenced(text))
      );
      expect(events, path).toHaveLength(1);
      const direct = await renderDiagram(text, { format: 'mermaid' });
      if (direct.status === 'ok') {
        expect(events[0]?.status, path).toBe('ok');
        expect(html, path).toMatch(/^<figure class="drawsmith"><svg /);
      } else {
        expect(events[0]?.status, path).toBe(direct.status);
        expect(html, path).toContain('<pre><code class="language-mermaid">');
      }
    }
  });
});
