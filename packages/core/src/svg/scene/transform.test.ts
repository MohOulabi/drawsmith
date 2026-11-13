import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DiagramDoc } from '../../model/types';
import { renderDiagram } from '../../render';
import { measure } from '../measure/measure';
import { renderSvg } from '../render/render-svg';
import { gridLayout } from '../test-grid';
import { MEASURER, SHAPES } from '../test-setup';
import { buildScene, buildSceneItems } from './build';
import type { SceneTransform } from './transform';
import type { SceneElement, SceneItem } from './types';

/* A transform that draws every teal node with a second outline and
   underlines every frame title: marks added inside the items they belong
   to, decided from each item alone. */
const OUTLINED: SceneTransform = (scene, { doc }) => {
  const teal = new Set(
    doc.nodes.filter(n => n.style?.color === 'teal').map(n => n.id)
  );
  return {
    ...scene,
    items: scene.items.map((item): SceneItem => {
      if (item.part === 'node' && item.id && teal.has(item.id)) {
        const shape = item.elements[0];
        if (shape?.type !== 'g') return item;
        return {
          ...item,
          elements: [
            {
              ...shape,
              children: [
                ...shape.children,
                ...shape.children
                  .filter(
                    (c): c is SceneElement & { type: 'path' } =>
                      c.type === 'path'
                  )
                  .slice(0, 1)
                  .map(c => ({
                    ...c,
                    fill: 'none',
                    strokeWidth: 0.8,
                  })),
              ],
            },
            ...item.elements.slice(1),
          ],
        };
      }
      if (item.part === 'frame-title') {
        const text = item.elements.find(e => e.type === 'text');
        if (text?.type !== 'text') return item;
        return {
          ...item,
          elements: [
            ...item.elements,
            {
              type: 'line',
              x1: text.x,
              y1: text.y + 3,
              x2: text.x + 40,
              y2: text.y + 3,
              stroke: text.fill,
              strokeWidth: 1,
            },
          ],
        };
      }
      return item;
    }),
  };
};

const DOC: DiagramDoc = {
  version: 1,
  groups: [{ id: 'g', label: 'Team' }],
  nodes: [
    { id: 'a', label: 'Teal', group: 'g', style: { color: 'teal' } },
    { id: 'b', label: 'Rose', style: { color: 'rose' } },
  ],
  edges: [{ id: 'e', from: 'a', to: 'b', label: 'go' }],
};

function built(transformScene?: SceneTransform) {
  const measured = measure(DOC, { shapes: SHAPES, measurer: MEASURER });
  const geometry = gridLayout(DOC, measured.sizes, {});
  const options = { shapes: SHAPES, ...(transformScene && { transformScene }) };
  return {
    measured,
    geometry,
    options,
    scene: buildScene(DOC, measured, geometry, options),
  };
}

afterEach(() => vi.restoreAllMocks());

describe('a scene transform', () => {
  it('draws what it adds, in the items it was added to', () => {
    const plain = built().scene;
    const { scene } = built(OUTLINED);
    expect(scene.items.map(i => `${i.part}:${i.id}`)).toEqual(
      plain.items.map(i => `${i.part}:${i.id}`)
    );
    const svg = renderSvg(scene);
    expect(svg).not.toBe(renderSvg(plain));
    expect(svg).toContain('stroke-width="0.8"');
    expect(svg.match(/<line /g)?.length).toBe(
      (renderSvg(plain).match(/<line /g)?.length ?? 0) + 1
    );
  });

  it('gives the items built again the same records as the whole scene', () => {
    const { measured, geometry, options, scene } = built(OUTLINED);
    const ids = new Set(['a', 'g']);
    const items = buildSceneItems(DOC, measured, geometry, ids, options);
    expect(items).toEqual(
      scene.items.filter(i => i.id !== undefined && ids.has(i.id))
    );
  });

  it('is told whether the scene is partial', () => {
    const seen: boolean[] = [];
    const spy: SceneTransform = (scene, context) => {
      seen.push(context.partial);
      return scene;
    };
    const { measured, geometry, options } = built(spy);
    buildSceneItems(DOC, measured, geometry, new Set(['a']), options);
    expect(seen).toEqual([false, true]);
  });

  it('that throws leaves the scene as built and says so once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const broken: SceneTransform = () => {
      throw new Error('no');
    };
    expect(built(broken).scene).toEqual(built().scene);
    built(broken);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('threw');
  });

  it('whose tags are not truthful is drawn as given, and says so', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const wrong: SceneTransform = scene => ({
      ...scene,
      items: [
        ...scene.items,
        { kind: 'node', id: 'nobody', part: 'node', elements: [] },
      ],
    });
    expect(built(wrong).scene.items.at(-1)?.id).toBe('nobody');
    expect(String(warn.mock.calls[0]?.[0])).toContain('names no such element');
  });

  it('reaches renderDiagram, and the same function gives the same bytes', async () => {
    const a = await renderDiagram(DOC, { transformScene: OUTLINED });
    const b = await renderDiagram(DOC, { transformScene: OUTLINED });
    const plain = await renderDiagram(DOC);
    if (a.status !== 'ok' || b.status !== 'ok' || plain.status !== 'ok')
      throw new Error('not drawn');
    expect(a.svg).toBe(b.svg);
    expect(a.svg).not.toBe(plain.svg);
    expect(a.svg).toContain('stroke-width="0.8"');
  });
});
