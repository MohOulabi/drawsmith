import { describe, expect, it } from 'vitest';
import { createTheme, DEFAULT_THEME, inkOnFill } from '../../theme/theme';
import { LABEL_FILL_GROUNDS } from '../scene-words.losses';
import { labelFills } from '../test-docs';
import { drawDoc } from '../test-setup';
import type { Scene } from './types';

/** The label item of edge `id`: its backings' fills, in order, and the
 *  fill of its words. */
function labelOf(
  scene: Scene,
  id: string
): { backs: string[]; inks: string[]; boxes: string[] } {
  const item = scene.items.find(i => i.id === id && i.part === 'edge-label');
  const els = (item?.elements ?? []) as {
    type: string;
    fill?: string;
    d?: string;
  }[];
  return {
    backs: els.filter(e => e.type === 'path').map(e => e.fill ?? ''),
    inks: [
      ...new Set(els.filter(e => e.type === 'text').map(e => e.fill ?? '')),
    ],
    boxes: els.filter(e => e.type === 'path').map(e => e.d ?? ''),
  };
}

describe("a line's own label fill", () => {
  const { scene, svg } = drawDoc(labelFills().doc);

  it('takes a palette colour as a solid fill, with the words in its ink', () => {
    expect(labelOf(scene, 'own')).toMatchObject({
      backs: ['var(--drawsmith-amber)'],
      inks: ['var(--drawsmith-amber-on)'],
    });
  });

  it('takes a hex colour as given, with the ink that reads on it', () => {
    expect(labelOf(scene, 'dark')).toMatchObject({
      backs: ['#1e293b'],
      inks: [inkOnFill(DEFAULT_THEME, '#1e293b')?.ink],
    });
  });

  it('keeps its backing whole on a faded line while the words fade', () => {
    const item = scene.items.find(
      i => i.id === 'light' && i.part === 'edge-label'
    );
    expect(item?.opacity).toBeUndefined();
    expect(labelOf(scene, 'light').backs).toEqual(['#fde68a']);
    expect(svg).toContain('fill="#fde68a"');
  });

  it('mixes a translucent colour over what is behind the label', () => {
    const { backs, inks } = labelOf(scene, 'through');
    expect(backs).toEqual([
      'color-mix(in srgb, #1e3a8a 80%, var(--drawsmith-sky-faint))',
    ]);
    const ink = inkOnFill(DEFAULT_THEME, '#1e3a8acc')?.ink;
    expect(ink).toBeDefined();
    expect(inks).toEqual([ink]);
  });

  it('backs the labels at both ends as well as the middle one', () => {
    expect(labelOf(scene, 'ends').backs).toEqual([
      'var(--drawsmith-violet)',
      'var(--drawsmith-violet)',
      'var(--drawsmith-violet)',
    ]);
  });

  it("leaves a line without one on the theme's backing, at the same size", () => {
    const bare = structuredClone(labelFills().doc);
    for (const e of bare.edges) delete e.style?.labelFill;
    const before = drawDoc(bare).scene;
    expect(labelOf(scene, 'theme')).toEqual(labelOf(before, 'theme'));
    expect(labelOf(scene, 'theme').backs).toHaveLength(1);
    for (const id of ['own', 'dark', 'ends'])
      expect(labelOf(scene, id).boxes).toEqual(labelOf(before, id).boxes);
  });

  it('is drawn where the theme draws no label backing', () => {
    const theme = createTheme({ edge: { labelBacking: false } });
    const drawn = drawDoc(labelFills().doc, { theme }).scene;
    expect(labelOf(drawn, 'own').backs).toEqual(['var(--drawsmith-amber)']);
    expect(labelOf(drawn, 'theme').backs).toEqual([]);
  });

  it("wins over the theme's own label background", () => {
    const theme = createTheme({ light: { labelBackground: '#ffffff' } });
    const drawn = drawDoc(labelFills().doc, { theme }).scene;
    expect(labelOf(drawn, 'dark').backs).toEqual(['#1e293b']);
    expect(labelOf(drawn, 'theme').backs).toEqual([
      'var(--drawsmith-label-background)',
    ]);
  });

  it('writes each ground in the SVG, as the list of what outputs keep says', () => {
    for (const ground of LABEL_FILL_GROUNDS)
      expect(svg).toContain(
        ground.startsWith('#')
          ? `fill="${ground}"`
          : `fill="var(--drawsmith-${ground})"`
      );
  });
});
