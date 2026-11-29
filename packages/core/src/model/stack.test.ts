import { describe, expect, it } from 'vitest';
import { stackOf } from './stack';
import type { DiagramDoc } from './types';

describe('stackOf', () => {
  const doc: DiagramDoc = {
    version: 1,
    nodes: [
      { id: 'a', group: 'col' },
      { id: 'b', group: 'col', hidden: true },
      { id: 'c', group: 'col', backdrop: true },
      { id: 'd', group: 'plain' },
      { id: 'e' },
      { id: 'f', group: 'inner' },
    ],
    edges: [],
    groups: [
      { id: 'board', frame: false, layout: { name: 'stack', axis: 'across' } },
      { id: 'col', group: 'board', layout: { name: 'stack' } },
      { id: 'plain' },
      { id: 'inner', group: 'col' },
    ],
  };

  it('names the stacking group that directly holds an element', () => {
    expect(stackOf(doc, 'a')?.id).toBe('col');
    expect(stackOf(doc, 'col')?.id).toBe('board');
    expect(stackOf(doc, 'inner')?.id).toBe('col');
  });

  it('counts a hidden node but never a backdrop', () => {
    expect(stackOf(doc, 'b')?.id).toBe('col');
    expect(stackOf(doc, 'c')).toBeUndefined();
  });

  it('is undefined outside a stack, and only looks one level up', () => {
    for (const id of ['d', 'e', 'f', 'board', 'plain', 'nothing'])
      expect(stackOf(doc, id)).toBeUndefined();
  });

  it('is undefined in a document with no stack', () => {
    const plain: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'a', group: 'g' }],
      edges: [],
      groups: [{ id: 'g' }],
    };
    expect(stackOf(plain, 'a')).toBeUndefined();
  });
});
