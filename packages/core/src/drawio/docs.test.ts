import { describe, expect, it } from 'vitest';
import type { DiagramFile } from '../file/types';
import type { DiagramDoc } from '../model/types';
import { here, readText } from '../schema/test-files';
import { DRAWIO_WARNING_CODES, fromDrawio, fromDrawioFile } from '.';
import {
  headsTable,
  jumpsTable,
  routingsTable,
  shapesTable,
} from './docs-tables';
import { fixture } from './test-helpers';

/** The docs site's reference page site/content/docs/reference/format-drawio-read.mdx. */
const PAGE = readText(
  here('../../../../site/content/docs/reference/format-drawio-read.mdx')
);

/** The lines of this file between `// docs:<name>` and `// docs:end`,
 *  their common indent taken off, as the page quotes them. */
function quoted(name: string): string {
  const source = readText(here('../drawio/docs.test.ts'));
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

describe('the page on reading draw.io files', () => {
  it('reads a file from code as the page shows', async () => {
    const text = fixture('pages-layers.drawio');
    const said: string[] = [];
    const saved: DiagramDoc[] = [];
    const console = {
      warn: (...words: string[]) => said.push(words.join(' ')),
    };
    const save = (doc: DiagramDoc) => saved.push(doc);
    // docs:from-code
    const result = await fromDrawio(text, { page: 'Overview' });
    if (result.status === 'ok') {
      for (const w of result.warnings) console.warn(w.code, w.message);
      save(result.doc);
    }
    // docs:end
    expect(saved[0]?.nodes.map(n => n.id)).toEqual([
      'web',
      'api',
      'hint',
      'draft',
    ]);
    expect(said[0]).toMatch(/^other-pages The file has 3 pages/);
    expect(PAGE).toContain(quoted('from-code'));
  });

  it('reads every page of a file as the page shows', async () => {
    const text = fixture('page-links.drawio');
    const said: string[] = [];
    const saved: DiagramFile[] = [];
    const console = {
      warn: (...words: (string | undefined)[]) => said.push(words.join(' ')),
    };
    const save = (file: DiagramFile) => saved.push(file);
    // docs:file
    const result = await fromDrawioFile(text);
    if (result.status === 'ok') {
      for (const w of result.warnings) console.warn(w.pageId, w.message);
      save(result.file);
    }
    // docs:end
    expect(saved[0]?.pages.map(p => p.id)).toEqual(['intro', 'flow', 'done']);
    expect(saved[0]?.pages[0]?.doc.nodes[0]?.link).toBe('#page=flow');
    expect(said[0]).toMatch(/^done "Finished" .* page the file does not have/);
    expect(PAGE).toContain(quoted('file'));
  });

  it('has the shape, arrowhead and routing tables the module has', () => {
    expect(PAGE).toContain(shapesTable());
    expect(PAGE).toContain(headsTable());
    expect(PAGE).toContain(routingsTable());
    expect(PAGE).toContain(jumpsTable());
  });

  it('lists every warning code, and no other', () => {
    const listed = [
      ...PAGE.matchAll(/^\| `([a-z-]+)` \| (warning|info|either) \|/gm),
    ].map(m => m[1]);
    expect(listed).toEqual([...DRAWIO_WARNING_CODES]);
  });
});
