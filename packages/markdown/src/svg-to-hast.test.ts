import { renderDiagram } from '@drawsmith/core/render';
import type { Element, Root, RootContent } from 'hast';
import { fromHtml } from 'hast-util-from-html';
import { describe, expect, it } from 'vitest';
import {
  HOST_SHAPE_WORDS,
  RICH_TEXT_LOSSES,
  RICH_TEXT_WORDS,
  ROTATED_WORDS,
  SCENE_WORD_LOSSES,
} from '../../core/src/svg/scene-words.losses';
import {
  hostShapes,
  richText,
  rotated,
  sceneWords,
} from '../../core/src/svg/test-docs';
import { TEST_SHAPE_SETS } from '../../core/src/svg/test-shapes';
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

  it('reads labels in several looks as an HTML parser does', async () => {
    expect(RICH_TEXT_LOSSES.markdown.loses).toEqual([]);
    const source = JSON.stringify(richText().doc);
    for (const colors of ['page', 'dark'] as const) {
      const result = await renderDiagram(source, { colors });
      if (result.status !== 'ok') throw new Error(result.status);
      const tree = svgToHast(result.svg);
      expect(tree).toEqual(parsed(result.svg));
      let runs = 0;
      const visit = (el: Element): void => {
        if (el.tagName === 'tspan') runs++;
        for (const c of el.children) if (c.type === 'element') visit(c);
      };
      visit(tree);
      expect(runs).toBe(RICH_TEXT_WORDS.runs);
    }
  });

  it('reads a link, an opacity and a shadow as an HTML parser does', async () => {
    expect(SCENE_WORD_LOSSES.markdown.loses).toEqual([]);
    const source = JSON.stringify(sceneWords().doc);
    for (const colors of ['page', 'system', 'dark'] as const) {
      const result = await renderDiagram(source, { colors });
      if (result.status !== 'ok') throw new Error(result.status);
      const tree = svgToHast(result.svg);
      expect(tree).toEqual(parsed(result.svg));
      const found: Element[] = [];
      const visit = (el: Element): void => {
        if (el.tagName === 'a' || el.properties.opacity !== undefined)
          found.push(el);
        for (const c of el.children) if (c.type === 'element') visit(c);
      };
      visit(tree);
      expect(
        found.map(el => [
          el.tagName,
          el.properties.href ?? el.properties.opacity,
        ])
      ).toEqual([
        ['g', '0.5'],
        ['g', '0.5'],
        ['text', '0.5'],
        ['text', '0.5'],
        ['a', 'https://example.com/docs?page=1&tab=2'],
        ['g', '0.4'],
        ['g', '0.5'],
      ]);
      // The shadows: each a group of copies first in its item, which a
      // pointer passes through, faded by their paint and named as SVG
      // names it.
      const copies: Element[] = [];
      const shadows = (el: Element): void => {
        if (el.properties.dataDrawsmithShadowCopies !== undefined)
          copies.push(el);
        for (const c of el.children) if (c.type === 'element') shadows(c);
      };
      shadows(tree);
      expect(copies).toHaveLength(3);
      for (const g of copies) {
        expect(g.properties.pointerEvents).toBe('none');
        const paths: Element[] = [];
        const walk = (el: Element): void => {
          if (el.tagName === 'path') paths.push(el);
          for (const c of el.children) if (c.type === 'element') walk(c);
        };
        walk(g);
        expect(paths.length).toBeGreaterThan(2);
        for (const p of paths)
          expect(
            p.properties.fillOpacity ?? p.properties.strokeOpacity
          ).toBeDefined();
      }
      expect(JSON.stringify(tree)).not.toContain('filter');
    }
  });

  it("reads a host's shape and its parts' opacity as an HTML parser does", async () => {
    const source = JSON.stringify(hostShapes().doc);
    const result = await renderDiagram(source, {
      colors: 'page',
      shapes: TEST_SHAPE_SETS.card,
    });
    if (result.status !== 'ok') throw new Error(result.status);
    const tree = svgToHast(result.svg);
    expect(tree).toEqual(parsed(result.svg));
    const found: string[] = [];
    const shapes: string[] = [];
    const visit = (el: Element): void => {
      if (el.properties.opacity !== undefined)
        found.push(String(el.properties.opacity));
      if (el.properties.dataDrawsmithShape !== undefined)
        shapes.push(String(el.properties.dataDrawsmithShape));
      for (const c of el.children) if (c.type === 'element') visit(c);
    };
    visit(tree);
    expect(found).toEqual(HOST_SHAPE_WORDS.opacities);
    expect(shapes).toEqual([
      'custom:fixture-card',
      'custom:fixture-card',
      'rect',
    ]);
  });

  it('reads turned nodes and their shadows as an HTML parser does', async () => {
    const sample = rotated();
    for (const colors of ['page', 'dark'] as const) {
      const result = await renderDiagram(JSON.stringify(sample.doc), {
        colors,
        shapes: TEST_SHAPE_SETS[sample.shapes as string],
      });
      if (result.status !== 'ok') throw new Error(result.status);
      const tree = svgToHast(result.svg);
      expect(tree).toEqual(parsed(result.svg));
      const turns: string[] = [];
      const offsets: string[] = [];
      const visit = (el: Element): void => {
        const t = String(el.properties.transform ?? '');
        if (t.startsWith('rotate(')) turns.push(t.slice(7).split(' ')[0] ?? '');
        if (el.properties.dataDrawsmithShadowCopies !== undefined)
          offsets.push(t.replace(/^translate\((.*)\)$/, '$1'));
        for (const c of el.children) if (c.type === 'element') visit(c);
      };
      visit(tree);
      expect(turns).toEqual(ROTATED_WORDS.turns);
      expect(offsets).toEqual(ROTATED_WORDS.offsets);
    }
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
