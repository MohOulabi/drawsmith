import { describe, expect, it } from 'vitest';
import { shapeRegistry } from '../shapes/registry';
import type { ShapeDefinition } from '../shapes/types';
import { flipOf, flipsOf } from './angle';
import type { DiagramDoc, DiagramNode } from './types';

/* A node's flips are drawn only where its angle would be, and only where
   a mirror would show something. */

const placed = (id: string, x: number, more: Partial<DiagramNode> = {}) => ({
  id,
  label: id,
  x,
  y: 0,
  w: 120,
  h: 60,
  ...more,
});

const PLAIN_CARD: ShapeDefinition = {
  name: 'custom:plain-card',
  size: { w: 120, h: 60 },
  outline: (w, h) => `M0 0H${w}V${h}H0Z`,
  flips: false,
};
const SHAPES = shapeRegistry([PLAIN_CARD]);

const DOC: DiagramDoc = {
  version: 1,
  groups: [{ id: 'col', layout: { name: 'stack', axis: 'down' } }],
  nodes: [
    placed('a', 0, { flipX: true }),
    placed('b', 200, { flipY: true, shape: 'bar' }),
    { id: 'c', label: 'c', group: 'col', flipX: true },
    placed('d', 400, { flipX: true, flipY: true, angle: 30 }),
    placed('e', 600),
    placed('f', 800, { flipX: false, flipY: true }),
    placed('t', 1000, { flipX: true, shape: 'text' }),
    placed('i', 1200, { flipX: true, shape: 'icon', icon: 'server' }),
    placed('k', 1400, { flipY: true, compartments: [['id']] }),
    placed('p', 1600, { flipX: true, shape: 'custom:plain-card' }),
  ],
  edges: [],
};
const node = (id: string, d: DiagramDoc = DOC) =>
  d.nodes.find(n => n.id === id) as DiagramNode;
const of = (id: string, d: DiagramDoc = DOC) =>
  flipOf(d, node(id, d), undefined, SHAPES);

describe('flipOf', () => {
  it('gives the flags a node sets, only those that are true', () => {
    expect(of('a')).toEqual({ flipX: true });
    expect(of('d')).toEqual({ flipX: true, flipY: true });
    expect(of('f')).toEqual({ flipY: true });
    expect(of('e')).toBeUndefined();
  });

  it('ignores them where an angle is ignored', () => {
    expect(of('b')).toBeUndefined();
    expect(of('c')).toBeUndefined();
    for (const d of [
      { ...DOC, kind: 'sequence' as const },
      { ...DOC, layout: 'radial' as const },
      { ...DOC, kind: 'mindmap' as const },
    ])
      expect(of('a', d)).toBeUndefined();
    expect(flipOf(DOC, node('a'), { defaultLayout: 'radial' })).toBeUndefined();
    expect(of('a', { ...DOC, layout: 'tree' })).toEqual({ flipX: true });
  });

  it('ignores them where a mirror would show nothing', () => {
    expect(of('t')).toBeUndefined();
    expect(of('i')).toBeUndefined();
    expect(of('k')).toBeUndefined();
    expect(of('p')).toBeUndefined();
    // Without the definition the shape's own word is not known.
    expect(flipOf(DOC, node('p'))).toEqual({ flipX: true });
  });

  it('is read for many nodes at once by flipsOf, the same way', () => {
    const all = flipsOf(DOC, DOC.nodes, undefined, SHAPES);
    expect([...all]).toEqual([
      ['a', { flipX: true }],
      ['d', { flipX: true, flipY: true }],
      ['f', { flipY: true }],
    ]);
    for (const n of DOC.nodes) expect(all.get(n.id), n.id).toEqual(of(n.id));
    expect(
      flipsOf({ ...DOC, kind: 'sequence' }, DOC.nodes, undefined, SHAPES).size
    ).toBe(0);
  });
});
