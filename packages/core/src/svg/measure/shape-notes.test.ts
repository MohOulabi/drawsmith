import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../../model/types';
import { renderDiagram } from '../../render/render';
import type { ShapeDefinition } from '../../shapes/types';

const CARD: ShapeDefinition = {
  name: 'custom:card',
  size: { w: 120, h: 60 },
  outline: (w, h) => `M0 0H${w}V${h}H0Z`,
};

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A', shape: 'custom:card' },
    { id: 'b', label: 'B', shape: 'custom:crad' },
    { id: 'c', label: 'C', shape: 'custom:crad' },
    { id: 'd', label: 'D', shape: 'custom:badge' },
    { id: 'e', label: 'E', shape: 'diamond' },
    { id: 'f', label: 'F' },
  ],
  edges: [],
};

async function drawn(
  doc: DiagramDoc,
  shapes?: readonly ShapeDefinition[]
): Promise<{ said: (string | undefined)[][]; svg: string }> {
  const r = await renderDiagram(doc, shapes ? { shapes } : {});
  if (r.status !== 'ok') throw new Error(r.status);
  return {
    said: r.warnings.map(w => [w.from, w.code, w.id, w.message]),
    svg: r.svg,
  };
}

describe('shape-not-drawn', () => {
  it('is said once for each custom name no definition draws, naming its nodes', async () => {
    expect((await drawn(DOC, [CARD])).said).toEqual([
      [
        'layout',
        'shape-not-drawn',
        'b',
        'No shape definition was given for "custom:crad" (b, c), so its nodes are drawn as rectangles.',
      ],
      [
        'layout',
        'shape-not-drawn',
        'd',
        'No shape definition was given for "custom:badge" (d), so its nodes are drawn as rectangles.',
      ],
    ]);
  });

  it('is said of every custom name when no definitions are given', async () => {
    expect((await drawn(DOC)).said.map(w => [w[1], w[2]])).toEqual([
      ['shape-not-drawn', 'a'],
      ['shape-not-drawn', 'b'],
      ['shape-not-drawn', 'd'],
    ]);
  });

  it('counts the nodes past the first three', async () => {
    const many: DiagramDoc = {
      version: 1,
      nodes: ['a', 'b', 'c', 'd', 'e'].map(id => ({
        id,
        shape: 'custom:card' as const,
      })),
      edges: [],
    };
    expect((await drawn(many)).said[0]?.[3]).toBe(
      'No shape definition was given for "custom:card" (a, b, c and 2 more), so its nodes are drawn as rectangles.'
    );
  });

  it('still draws the node, as the rectangle a plain node is', async () => {
    const one = (shape?: 'custom:crad'): DiagramDoc => ({
      version: 1,
      nodes: [{ id: 'a', label: 'A', ...(shape ? { shape } : {}) }],
      edges: [],
    });
    const missing = await drawn(one('custom:crad'));
    const plain = await drawn(one());
    expect(missing.said.map(w => w[1])).toEqual(['shape-not-drawn']);
    expect(plain.said).toEqual([]);
    expect(missing.svg === plain.svg).toBe(true);
  });

  it('is not said when every shape is given, or of a hidden node', async () => {
    const given: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', label: 'A', shape: 'custom:card' },
        { id: 'h', label: 'H', shape: 'custom:crad', hidden: true },
      ],
      edges: [],
    };
    expect((await drawn(given, [CARD])).said).toEqual([]);
  });
});
