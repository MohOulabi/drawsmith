import { describe, expect, it } from 'vitest';
import { backdropIds, isBackdrop } from './backdrop';
import type { DiagramDoc } from './types';

describe('backdrops', () => {
  const doc: DiagramDoc = {
    version: 1,
    nodes: [
      { id: 'a', backdrop: true },
      { id: 'b' },
      { id: 'c', backdrop: false },
    ],
    edges: [],
  };

  it('are the nodes that say so', () => {
    expect([...backdropIds(doc)]).toEqual(['a']);
    expect(isBackdrop(doc, 'a')).toBe(true);
    expect(isBackdrop(doc, 'b')).toBe(false);
    expect(isBackdrop(doc, 'c')).toBe(false);
    expect(isBackdrop(doc, 'nothing')).toBe(false);
  });

  it('are read once per document', () => {
    expect(backdropIds(doc)).toBe(backdropIds(doc));
  });

  it('do not exist in a sequence diagram', () => {
    for (const seq of [
      { ...doc, kind: 'sequence' as const },
      {
        ...doc,
        nodes: [...doc.nodes, { id: 'l', shape: 'lifeline' as const }],
      },
      {
        ...doc,
        edges: [{ id: 'm', from: 'a', to: 'b', variant: 'message' as const }],
      },
    ])
      expect(isBackdrop(seq, 'a')).toBe(false);
  });
});
