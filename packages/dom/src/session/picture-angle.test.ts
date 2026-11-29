import type { DiagramDoc } from '@drawsmith/core';
import { shapeRegistry } from '@drawsmith/core';
import { asRegion } from '@drawsmith/core/edit';
import { layoutDoc } from '@drawsmith/core/layout';
import { buildScene, measure, renderSvg } from '@drawsmith/core/svg';
import { createTableMeasurer } from '@drawsmith/core/text';
import { DEFAULT_FACES } from '@drawsmith/core/text/faces/default';
import { describe, expect, it } from 'vitest';
import { Picture } from './picture';

/* A node that turns, and nothing else, is a change to the picture: its box
   takes the angle, its item is built again turned, the router is told the
   angle with the box before turning, and an item moved by a transform
   turns about its moved centre. */

const shapes = shapeRegistry();
const measurer = createTableMeasurer(DEFAULT_FACES);

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 60 },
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

function turned(doc: DiagramDoc, id: string, angle: number): DiagramDoc {
  return {
    ...doc,
    nodes: doc.nodes.map(n => (n.id === id ? { ...n, angle } : n)),
  };
}

function nodeItem(p: Picture, id: string) {
  return p.scene.items.find(i => i.part === 'node' && i.id === id);
}

describe('a picture as a node turns', () => {
  it('turns the box and tells the router, with the box before turning', async () => {
    const p = await pictureOf(DOC);
    const m = p.move(turned(DOC, 'a', 30));
    expect([...m.ids]).toEqual(['a']);
    expect(m.changes).toEqual([{ id: 'a', x: 0, y: 0, angle: 30 }]);
    // Built again, not drawn where it was by a transform.
    expect(m.shifts.has('a')).toBe(false);
    expect(p.node('a')).toMatchObject({ x: 0, y: 0, w: 120, h: 60, angle: 30 });
    p.redraw(m.ids);
    expect(nodeItem(p, 'a')?.rotation).toEqual({ angle: 30, x: 60, y: 30 });
    // Turned back, the angle leaves the box and the router hears 0.
    const back = p.move(DOC);
    expect(back.changes).toEqual([{ id: 'a', x: 0, y: 0, angle: 0 }]);
    expect(p.node('a')).not.toHaveProperty('angle');
  });

  it('draws what a full build of the turned document draws', async () => {
    const p = await pictureOf(DOC);
    const doc = turned(DOC, 'a', 45);
    const m = p.move(doc);
    p.redraw(m.ids);
    const full = buildScene(doc, p.measured, p.geometry, { shapes });
    expect(nodeItem(p, 'a')).toEqual(
      full.items.find(i => i.part === 'node' && i.id === 'a')
    );
    // The bounds take in the turned corners.
    p.redrawAll();
    expect(p.geometry.bounds.y).toBeLessThan(0);
  });

  it('rebuilds a node whose angle stops being drawn though its field stays', async () => {
    const doc = turned(DOC, 'a', 30);
    const p = await pictureOf(doc);
    expect(p.node('a')?.angle).toBe(30);
    // A fork or join bar is drawn unturned.
    const bar: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map(n => (n.id === 'a' ? { ...n, shape: 'bar' } : n)),
    };
    const m = p.move(bar);
    expect(m.changes).toEqual([{ id: 'a', x: 0, y: 0, angle: 0 }]);
    expect(p.node('a')).not.toHaveProperty('angle');
  });

  it('never turns a node whose region sets its place', async () => {
    const map: DiagramDoc = asRegion({
      version: 1,
      kind: 'mindmap',
      nodes: [
        { id: 'root', label: 'Root' },
        { id: 'a', label: 'A' },
      ],
      edges: [{ id: 'ra', from: 'root', to: 'a' }],
    });
    const p = await pictureOf(map);
    p.move(turned(map, 'a', 30));
    expect(p.node('a')).not.toHaveProperty('angle');
  });

  it('moves a turned item by a transform about its moved centre', async () => {
    const doc = turned(DOC, 'a', 30);
    const p = await pictureOf(doc);
    const moved: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map(n => (n.id === 'a' ? { ...n, x: 40, y: 30 } : n)),
    };
    const m = p.move(moved);
    expect(m.shifts.get('a')).toEqual({ x: 40, y: 30 });
    p.carryShifted(m, new Set());
    const shown = nodeItem(p, 'a');
    expect(shown?.rotation).toEqual({ angle: 30, x: 100, y: 60 });
    // Written as a string, the moved item lies where a fresh build of the
    // moved node does: the same turn about the same centre, and the
    // elements moved inside it.
    const svg = renderSvg({ ...p.scene, items: shown ? [shown] : [] });
    expect(svg).toContain(
      '<g transform="rotate(30 100 60)"><g transform="translate(40 30)">'
    );
  });
});
