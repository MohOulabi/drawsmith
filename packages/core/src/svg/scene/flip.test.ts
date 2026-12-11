import { describe, expect, it } from 'vitest';

import { layoutDoc } from '../../layout/layout-doc';
import { testSizes } from '../../layout/test-sizes';
import type { DiagramDoc, DiagramNode } from '../../model/types';
import type { LayoutEngine } from '../../parts/layouts';
import { prepareRender, renderDiagram } from '../../render/render';
import { mirroredPath } from '../../shapes/mirror';
import { flattenPath } from '../../shapes/outline';
import { placedOutline } from '../../shapes/placed';
import { shapeRegistry } from '../../shapes/registry';
import type { ShapeDefinition } from '../../shapes/types';
import type { Scene, SceneElement } from './types';

/* A flipped node draws its outline and its parts mirrored inside its box,
   its words and icons never, and the box its label is laid out in is
   mirrored as a rectangle. */

const node = (more: Partial<DiagramNode> = {}): DiagramNode => ({
  id: 'a',
  label: 'Mirror',
  shape: 'trapezoid',
  x: 0,
  y: 0,
  w: 120,
  h: 60,
  ...more,
});

const docOf = (...nodes: DiagramNode[]): DiagramDoc => ({
  version: 1,
  nodes,
  edges: [],
});

async function sceneOf(
  d: DiagramDoc,
  shapes?: ShapeDefinition[]
): Promise<Scene> {
  const out = await prepareRender(d, shapes ? { shapes } : {});
  if (out.status !== 'ok') throw new Error(out.status);
  return out.scene;
}

function elementsOf(scene: Scene, id = 'a'): SceneElement[] {
  const item = scene.items.find(i => i.id === id && i.part === 'node');
  const out: SceneElement[] = [];
  const walk = (els: readonly SceneElement[]) => {
    for (const e of els) {
      out.push(e);
      if (e.type === 'g') walk(e.children);
    }
  };
  walk(item?.elements ?? []);
  return out;
}

const outlineOf = (scene: Scene) =>
  elementsOf(scene).find(
    e => e.type === 'path' && e['data-drawsmith-piece'] === 'outline'
  ) as { d: string } | undefined;

const textsOf = (scene: Scene) =>
  elementsOf(scene).filter(e => e.type === 'text') as unknown as {
    x: number;
    y: number;
    textAnchor?: string;
  }[];

describe('a flipped node in the scene', () => {
  it('draws its outline mirrored, and its words where they were', async () => {
    const shapes = shapeRegistry();
    const d = shapes.get('trapezoid').outline(120, 60, node());
    const plain = await sceneOf(docOf(node()));
    for (const flips of [
      { flipX: true },
      { flipY: true },
      { flipX: true, flipY: true },
    ] as const) {
      const flipped = await sceneOf(docOf(node(flips)));
      expect(outlineOf(flipped)?.d).toBe(mirroredPath(d, 120, 60, flips));
      expect(outlineOf(flipped)?.d).not.toBe(outlineOf(plain)?.d);
      // A centred label in a box mirrored as a rectangle stays put.
      expect(textsOf(flipped)).toEqual(textsOf(plain));
      // No turn is added to draw a mirror.
      const item = flipped.items.find(i => i.id === 'a' && i.part === 'node');
      expect(item?.rotation).toBeUndefined();
    }
  });

  it('draws a document with flips set false byte for byte as one without', async () => {
    const plain = await renderDiagram(docOf(node()));
    const off = await renderDiagram(
      docOf(node({ flipX: false, flipY: false }))
    );
    expect(off.status).toBe('ok');
    expect((off as { svg: string }).svg).toBe((plain as { svg: string }).svg);
  });

  it('lays its words out in its label box mirrored as a rectangle', async () => {
    // A shape whose label sits in its right half.
    const card: ShapeDefinition = {
      name: 'custom:side-card',
      size: { w: 200, h: 60 },
      outline: (w, h) => `M0 0H${w}V${h}H0Z`,
      label: (w, h) => ({ x: w / 2, y: 0, w: w / 2, h }),
      parts: (w, h) => [{ type: 'line', x1: w / 2, y1: 0, x2: w / 2, y2: h }],
    };
    const n = node({ shape: 'custom:side-card', label: 'Hi', w: 200 });
    const plain = textsOf(await sceneOf(docOf(n), [card]))[0];
    const flipped = textsOf(
      await sceneOf(docOf({ ...n, flipX: true }), [card])
    )[0];
    expect(plain?.x).toBeGreaterThan(100);
    expect(flipped?.x).toBeLessThan(100);
    expect(flipped?.x).toBeCloseTo(200 - (plain?.x ?? 0), 1);
    expect(flipped?.y).toBe(plain?.y);
  });

  it('places its outline mirrored for every reader of it', () => {
    const shapes = shapeRegistry();
    const def = shapes.get('trapezoid');
    const box = { x: 10, y: 20, w: 120, h: 60 };
    const d = def.outline(120, 60, node());
    const mirrored = flattenPath(mirroredPath(d, 120, 60, { flipY: true }));
    const placed = placedOutline(def, node(), { ...box, flipY: true });
    expect(placed.length).toBe(mirrored.length);
    for (const [i, poly] of mirrored.entries())
      for (const [j, p] of poly.entries()) {
        expect(placed[i]?.[j]?.x).toBeCloseTo(p.x + 10, 6);
        expect(placed[i]?.[j]?.y).toBeCloseTo(p.y + 20, 6);
      }
  });
});

