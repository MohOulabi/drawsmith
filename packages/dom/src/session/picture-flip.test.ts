import type { DiagramDoc, DiagramNode } from '@drawsmith/core';
import { shapeRegistry } from '@drawsmith/core';
import { layoutDoc } from '@drawsmith/core/layout';
import { buildScene, measure } from '@drawsmith/core/svg';
import { createTableMeasurer } from '@drawsmith/core/text';
import { DEFAULT_FACES } from '@drawsmith/core/text/faces/default';
import { describe, expect, it } from 'vitest';
import { portPlaces } from './gestures/ports';
import { Picture } from './picture';

/* A node that is mirrored, and nothing else, is a change to the picture:
   its box takes the flips, its item is built again mirrored, and the
   router is told the flips with the box, so its lines are routed again.
   Its connection points are the content's own, drawn mirrored. */

const shapes = shapeRegistry();
const measurer = createTableMeasurer(DEFAULT_FACES);

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A', shape: 'trapezoid', x: 0, y: 0, w: 120, h: 60 },
    { id: 'b', label: 'B', x: 300, y: 0, w: 120, h: 60 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

async function pictureOf(doc: DiagramDoc): Promise<Picture> {
  const measured = measure(doc, { shapes, measurer });
  const out = await layoutDoc(doc, measured.sizes, { shapes, worker: false });
  if (!out.ok) throw new Error('not laid out');
  return new Picture(doc, measured, out.geometry, { shapes });
}

function withNode(
  doc: DiagramDoc,
  id: string,
  more: Partial<DiagramNode>
): DiagramDoc {
  return {
    ...doc,
    nodes: doc.nodes.map(n => (n.id === id ? { ...n, ...more } : n)),
  };
}

function nodeItem(p: Picture, id: string) {
  return p.scene.items.find(i => i.part === 'node' && i.id === id);
}

describe('a picture as a node is mirrored', () => {
  it('stamps the flips on the box and tells the router of them', async () => {
    const p = await pictureOf(DOC);
    const m = p.move(withNode(DOC, 'a', { flipY: true }));
    expect([...m.ids]).toEqual(['a']);
    expect(m.changes).toEqual([
      { id: 'a', x: 0, y: 0, flipX: false, flipY: true },
    ]);
    // Built again, not drawn where it was by a transform.
    expect(m.shifts.has('a')).toBe(false);
    expect(p.node('a')).toMatchObject({ x: 0, y: 0, flipY: true });
    expect(p.node('a')).not.toHaveProperty('flipX');
    // Mirrored back, the flips leave the box and the router hears false.
    const back = p.move(DOC);
    expect(back.changes).toEqual([
      { id: 'a', x: 0, y: 0, flipX: false, flipY: false },
    ]);
    expect(p.node('a')).not.toHaveProperty('flipY');
  });

  it('draws what a full build of the mirrored document draws', async () => {
    const p = await pictureOf(DOC);
    const doc = withNode(DOC, 'a', { flipX: true, flipY: true });
    const m = p.move(doc);
    p.redraw(m.ids);
    const full = buildScene(doc, p.measured, p.geometry, { shapes });
    expect(nodeItem(p, 'a')).toEqual(
      full.items.find(i => i.part === 'node' && i.id === 'a')
    );
  });

  it('is not told of a flip on a node drawn unmirrored', async () => {
    const p = await pictureOf(DOC);
    const words = withNode(DOC, 'a', { shape: 'text' });
    p.move(words);
    const m = p.move(withNode(words, 'a', { flipX: true }));
    expect(m.changes).toEqual([]);
    expect(p.node('a')).not.toHaveProperty('flipX');
  });
});

describe('the connection points of a mirrored node', () => {
  it("are the content's own sides, drawn on the box's other side", () => {
    const node: DiagramNode = { id: 'a', shape: 'rect' };
    const box = { x: 0, y: 0, w: 100, h: 50 };
    const plain = portPlaces(shapes, node, box, 10);
    const mirrored = portPlaces(shapes, node, { ...box, flipX: true }, 10);
    const left = (list: typeof plain) => list.find(q => q.port === 'left');
    expect(left(plain)).toMatchObject({ at: { x: 0, y: 25 }, x: -10 });
    expect(left(mirrored)).toMatchObject({
      at: { x: 100, y: 25 },
      x: 110,
      out: { x: 1, y: 0 },
    });
  });
});
