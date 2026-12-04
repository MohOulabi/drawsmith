import { describe, expect, it } from 'vitest';
import * as edit from '../edit';
import { fromMermaid } from '../mermaid/from-mermaid';
import { here, readText } from '../schema/test-files';
import { createTheme } from '../theme/theme';

/* What the mind maps guide says, read from the page and its example and
   run, so the page says only what works. */

const PAGE = readText(
  here('../../../../site/content/docs/guides/mind-maps.mdx')
);
const EXAMPLE = readText(
  here('../../../../site/examples/type-mind-map/app/page.tsx')
);

/** The Mermaid the example draws: its template string. */
function exampleText(): string {
  const found = /`(mindmap\n[\s\S]*?)`/.exec(EXAMPLE);
  if (!found) throw new Error('the example holds no mind map');
  return found[1] as string;
}

describe('the mind maps guide', () => {
  it('reads its example as a mind map, bare text naming no shape', () => {
    const read = fromMermaid(exampleText());
    if (read.status !== 'ok') throw new Error(read.status);
    expect(read.warnings).toEqual([]);
    expect(read.doc.kind).toBe('mindmap');
    const shapes = new Map(read.doc.nodes.map(n => [n.label, n.shape]));
    expect(shapes.get('Launch')).toBe('circle');
    expect(shapes.get('Product')).toBeUndefined();
    expect(shapes.get('Status page')).toBe('rect');
  });

  it('turns the look off from the theme as it says', () => {
    const call = /`createTheme\((\{ mindmap: \{[^`]*\} \})\)`/.exec(PAGE);
    if (!call) throw new Error('the page names no createTheme call');
    const options = new Function(`return ${call[1]};`)();
    expect(createTheme(options).mindmap).toMatchObject({
      taper: false,
      underline: false,
      pills: false,
    });
  });

  it('names only commands the edit entry has', () => {
    const line = PAGE.split('\n').find(l => l.includes('`addSibling`'));
    if (!line) throw new Error('the page names no commands');
    const names = [...line.matchAll(/`([a-zA-Z]+)`/g)].map(m => m[1] as string);
    expect(names.length).toBeGreaterThan(4);
    for (const name of names)
      expect(typeof (edit as Record<string, unknown>)[name]).toBe('function');
  });
});
