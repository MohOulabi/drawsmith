import { renderDiagram } from '@drawsmith/core/render';
import type { Element, Root, RootContent } from 'hast';
import { fromHtml } from 'hast-util-from-html';
import { describe, expect, it } from 'vitest';
import { svgToHast } from './svg-to-hast';
import { CORPUS, listFiles, readText } from './test-node';

function withoutPositions<T extends Root | RootContent>(node: T): T {
  const { position: _, ...rest } = node as T & { position?: unknown };
  if ('children' in rest)
    (rest as { children: RootContent[] }).children = (
      rest as { children: RootContent[] }
    ).children.map(withoutPositions);
  return rest as T;
}

function parsed(svg: string): Element {
  const root = fromHtml(svg, { fragment: true });
  expect(root.children).toHaveLength(1);
  return withoutPositions(root.children[0] as Element);
}

describe('svgToHast', () => {
  // Draws the whole corpus three times.
  it('reads every corpus drawing as an HTML parser does, in every colour mode', {
    timeout: 120_000,
  }, async () => {
    let compared = 0;
    for (const file of listFiles(`${CORPUS}mermaid`, '.mmd'))
      for (const colors of ['page', 'system', 'dark'] as const) {
        const result = await renderDiagram(readText(file), { colors });
        if (result.status !== 'ok') continue;
        expect(svgToHast(result.svg), file).toEqual(parsed(result.svg));
        compared++;
      }
    expect(compared).toBeGreaterThan(100);
  });

  it('reads text with every escape the renderer writes', () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><title>a &amp; b &lt;c&gt; &quot;d&quot;</title><path d="M0,0" stroke-width="1"/></svg>';
    expect(svgToHast(svg)).toEqual(parsed(svg));
  });

  it('refuses markup the renderer never writes', () => {
    expect(() => svgToHast('<svg><!-- note --></svg>')).toThrow();
    expect(() => svgToHast("<svg a='b'></svg>")).toThrow();
    expect(() => svgToHast('<svg><g></svg>')).toThrow();
    expect(() => svgToHast('<svg>&nbsp;</svg>')).toThrow();
    expect(() => svgToHast('<svg></svg><svg></svg>')).toThrow();
  });
});
