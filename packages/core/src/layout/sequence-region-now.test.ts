import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../model/types';
import type { ElkInstance } from './elk-types';
import { layoutDoc, loadSequenceRegion } from './layout-doc';
import { testSizes } from './test-sizes';

const NO_ELK: ElkInstance = {
  layout() {
    throw new Error('ELK was asked');
  },
};

/* A sequence region spaced by hand beside a box, with a loop, a bar and a
   note. */
const CANVAS: DiagramDoc = {
  version: 1,
  groups: [
    {
      id: 'seq',
      frame: false,
      layout: { name: 'sequence' },
      x: 300,
      y: 40,
      w: 400,
      h: 300,
    },
  ],
  nodes: [
    { id: 'box', label: 'Box', x: 0, y: 0, w: 120, h: 60 },
    { id: 'a', label: 'A', shape: 'lifeline', group: 'seq' },
    { id: 'b', label: 'B', shape: 'lifeline', group: 'seq', room: 40 },
    { id: 'c', label: 'C', shape: 'lifeline', group: 'seq', drop: 20 },
    {
      id: 'loop',
      label: 'loop',
      shape: 'fragment',
      group: 'seq',
      messageRange: { from: 1, to: 2 },
    },
    {
      id: 'bar',
      label: '',
      group: 'seq',
      lifeline: 'b',
      messageRange: { from: 0, to: 1 },
    },
    {
      id: 'note',
      label: 'a note',
      shape: 'note',
      group: 'seq',
      lifeline: 'a',
      messageRange: { from: 2, to: 2 },
    },
  ],
  edges: [
    {
      id: 'm0',
      from: 'a',
      to: 'b',
      variant: 'message',
      label: 'ask',
      room: 20,
    },
    { id: 'm1', from: 'b', to: 'c', variant: 'message', label: 'tell' },
    { id: 'm2', from: 'c', to: 'a', variant: 'message', label: 'back' },
    { id: 'plain', from: 'box', to: 'a' },
  ],
};

describe('a sequence region laid out at once', () => {
  it('draws what layoutDoc draws for it, and its box', async () => {
    const sizes = testSizes(CANVAS);
    const whole = await layoutDoc(CANVAS, sizes, {
      elk: NO_ELK,
      routes: 'none',
    });
    if (!whole.ok) throw new Error('not laid out');
    const now = (await loadSequenceRegion())(CANVAS, 'seq', sizes);
    if (!now) throw new Error('not a sequence region');
    const mine = new Set(['a', 'b', 'c', 'loop', 'bar', 'note']);
    expect(now.geometry.nodes).toEqual(
      whole.geometry.nodes.filter(n => mine.has(n.id))
    );
    expect(now.geometry.edges).toEqual(
      whole.geometry.edges.filter(e => e.id !== 'plain')
    );
    expect(now.region).toEqual(whole.geometry.regions?.[0]);
  });

  it('leaves out room and drops when asked afresh', async () => {
    const sizes = testSizes(CANVAS);
    const lay = await loadSequenceRegion();
    const plain: DiagramDoc = {
      ...CANVAS,
      nodes: CANVAS.nodes.map(({ room: _r, drop: _d, ...n }) => n),
      edges: CANVAS.edges.map(({ room: _r, ...e }) => e),
    };
    expect(lay(CANVAS, 'seq', sizes, { fresh: true })).toEqual(
      lay(plain, 'seq', sizes)
    );
    expect(lay(CANVAS, 'box', sizes)).toBeUndefined();
  });
});
