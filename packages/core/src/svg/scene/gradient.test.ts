import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../../model/types';
import { DEFAULT_THEME } from '../../theme/theme';
import { GRADIENT_LOSSES } from '../scene-words.losses';
import { gradients } from '../test-docs';
import { drawDoc } from '../test-setup';
import type {
  Scene,
  SceneElement,
  SceneGradient,
  SceneItem,
  ScenePath,
} from './types';

function itemOf(scene: Scene, id: string, part = 'node'): SceneItem {
  const item = scene.items.find(i => i.id === id && i.part === part);
  if (!item) throw new Error(`no ${part} item ${id}`);
  return item;
}

function walk(els: readonly SceneElement[], out: SceneElement[] = []) {
  for (const el of els) {
    out.push(el);
    if (el.type === 'g') walk(el.children, out);
  }
  return out;
}

/** The gradient an item holds, and the paths that paint with it. */
function blendOf(item: SceneItem): {
  gradient: SceneGradient | undefined;
  painted: ScenePath[];
  inks: string[];
} {
  const all = walk(item.elements);
  const gradient = all.find(
    (e): e is SceneGradient => e.type === 'linearGradient'
  );
  return {
    gradient,
    painted: all.filter(
      (e): e is ScenePath =>
        e.type === 'path' &&
        gradient !== undefined &&
        e.fill.includes(gradient.id)
    ),
    inks: [...new Set(all.flatMap(e => (e.type === 'text' ? [e.fill] : [])))],
  };
}

