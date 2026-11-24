/* A host's own shape and layout, drawn by `renderDiagram` and its two
   halves. The same small shape and layout are used at each entry point
   that draws, in each package's tests. */

import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../model/types';
import type { LayoutEngine } from '../parts';
import type { ShapeDefinition } from '../shapes';
import { prepareRender, renderDiagram, writePrepared } from './render';

const HEX: ShapeDefinition = {
  name: 'custom:hex',
  size: { w: 120, h: 60 },
  outline: (w, h) =>
    `M10,0 H${w - 10} L${w},${h / 2} L${w - 10},${h} H10 L0,${h / 2} Z`,
};

/** Every node in one column, 150 apart. */
const COLUMN: LayoutEngine = {
  name: 'custom:column',
  run: async d => ({
    doc: { ...d, nodes: d.nodes.map((n, i) => ({ ...n, x: 0, y: i * 150 })) },
  }),
};

const DOC: DiagramDoc = {
  version: 1,
  layout: 'custom:column',
  nodes: [
    { id: 'a', shape: 'custom:hex', label: 'A' },
    { id: 'b', label: 'B' },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

const PARTS = { shapes: [HEX], layouts: [COLUMN] };

describe("a host's shape and layout", () => {
  it('are drawn by renderDiagram', async () => {
    const r = await renderDiagram(DOC, PARTS);
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(r.svg).toContain(
      'data-drawsmith-shape="custom:hex" transform="translate(0 0)"><path d="M10,0 H110 L120,30 L110,60 H10 L0,30 Z"'
    );
    expect(r.svg).toContain(
      'data-drawsmith-shape="rect" transform="translate(0 150)"'
    );
    expect(r.warnings).toEqual([]);
  });

  it('are drawn by prepareRender and written by writePrepared', async () => {
    const p = await prepareRender(DOC, PARTS);
    expect(p.status).toBe('ok');
    if (p.status !== 'ok') return;
    expect(p.geometry.nodes.map(n => [n.id, n.x, n.y])).toEqual([
      ['a', 0, 0],
      ['b', 0, 150],
    ]);
    expect(writePrepared(p, { colors: 'page' })).toContain('L120,30');
  });

  it('are not there without the lists: rect and layered, each with a note', async () => {
    const r = await renderDiagram(DOC);
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(r.svg).not.toContain('custom:hex');
    expect(r.warnings.map(w => w.code)).toEqual([
      'shape-not-drawn',
      'custom-layout-missing',
    ]);
  });

  it('fail the drawing, naming each problem, when a list cannot be used', async () => {
    const r = await renderDiagram(DOC, {
      shapes: [HEX, HEX],
      layouts: [{ ...COLUMN, name: 'column' }],
    });
    expect(r).toMatchObject({ status: 'error' });
    if (r.status !== 'error') return;
    expect(r.message).toContain('shapes[1]: custom:hex appears twice');
    expect(r.message).toContain('layouts[0]: the name "column"');
  });
});