describe('a flip a node is not drawn mirrored by', () => {
  const codes = async (d: DiagramDoc) =>
    (
      (await renderDiagram(d)) as { warnings: { code: string; id?: string }[] }
    ).warnings
      .filter(w => w.code === 'flip-not-drawn')
      .map(w => w.id);

  it('is said once for each node a mirror shows nothing of, and each bar', async () => {
    expect(
      await codes(
        docOf(
          node({ id: 'w', shape: 'text', flipX: true }),
          node({ id: 'i', shape: 'icon', icon: 'user', flipY: true, x: 200 }),
          node({
            id: 'k',
            shape: 'rect',
            compartments: [['x']],
            flipX: true,
            x: 400,
          }),
          node({ id: 'b', shape: 'bar', w: 8, h: 80, flipX: true, x: 600 }),
          node({ id: 'm', flipX: true, x: 800 }),
          node({ id: 'f', shape: 'text', flipX: false, x: 1000 })
        )
      )
    ).toEqual(['w', 'i', 'k', 'b']);
  });

  it('is said once for a document that places its own nodes', async () => {
    expect(
      await codes({
        version: 1,
        kind: 'mindmap',
        nodes: [
          { id: 'r', label: 'r', flipX: true },
          { id: 's', label: 's', flipY: true },
        ],
        edges: [{ id: 'rs', from: 'r', to: 's' }],
      })
    ).toEqual(['r']);
  });

  it('is not said for a member of a stack', async () => {
    expect(
      await codes({
        version: 1,
        groups: [{ id: 'col', layout: { name: 'stack' } }],
        nodes: [
          { id: 'c', label: 'c', group: 'col', flipX: true },
          { id: 't', label: 't', group: 'col', shape: 'text', flipX: true },
        ],
        edges: [],
      })
    ).toEqual([]);
  });

  it('is said once by layout under a host layout that sets every place', async () => {
    const grid: LayoutEngine = {
      name: 'custom:grid',
      editing: { byPosition: false },
      run: async d => ({
        doc: {
          ...d,
          nodes: d.nodes.map((n, i) => ({ ...n, x: i * 200, y: 0 })),
        },
      }),
    };
    const doc: DiagramDoc = {
      version: 1,
      layout: 'custom:grid',
      nodes: [
        { id: 'a', label: 'a', flipX: true },
        { id: 'b', label: 'b', flipY: true },
        { id: 'c', label: 'c' },
      ],
      edges: [],
    };
    const out = await layoutDoc(doc, testSizes(doc), { layouts: [grid] });
    if (!out.ok) throw new Error(out.reason);
    expect(out.geometry.nodes.some(n => n.flipX || n.flipY)).toBe(false);
    const said = out.notes.filter(n => n.code === 'flip-not-drawn');
    expect(said).toHaveLength(1);
    expect(said[0]).toMatchObject({ id: 'a' });
    expect(said[0]?.message).toContain('a, b');
  });
});
