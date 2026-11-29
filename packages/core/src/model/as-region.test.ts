import { describe, expect, it } from 'vitest';
import type { LayoutEngine } from '../parts/layouts';
import { asRegion } from './as-region';
import { innerDoc } from './region-doc';
import type { DiagramDoc } from './types';

const MAP: DiagramDoc = {
  version: 1,
  kind: 'mindmap',
  notation: { name: 'mermaid', type: 'mindmap' },
  direction: 'RL',
  oneSided: true,
  background: '#ffffff',
  meta: { note: 'kept' },
  nodes: [
    { id: 'root', label: 'Plan', x: 0, y: 0 },
    { id: 'a', label: 'A', x: 100, y: -20, group: 'g' },
    { id: 'back', backdrop: true, x: -50, y: -50, w: 400, h: 300 },
    { id: 'region:4' },
  ],
  edges: [
    { id: 'e1', from: 'root', to: 'a' },
    { id: 'e2', from: 'root', to: 'region:4' },
  ],
  groups: [{ id: 'g', label: 'Group' }],
};

describe('asRegion', () => {
  const made = asRegion(MAP);

  it('wraps every top-level element in one region that is not drawn', () => {
    expect(made.groups?.[0]).toEqual({
      id: 'region:5',
      frame: false,
      layout: { name: 'radial', direction: 'RL', oneSided: true },
    });
    expect(made.groups?.[1]).toEqual({
      id: 'g',
      label: 'Group',
      group: 'region:5',
    });
    expect(made.nodes.map(n => n.group)).toEqual([
      'region:5',
      'g',
      'region:5',
      'region:5',
    ]);
  });

  it('turns the document into a free canvas that keeps its own fields', () => {
    expect(made.kind).toBe('free');
    expect(made.layout).toBeUndefined();
    expect(made.direction).toBeUndefined();
    expect(made.oneSided).toBeUndefined();
    expect(made.notation).toBe(MAP.notation);
    expect(made.background).toBe('#ffffff');
    expect(made.meta).toBe(MAP.meta);
    expect(made.edges).toBe(MAP.edges);
  });

  it('takes places from members, never from a backdrop', () => {
    const [root, a, back] = made.nodes;
    expect(root).toEqual({ id: 'root', label: 'Plan', group: 'region:5' });
    expect(a).toEqual({ id: 'a', label: 'A', group: 'g' });
    expect(back).toMatchObject({ x: -50, y: -50 });
  });

  it("hands the region's rule the document it was", () => {
    const inner = innerDoc(made, 'region:5');
    expect(inner).toMatchObject({
      kind: 'mindmap',
      layout: 'radial',
      direction: 'RL',
      oneSided: true,
    });
    expect(inner?.nodes.map(n => n.id)).toEqual(['root', 'a', 'region:4']);
    expect(inner?.edges).toEqual(MAP.edges);
  });

  it('leaves the given document alone', () => {
    expect(MAP.nodes[0]).toEqual({ id: 'root', label: 'Plan', x: 0, y: 0 });
    expect(MAP.groups).toEqual([{ id: 'g', label: 'Group' }]);
  });

  it('makes a sequence diagram a sequence region', () => {
    const seq: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', shape: 'lifeline' },
        { id: 'b', shape: 'lifeline' },
      ],
      edges: [{ id: 'm', from: 'a', to: 'b', variant: 'message' }],
    };
    expect(asRegion(seq).groups).toEqual([
      { id: 'region:1', frame: false, layout: { name: 'sequence' } },
    ]);
  });

  it('makes a host layout that sets every place a region', () => {
    const lanes: LayoutEngine = {
      name: 'custom:lanes',
      editing: { byPosition: false },
      run: async doc => ({ doc }),
    };
    const doc: DiagramDoc = {
      version: 1,
      layout: 'custom:lanes',
      nodes: [{ id: 'n' }],
      edges: [],
    };
    expect(asRegion(doc, { layouts: [lanes] }).groups?.[0]?.layout).toEqual({
      name: 'custom:lanes',
    });
    expect(asRegion(doc)).toBe(doc);
  });

  it('returns a document whose own rule arranges as it is', () => {
    const flow: DiagramDoc = { version: 1, nodes: [{ id: 'n' }], edges: [] };
    expect(asRegion(flow)).toBe(flow);
    const tree: DiagramDoc = { ...flow, layout: 'tree' };
    expect(asRegion(tree)).toBe(tree);
  });
});
