import { describe, expect, it } from 'vitest';
import type { DiagramFile } from '../../file/types';
import type { DiagramDoc } from '../../model/types';
import { here, readText } from '../../schema/test-files';
import { DRAWIO_WRITE_WARNING_CODES, toDrawio } from '.';
import {
  writtenHeadsTable,
  writtenJumpsTable,
  writtenShapesTable,
} from './docs-tables';

/** The docs site's reference page site/content/docs/reference/format-drawio-write.mdx. */
const PAGE = readText(
  here('../../../../site/content/docs/reference/format-drawio-write.mdx')
);

/** The lines of this file between `// docs:<name>` and `// docs:end`,
 *  their common indent taken off, as the page quotes them. */
function quoted(name: string): string {
  const source = readText(here('../drawio/write/docs.test.ts'));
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

describe('the page on writing draw.io files', () => {
  it('writes a file from code as the page shows', async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'cart', label: 'Cart' },
        { id: 'pay', label: 'Paid?', shape: 'diamond' },
      ],
      edges: [{ id: 'go', from: 'cart', to: 'pay' }],
    };
    const said: string[] = [];
    const saved: string[] = [];
    const console = {
      warn: (...words: string[]) => said.push(words.join(' ')),
    };
    const save = (name: string, text: string) => saved.push(name, text);
    // docs:from-code
    const result = await toDrawio(doc);
    for (const w of result.warnings) console.warn(w.code, w.message);
    save('diagram.drawio', result.text);
    // docs:end
    expect(saved[1]).toMatch(/^<mxfile /);
    expect(said).toEqual([]);
    expect(PAGE).toContain(quoted('from-code'));
  });

  it('writes a file of pages as the page shows', async () => {
    const file: DiagramFile = {
      version: 1,
      pages: [
        {
          id: 'start',
          name: 'Start',
          doc: {
            version: 1,
            nodes: [{ id: 'go', label: 'Go', link: '#page=next' }],
            edges: [],
          },
        },
        {
          id: 'next',
          doc: {
            version: 1,
            nodes: [{ id: 'n', label: 'Next', meta: { mine: 1 } }],
            edges: [],
          },
        },
      ],
    };
    const said: string[] = [];
    const saved: string[] = [];
    const console = {
      warn: (...words: (string | undefined)[]) => said.push(words.join(' ')),
    };
    const save = (name: string, text: string) => saved.push(name, text);
    // docs:file
    const result = await toDrawio(file);
    for (const w of result.warnings) console.warn(w.page, w.code, w.message);
    save('diagram.drawio', result.text);
    // docs:end
    expect(saved[1]).toContain('<diagram id="next" name="Page-2">');
    expect(saved[1]).toContain('link="data:page/id,next"');
    expect(said).toEqual([expect.stringMatching(/^next dropped /)]);
    expect(PAGE).toContain(quoted('file'));
  });

  it('has the shape and arrowhead tables the writer has', () => {
    expect(PAGE).toContain(writtenShapesTable());
    expect(PAGE).toContain(writtenHeadsTable());
    expect(PAGE).toContain(writtenJumpsTable());
  });

  it('lists every warning code, and no other', () => {
    const listed = [...PAGE.matchAll(/^\| `([a-z-]+)` \| [A-Z]/gm)].map(
      m => m[1]
    );
    expect(listed).toEqual([...DRAWIO_WRITE_WARNING_CODES]);
  });
});
