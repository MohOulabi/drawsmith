import type { DiagramDoc, Geometry } from '@drawsmith/core';
import { shapeRegistry } from '@drawsmith/core';
import { layoutDoc } from '@drawsmith/core/layout';
import {
  buildScene,
  measure,
  type SceneItem,
  type ScenePath,
} from '@drawsmith/core/svg';
import { createTableMeasurer } from '@drawsmith/core/text';
import { DEFAULT_FACES } from '@drawsmith/core/text/faces/default';
import { describe, expect, it } from 'vitest';
import { Picture } from './picture';

const shapes = shapeRegistry();
const measurer = createTableMeasurer(DEFAULT_FACES);

/* Two nodes joined by a labelled edge over a solid backdrop, and a second
   backdrop beside it. */
const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    {
      id: 'sheet',
      x: 0,
      y: 0,
      w: 600,
      h: 300,
      backdrop: true,
      style: { fill: 'rose' },
    },
    { id: 'pad', x: 700, y: 0, w: 200, h: 200, backdrop: true },
    { id: 'a', label: 'A', x: 40, y: 120, w: 80, h: 40 },
    { id: 'b', label: 'B', x: 440, y: 120, w: 80, h: 40 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b', label: 'over' }],
};

async function picture(doc: DiagramDoc): Promise<Picture> {
  const m = measure(doc, { shapes, measurer });
  const out = await layoutDoc(doc, m.sizes, { shapes, worker: false });
  if (!out.ok) throw new Error('not laid out');
  return new Picture(doc, m, out.geometry, { shapes });
}

function backing(items: readonly SceneItem[]): string | undefined {
  const label = items.find(i => i.id === 'ab' && i.part === 'edge-label');
  return (label?.elements[0] as ScenePath | undefined)?.fill;
}

function moved(doc: DiagramDoc, id: string, x: number, y: number): DiagramDoc {
  return {
    ...doc,
    nodes: doc.nodes.map(n => (n.id === id ? { ...n, x, y } : n)),
  };
}

describe('a picture with backdrops', () => {
  it('builds the labels over one again when it moves away, and back', async () => {
    const p = await picture(DOC);
    expect(backing(p.scene.items)).toBe('var(--drawsmith-rose)');
    const away = moved(DOC, 'sheet', 0, 1000);
    const m = p.move(away);
    expect([...m.over]).toEqual(['ab']);
    p.redraw(new Set([...m.ids, ...m.over]));
    expect(backing(p.scene.items)).toBe('var(--drawsmith-background)');
    // What a full build of the moved geometry gives.
    const full = buildScene(away, p.measured, p.geometry as Geometry, {
      shapes,
    });
    expect(backing(full.items)).toBe('var(--drawsmith-background)');
    const back = p.move(DOC);
    expect([...back.over]).toEqual(['ab']);
    p.redraw(new Set([...back.ids, ...back.over]));
    expect(backing(p.scene.items)).toBe('var(--drawsmith-rose)');
  });

  it('lifts a dragged backdrop above the other backdrops only', async () => {
    const p = await picture(DOC);
    const order = () =>
      p
        .shown()
        .items.filter(i => i.id !== undefined)
        .map(i => `${i.part}:${i.id}`);
    expect(order()).toEqual([
      'node:sheet',
      'node:pad',
      'edge:ab',
      'edge-label:ab',
      'node:a',
      'node:b',
    ]);
    p.lift(new Set(['sheet']));
    expect(order()).toEqual([
      'node:pad',
      'node:sheet',
      'edge:ab',
      'edge-label:ab',
      'node:a',
      'node:b',
    ]);
    // An ordinary node goes above everything, as before.
    p.lift(new Set(['a', 'pad']));
    expect(order()).toEqual([
      'node:sheet',
      'node:pad',
      'edge:ab',
      'edge-label:ab',
      'node:b',
      'node:a',
    ]);
    p.lift(null);
  });
});
