import { describe, expect, it } from 'vitest';
import { coerceDoc } from '../coerce';
import { fromMermaid } from '../mermaid/from-mermaid';
import type { DiagramDoc } from '../model/types';
import { here, readText } from '../schema/test-files';
import { validateDoc } from '../schema/validate';
import { createDiagramStore } from '../store/store';
import { createTheme } from '../theme/theme';
import { addChild, moveUnder } from './tree';

/* The code on the mind maps guide, read from the page and run, so the
   page says only what works. */

const PAGE = readText(
  here('../../../../site/content/docs/packages/core/mind-maps.mdx')
);

/** The fenced blocks of the page in `language`, in order. */
function blocks(language: string): string[] {
  const out: string[] = [];
  const fence = new RegExp(`\`\`\`${language}\\n([\\s\\S]*?)\`\`\``, 'g');
  for (const m of PAGE.matchAll(fence)) out.push(m[1] as string);
  return out;
}

/** A TypeScript block with its import lines taken off, as a function of
 *  the names it imports and `given`, returning `result`. */
function run(code: string, names: Record<string, unknown>, result: string) {
  const body = code
    .split('\n')
    .filter(line => !line.startsWith('import'))
    .join('\n');
  const fn = new Function(...Object.keys(names), `${body}\nreturn ${result};`);
  return fn(...Object.values(names));
}

describe('the mind maps guide', () => {
  it('reads its Mermaid as a mind map, bare text naming no shape', () => {
    const [text] = blocks('mermaid');
    const read = fromMermaid(text as string);
    if (read.status !== 'ok') throw new Error(read.status);
    expect(read.doc.kind).toBe('mindmap');
    expect(read.doc.nodes.map(n => [n.label, n.shape])).toEqual([
      ['Launch', 'circle'],
      ['Product', undefined],
      ['Docs', undefined],
      ['Playground', undefined],
      ['Marketing', undefined],
      ['Launch post', undefined],
    ]);
  });

  it('gives documents that are valid as written', () => {
    for (const json of blocks('json')) {
      const doc = JSON.parse(json) as DiagramDoc;
      expect(validateDoc(doc).ok).toBe(true);
      expect(coerceDoc(doc).doc).toEqual(doc);
    }
  });

  it('turns the look off from the theme', () => {
    const [theme] = blocks('ts');
    const plain = run(theme as string, { createTheme }, 'plain');
    expect(plain.mindmap).toMatchObject({
      taper: false,
      underline: false,
      pills: false,
    });
  });

  it('edits the map with the commands as it says', () => {
    const map = JSON.parse(blocks('json')[0] as string) as DiagramDoc;
    const code = blocks('ts')[1] as string;
    const store = run(
      code,
      { addChild, createDiagramStore, moveUnder, map },
      'store'
    ) as ReturnType<typeof createDiagramStore>;
    const doc = store.getState().doc;
    const kids = (id: string) =>
      doc.edges
        .filter(e => e.from === id)
        .map(e => doc.nodes.find(n => n.id === e.to)?.label);
    expect(kids('product')).toEqual(['Marketing', 'Docs', 'Pricing']);
    expect(kids('root')).toEqual(['Product']);
    expect(store.getState().history.undo).toHaveLength(2);
  });
});
