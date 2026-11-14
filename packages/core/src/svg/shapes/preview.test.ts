import { describe, expect, it } from 'vitest';
import { BUILTIN_SHAPES } from '../../model/constants';
import type { DiagramDoc } from '../../model/types';
import { shapeRegistry } from '../../shapes/registry';
import { withCorners } from '../../shapes/with-corners';
import { createTheme, DEFAULT_THEME, type Theme } from '../../theme/theme';
import type { SceneElement } from '../scene/types';
import { drawDoc } from '../test-setup';
import { shapePreview } from './elements';

/* A preview is the node it adds: for every built-in shape, the scene's
   drawing of a node of that shape at its default size and the preview hold
   the same paths, under the default theme and under one with another
   corner scale. */

const STYLE = { fill: 'white', stroke: 'black' };

/** The shapes the scene draws by its own code, not from the definition
 *  alone: a fragment draws its tab and guard, an icon is its glyph, a
 *  text element is only its words. */
const DRAWN_APART: readonly string[] = ['fragment', 'icon', 'text'];

function shapeGroup(els: readonly SceneElement[]): SceneElement[] {
  for (const el of els)
    if (el.type === 'g') {
      if ('data-drawsmith-shape' in el) return el.children as SceneElement[];
      const inner = shapeGroup(el.children as SceneElement[]);
      if (inner.length) return inner;
    }
  return [];
}

function geometryOf(els: readonly SceneElement[]): string[] {
  return els.map(el =>
    el.type === 'path'
      ? `path ${el.d}`
      : el.type === 'line'
        ? `line ${el.x1},${el.y1} ${el.x2},${el.y2}`
        : el.type
  );
}

describe.each([
  ['the default theme', DEFAULT_THEME],
  [
    'another corner scale',
    createTheme({ node: { radii: { rect: 2, round: 10, lifeline: 2 } } }),
  ],
] as [string, Theme][])('a preview under %s', (_what, theme) => {
  const shapes = withCorners(shapeRegistry(), theme.node.radii);
  const names = BUILTIN_SHAPES.filter(n => !DRAWN_APART.includes(n));
  const doc: DiagramDoc = {
    version: 1,
    nodes: names.map((shape, i) => {
      const { w, h } = shapes.get(shape).size;
      return { id: `n${i}`, shape, x: (i % 8) * 200, y: (i >> 3) * 200, w, h };
    }),
    edges: [],
  };
  const { scene } = drawDoc(doc, { theme });

  it.each(names.map((n, i) => [n, i] as const))('%s', (name, i) => {
    const item = scene.items.find(
      it => it.kind === 'node' && it.id === `n${i}` && it.part === 'node'
    );
    const drawn = shapeGroup(item?.elements ?? []);
    const preview = shapePreview(shapes.get(name), STYLE);
    expect(drawn.length).toBeGreaterThan(0);
    expect(geometryOf(preview.elements)).toEqual(geometryOf(drawn));
    const { w, h } = shapes.get(name).size;
    expect(preview.viewBox).toBe(`0 0 ${w} ${h}`);
    const outline = shapes.get(name).outline(w, h, { id: 'p', shape: name });
    expect(preview.outline).toBe(outline);
    if ((shapes.get(name).outlinePaint ?? 'body') !== 'none')
      expect(geometryOf(drawn)[0]).toBe(`path ${outline}`);
  });
});