describe('a fill that fades into a second colour', () => {
  const { scene, svg } = drawDoc(gradients().doc);

  it('holds every stop the list of losses gives', () => {
    for (const [id, stops] of Object.entries(GRADIENT_LOSSES.stops)) {
      const item = scene.items.find(
        i => i.id === id && (i.part === 'node' || i.part === 'frame')
      );
      expect(
        item && blendOf(item).gradient?.children.map(c => c.stopColor)
      ).toEqual(stops);
    }
  });

  it('is a gradient record first in the item, which the outline paints with', () => {
    const { gradient, painted, inks } = blendOf(itemOf(scene, 'sky'));
    expect(gradient).toMatchObject({
      gradientUnits: 'userSpaceOnUse',
      children: [
        { type: 'stop', offset: 0, stopColor: 'var(--drawsmith-sky)' },
        { type: 'stop', offset: 1, stopColor: 'var(--drawsmith-violet)' },
      ],
    });
    expect(itemOf(scene, 'sky').elements[0]).toBe(gradient);
    expect(painted).toHaveLength(1);
    expect(painted[0]?.fill).toBe(`url(#${gradient?.id}) var(--drawsmith-sky)`);
    // Two palette colours whose inks agree: the ink follows the theme.
    expect(inks).toEqual(['var(--drawsmith-sky-on)']);
  });

  it("runs down the box by default, in the coordinates of the shape's group", () => {
    const { gradient } = blendOf(itemOf(scene, 'sky'));
    expect(gradient).toBeDefined();
    expect(gradient?.x1).toBe(gradient?.x2);
    expect(gradient?.y1).toBe(0);
    expect(gradient?.y2).toBeGreaterThan(0);
  });

  it("starts from a node's soft tint when it has no fill of its own", () => {
    const { gradient, inks } = blendOf(itemOf(scene, 'tint'));
    expect(gradient?.children.map(s => s.stopColor)).toEqual([
      'var(--drawsmith-emerald-soft)',
      'var(--drawsmith-teal)',
    ]);
    // To the top: the first stop at the bottom.
    expect(gradient?.y1).toBeGreaterThan(gradient?.y2 ?? 0);
    expect(inks).toEqual(['var(--drawsmith-ink)']);
  });

  it('gives words on hex colours the fixed ink that reads on both', () => {
    expect(blendOf(itemOf(scene, 'night')).inks).toEqual([
      DEFAULT_THEME.dark.ink,
    ]);
    expect(blendOf(itemOf(scene, 'dusk')).inks).toHaveLength(1);
  });

  it("keeps a node's own text colour", () => {
    expect(blendOf(itemOf(scene, 'own')).inks).toEqual(['#ffffff']);
  });

  it('mirrors with a mirrored node, and turns with a turned one', () => {
    const mirrored = blendOf(itemOf(scene, 'mirror')).gradient;
    // To the right, mirrored across: the second colour on the left.
    expect(mirrored?.x1).toBeGreaterThan(mirrored?.x2 ?? 0);
    const turned = itemOf(scene, 'turned');
    expect(turned.rotation?.angle).toBe(30);
    expect(blendOf(turned).gradient).toBeDefined();
  });

  it("fades a frame across, its title and a line's label over it taking the colour beneath them", () => {
    const frame = blendOf(itemOf(scene, 'zone', 'frame'));
    expect(frame.gradient?.children.map(s => s.stopColor)).toEqual([
      'var(--drawsmith-amber)',
      'var(--drawsmith-rose)',
    ]);
    const title = itemOf(scene, 'zone', 'frame-title').elements;
    const backing = title[0] as ScenePath;
    expect(backing.fill).toMatch(
      /^color-mix\(in srgb, var\(--drawsmith-rose\) [\d.]+%, var\(--drawsmith-amber\)\)$/
    );
    const label = itemOf(scene, 'e6', 'edge-label');
    const ground = (label?.elements[0] as ScenePath | undefined)?.fill;
    expect(ground).toMatch(/^color-mix\(in srgb, var\(--drawsmith-rose\)/);
    // The words on both take the gradient's ink.
    const ink = (title[1] as { fill: string }).fill;
    expect(label?.elements.find(e => e.type === 'text')).toMatchObject({
      fill: ink,
    });
  });

  it('is written with ids scoped to its drawing, and none without one', () => {
    const id = /<svg[^>]* id="([^"]+)"/.exec(svg)?.[1];
    expect(svg).toContain(`<linearGradient id="${id}-gradient-`);
    expect(svg).toContain(`fill="url(#${id}-gradient-`);
    expect(svg).not.toMatch(/url\(#gradient-/);
    const named = drawDoc(gradients().doc, { render: { idPrefix: 'mine' } });
    expect(named.svg).toContain('<linearGradient id="mine-gradient-');
    const dark = drawDoc(gradients().doc, { render: { colors: 'dark' } });
    const darkId = /<svg[^>]* id="([^"]+)"/.exec(dark.svg)?.[1];
    expect(darkId).not.toBe(id);
    expect(dark.svg).toContain(`url(#${darkId}-gradient-`);
    const plain: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'a', style: { fill: 'sky' } }],
      edges: [],
    };
    expect(drawDoc(plain).svg).not.toContain('linearGradient');
  });

  it('gives the same blend the same id, and another blend another', () => {
    const ids = scene.items.flatMap(i => {
      const g = blendOf(i).gradient;
      return g ? [g.id] : [];
    });
    expect(new Set(ids).size).toBe(ids.length);
    expect(drawDoc(gradients().doc).scene).toEqual(scene);
  });

  it('draws none where nothing is filled, and over a backdrop is read as the colour there', () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        {
          id: 'back',
          backdrop: true,
          x: 0,
          y: 0,
          w: 400,
          h: 200,
          style: {
            fill: 'indigo',
            gradient: 'sky',
            gradientDirection: 'right',
          },
        },
        { id: 'a', x: 20, y: 80, w: 80, h: 40 },
        { id: 'b', x: 300, y: 80, w: 80, h: 40 },
        {
          id: 'leaf',
          x: 0,
          y: 300,
          w: 80,
          h: 40,
          shape: 'text',
          style: { gradient: 'sky' },
        },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b', label: 'over' }],
    };
    const drawn = drawDoc(doc).scene;
    const label = drawn.items.find(
      i => i.id === 'ab' && i.part === 'edge-label'
    );
    expect((label?.elements[0] as ScenePath | undefined)?.fill).toMatch(
      /^color-mix\(in srgb, var\(--drawsmith-sky\) [\d.]+%, var\(--drawsmith-indigo\)\)$/
    );
    expect(blendOf(itemOf(drawn, 'leaf')).gradient).toBeUndefined();
  });
});
