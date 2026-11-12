import { describe, expect, it } from 'vitest';

import { connectSelected } from './connect-selected';
import { doc, pure, undoable } from './test-commands';

const TWO = doc({
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 200, y: 0 },
    { id: 'c', label: 'C', x: 400, y: 0 },
  ],
  edges: [],
  groups: [{ id: 'g' }],
});

describe('connectSelected', () => {
  it('connects the first selected node to the second and selects the edge', () => {
    const r = pure(TWO, connectSelected, {}, { selection: ['b', 'a'] });
    expect(r.doc.edges).toEqual([{ id: 'e1', from: 'b', to: 'a' }]);
    expect(r.select).toEqual(['e1']);
    undoable(TWO, connectSelected, {}, ['a', 'c']);
  });

  it('passes the edge fields through', () => {
    const r = pure(
      TWO,
      connectSelected,
      { edge: { label: 'go', fromPort: 'right' } },
      { selection: ['a', 'b'] }
    );
    expect(r.doc.edges[0]).toMatchObject({
      from: 'a',
      to: 'b',
      label: 'go',
      fromPort: 'right',
    });
  });

  it('does nothing unless exactly two nodes are selected', () => {
    for (const selection of [
      [],
      ['a'],
      ['a', 'b', 'c'],
      ['a', 'g'],
      ['a', 'x'],
    ])
      expect(pure(TWO, connectSelected, {}, { selection }).ops).toEqual([]);
  });
});
