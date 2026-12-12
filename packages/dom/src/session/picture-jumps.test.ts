import type { DiagramDoc, Geometry } from '@drawsmith/core';
import { shapeRegistry } from '@drawsmith/core';
import { layoutDoc } from '@drawsmith/core/layout';
import { buildScene, measure, type Scene } from '@drawsmith/core/svg';
import { createTableMeasurer } from '@drawsmith/core/text';
import { DEFAULT_FACES } from '@drawsmith/core/text/faces/default';
import { createTheme } from '@drawsmith/core/theme';
import { describe, expect, it } from 'vitest';
import { Picture } from './picture';

const shapes = shapeRegistry();
const measurer = createTableMeasurer(DEFAULT_FACES);
const theme = createTheme({ edge: { jumps: 'arc' } });

/* A line down from `n` to `s`, painted after a line across from `w` to
   `e` that starts out to its right and so crosses nothing. */
const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'w', label: 'W', x: 400, y: 100, w: 80, h: 40 },
    { id: 'e', label: 'E', x: 700, y: 100, w: 80, h: 40 },
    { id: 'n', label: 'N', x: 150, y: 0, w: 80, h: 40 },
    { id: 's', label: 'S', x: 150, y: 260, w: 80, h: 40 },
  ],
  edges: [
    { id: 'h', from: 'w', to: 'e' },
    { id: 'v', from: 'n', to: 's' },
  ],
};

async function picture(doc: DiagramDoc): Promise<Picture> {
  const m = measure(doc, { shapes, measurer, theme });
  const out = await layoutDoc(doc, m.sizes, { shapes, worker: false });
  if (!out.ok) throw new Error('not laid out');
  return new Picture(doc, m, out.geometry, { shapes, theme });
}

function line(scene: Scene, id: string): string | undefined {
  const item = scene.items.find(i => i.id === id && i.part === 'edge');
  return (item?.elements[0] as { d?: string } | undefined)?.d;
}

function moved(doc: DiagramDoc, dx: number): DiagramDoc {
  return {
    ...doc,
    nodes: doc.nodes.map(n =>
      n.id === 'w' || n.id === 'e' ? { ...n, x: (n.x ?? 0) - dx } : n
    ),
  };
}

function full(p: Picture): Scene {
  return buildScene(p.doc, p.measured, p.geometry as Geometry, {
    shapes,
    theme,
  });
}

describe('a picture whose lines jump', () => {
  it('draws again a line another line moved under, and out from under', async () => {
    const p = await picture(DOC);
    expect(line(p.scene, 'v')).not.toMatch(/ A/);
    const under = moved(DOC, 340);
    const m = p.move(under);
    const dirty = new Set([...m.ids, ...p.carry(m.deltas)]);
    // The line down is not at what moved.
    expect(dirty.has('v')).toBe(false);
    p.redraw(dirty);
    expect(line(p.scene, 'v')).toMatch(/ A5,5 0 0 0 /);
    expect(line(p.scene, 'v')).toBe(line(full(p), 'v'));
    const back = p.move(DOC);
    p.redraw(new Set([...back.ids, ...p.carry(back.deltas)]));
    expect(line(p.scene, 'v')).not.toMatch(/ A/);
    expect(line(p.scene, 'v')).toBe(line(full(p), 'v'));
  });

  it('draws it again when what moved is drawn moved by a transform', async () => {
    const p = await picture(DOC);
    const m = p.move(moved(DOC, 340));
    const dirty = new Set(p.carryShifted(m, new Set()));
    p.redraw(dirty);
    expect(line(p.scene, 'v')).toBe(line(full(p), 'v'));
    expect(line(p.scene, 'v')).toMatch(/ A/);
    p.tidy();
    for (const id of ['h', 'v'])
      expect(line(p.scene, id)).toBe(line(full(p), id));
  });
});
