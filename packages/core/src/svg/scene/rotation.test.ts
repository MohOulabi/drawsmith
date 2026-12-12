import { describe, expect, it } from 'vitest';

import { rotatedCorners } from '../../geometry/angle';
import type { DiagramDoc } from '../../model/types';
import { prepareRender, renderDiagram } from '../../render/render';
import { itemRotation } from '../render/item';
import { renderSvg } from '../render/render-svg';
import type { Scene } from './types';

/* A turned node is drawn as it is unturned, inside one group that turns
   it about the centre of its box; nothing else changes. */

const doc = (angle?: number, more: object = {}): DiagramDoc => ({
  version: 1,
  nodes: [
    {
      id: 'a',
      label: 'Turned',
      x: 0,
      y: 0,
      w: 120,
      h: 40,
      ...(angle === undefined ? {} : { angle }),
      ...more,
    },
    { id: 'b', label: 'Plain', x: 300, y: 0, w: 120, h: 40 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
});

async function sceneOf(d: DiagramDoc): Promise<Scene> {
  const out = await prepareRender(d);
  if (out.status !== 'ok') throw new Error(out.status);
  return out.scene;
}

describe('a turned node in the scene', () => {
  it("carries its turn on its own item, about its box's centre", async () => {
    const scene = await sceneOf(doc(30));
    const item = scene.items.find(i => i.id === 'a' && i.part === 'node');
    expect(item?.rotation).toEqual({ angle: 30, x: 60, y: 20 });
    for (const i of scene.items)
      if (i !== item) expect(Object.hasOwn(i, 'rotation')).toBe(false);
  });

  it('draws the same elements as the node unturned', async () => {
    const turned = await sceneOf(doc(30));
    const plain = await sceneOf(doc());
    const elementsOf = (s: Scene) =>
      s.items.find(i => i.id === 'a' && i.part === 'node')?.elements;
    expect(elementsOf(turned)).toEqual(elementsOf(plain));
  });

  it('grows the picture to hold the turned corners', async () => {
    const scene = await sceneOf(doc(90));
    const plain = await sceneOf(doc());
    expect(scene.viewBox.y).toBeLessThan(plain.viewBox.y);
    for (const c of rotatedCorners({ x: 0, y: 0, w: 120, h: 40, angle: 45 })) {
      const s = await sceneOf(doc(45));
      expect(c.x).toBeGreaterThan(s.viewBox.x);
      expect(c.y).toBeGreaterThan(s.viewBox.y);
      expect(c.x).toBeLessThan(s.viewBox.x + s.viewBox.w);
      expect(c.y).toBeLessThan(s.viewBox.y + s.viewBox.h);
    }
  });

  it('is written as one group inside the link, and an unturned node as before', async () => {
    const linked = { link: 'https://example.com/a' };
    const { svg } = (await renderDiagram(doc(30, linked))) as { svg: string };
    expect(svg).toContain(
      'data-drawsmith-id="a"><a href="https://example.com/a"><g transform="rotate(30 60 20)"><g class="drawsmith-shape"'
    );
    expect(svg.match(/transform="rotate\(/g)).toHaveLength(1);
    const zero = (await renderDiagram(doc(0, linked))) as { svg: string };
    const none = (await renderDiagram(doc(undefined, linked))) as {
      svg: string;
    };
    expect(zero.svg).toBe(none.svg);
    expect(none.svg).not.toContain('rotate(');
  });

  it('is written for a scene built by hand only when it is a turn', () => {
    expect(itemRotation({})).toBeUndefined();
    expect(
      itemRotation({ rotation: { angle: 0, x: 1, y: 2 } })
    ).toBeUndefined();
    expect(
      itemRotation({ rotation: { angle: 720, x: 1, y: 2 } })
    ).toBeUndefined();
    expect(
      itemRotation({ rotation: { angle: Number.NaN, x: 1, y: 2 } })
    ).toBeUndefined();
    expect(itemRotation({ rotation: { angle: -90, x: 1.25, y: 2 } })).toBe(
      'rotate(270 1.25 2)'
    );
    const scene: Scene = {
      viewBox: { x: 0, y: 0, w: 10, h: 10 },
      title: 't',
      description: 'd',
      items: [
        {
          kind: 'node',
          id: 'n',
          part: 'node',
          rotation: { angle: 15, x: 5, y: 5 },
          elements: [
            { type: 'path', d: 'M0 0H10', fill: 'none', stroke: 'red' },
          ],
        },
      ],
    };
    expect(renderSvg(scene)).toContain(
      '<g data-drawsmith-part="node" data-drawsmith-kind="node" data-drawsmith-id="n"><g transform="rotate(15 5 5)"><path d="M0 0H10" fill="none" stroke="red"/></g></g>'
    );
  });
});

describe('an angle a node is not drawn turned by', () => {
  const codes = async (d: DiagramDoc) =>
    ((await renderDiagram(d)) as { warnings: { code: string; id?: string }[] })
      .warnings;

  it('is said once for each fork or join bar', async () => {
    const warnings = await codes({
      version: 1,
      nodes: [
        { id: 'f', shape: 'bar', x: 0, y: 0, w: 8, h: 80, angle: 30 },
        { id: 'j', shape: 'bar', x: 100, y: 0, w: 8, h: 80, angle: 40 },
        { id: 'n', label: 'n', x: 200, y: 0, angle: 50 },
      ],
      edges: [],
    });
    expect(warnings.map(w => [w.code, w.id])).toEqual([
      ['angle-not-drawn', 'f'],
      ['angle-not-drawn', 'j'],
    ]);
  });

  it('is said once for a document that places its own nodes', async () => {
    const warnings = await codes({
      version: 1,
      kind: 'mindmap',
      nodes: [
        { id: 'r', label: 'r', angle: 30 },
        { id: 's', label: 's', angle: 30 },
      ],
      edges: [{ id: 'rs', from: 'r', to: 's' }],
    });
    expect(warnings.filter(w => w.code === 'angle-not-drawn')).toEqual([
      expect.objectContaining({ code: 'angle-not-drawn', id: 'r' }),
    ]);
  });

  it('is not said for a member of a stack, whose angle is only kept', async () => {
    const warnings = await codes({
      version: 1,
      groups: [{ id: 'col', layout: { name: 'stack' } }],
      nodes: [{ id: 'c', label: 'c', group: 'col', angle: 30 }],
      edges: [],
    });
    expect(warnings).toEqual([]);
  });
});
