import { describe, expect, it } from 'vitest';
import { mulberry32, validDoc } from '../coerce/test-docs';
import { layoutDoc } from '../layout/layout-doc';
import { testSizes } from '../layout/test-sizes';
import { LIMITS } from '../model/constants';
import type { DiagramDoc } from '../model/types';
import { createEditRouter } from '../routing/edit-router';
import { shapeRegistry } from '../shapes/registry';
import { prepareRender, renderDiagram } from '.';

/* Shapes placed as far apart as a document allows. Every pass that walks
   the space between them (the router's search, the labels' search along
   a line, the layout keeper's search for a free spot) has to cost what
   the number of things costs, not what the distance costs. Each test
   has a time limit well above what it takes, so a pass that steps over
   the distance fails here instead of hanging. */

const FAR = LIMITS.coordinate - 100_000;

const SPREAD: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'North west', x: -FAR, y: -FAR },
    { id: 'b', label: 'South east', x: FAR, y: FAR },
    { id: 'c', label: 'North east', x: FAR, y: -FAR, w: 400_000 },
    { id: 'd', label: 'Not placed' },
    { id: 'e', label: 'Also not placed', group: 'g' },
  ],
  groups: [{ id: 'g', label: 'Wide frame' }],
  edges: [
    { id: 'ab', from: 'a', to: 'b', label: 'the long way' },
    { id: 'bc', from: 'b', to: 'c', label: 'up', routing: 'orthogonal' },
    { id: 'ca', from: 'c', to: 'a', routing: 'curved', label: 'back' },
    { id: 'ad', from: 'a', to: 'd', label: 'near' },
    { id: 'de', from: 'd', to: 'e' },
  ],
};

/** The same document with the frame round two of the far shapes. */
const FRAMED: DiagramDoc = {
  ...SPREAD,
  nodes: SPREAD.nodes.map(n =>
    n.id === 'a' || n.id === 'c' ? { ...n, group: 'g' } : n
  ),
};

describe('shapes placed far apart', () => {
  it('are drawn', { timeout: 20_000 }, async () => {
    for (const doc of [SPREAD, FRAMED]) {
      const out = await renderDiagram(doc);
      expect(out.status).toBe('ok');
      if (out.status !== 'ok') continue;
      expect(out.svg).toContain('the long way');
    }
  });

  it('are laid out with every way of routing', {
    timeout: 20_000,
  }, async () => {
    const shapes = shapeRegistry();
    const sizes = testSizes(FRAMED, shapes);
    for (const routes of ['auto', 'router', 'elk', 'none'] as const) {
      const out = await layoutDoc(FRAMED, sizes, {
        shapes,
        worker: false,
        routes,
      });
      expect(out.ok).toBe(true);
    }
  });

  it('are routed again as a shape is dragged', {
    timeout: 20_000,
  }, async () => {
    const shapes = shapeRegistry();
    const sizes = testSizes(FRAMED, shapes);
    const laid = await layoutDoc(FRAMED, sizes, { shapes, worker: false });
    if (!laid.ok) throw new Error('not laid out');
    const router = createEditRouter(FRAMED, laid.geometry, sizes, { shapes });
    const b = laid.geometry.nodes.find(n => n.id === 'b');
    if (!b) throw new Error('no b');
    for (let i = 1; i <= 3; i++) {
      router.move([{ id: 'b', x: b.x - i * 1_000_000, y: b.y }]);
      router.step();
    }
    router.settle();
    // The line from a now ends at b where b was dragged to.
    const ab = router.paths().find(p => p.id === 'ab');
    const end = ab?.points.at(-1);
    expect(end?.x).toBeGreaterThanOrEqual(b.x - 3_000_000 - 1);
    expect(end?.x).toBeLessThanOrEqual(b.x - 3_000_000 + b.w + 1);
  });

  it('are drawn when the document is a generated one', {
    timeout: 60_000,
  }, async () => {
    // Two generated documents that once never finished: one in the
    // router's search, one in the layout keeper's.
    const cases: [number, number][] = [
      [31, 2],
      [2, 12],
    ];
    for (const [seed, at] of cases) {
      const rand = mulberry32(seed);
      let doc = validDoc(rand);
      for (let i = 0; i < at; i++) doc = validDoc(rand);
      const out = await prepareRender(doc);
      expect(out.status).toBe('ok');
    }
  });
});
