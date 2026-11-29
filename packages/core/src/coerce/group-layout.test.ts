import { describe, expect, it } from 'vitest';
import { coerceDoc } from './coerce';

describe("a group's rule", () => {
  it('is read with its fields', () => {
    const { doc, notes } = coerceDoc({
      nodes: [],
      edges: [],
      groups: [
        {
          id: 'map',
          layout: { name: 'radial', direction: 'TD', oneSided: 'true' },
        },
        { id: 'lane', layout: { name: 'custom:lanes', gap: '8' } },
      ],
    });
    expect(doc.groups?.[0]?.layout).toEqual({
      name: 'radial',
      direction: 'TB',
      oneSided: true,
    });
    expect(doc.groups?.[1]?.layout).toEqual({ name: 'custom:lanes', gap: 8 });
    expect(
      notes.every(n => n.code === 'converted' || n.code === 'added-version')
    ).toBe(true);
  });

  it('is kept whole under meta when its name is unknown', () => {
    const layout = { name: 'spiral', direction: 'LR', turns: 3 };
    const { doc, notes } = coerceDoc({
      version: 1,
      nodes: [],
      edges: [],
      groups: [{ id: 'g', layout }],
    });
    const g = doc.groups?.[0];
    expect(g?.layout).toBeUndefined();
    expect(g?.meta).toEqual({ $drawsmith: { layout } });
    expect(notes.map(n => n.code)).toEqual(['kept-unknown-value']);
    // Read again, the kept rule stays where it is, and nothing is noted.
    expect(coerceDoc(doc).notes).toEqual([]);
  });

  it('is left out without a name', () => {
    const { doc, notes } = coerceDoc({
      version: 1,
      nodes: [],
      edges: [],
      groups: [{ id: 'g', layout: { direction: 'LR' } }],
    });
    expect(doc.groups?.[0]?.layout).toBeUndefined();
    expect(notes.map(n => n.code)).toEqual(['dropped-value']);
  });

  it('is lifted back from meta once its name is known', () => {
    const layout = { name: 'sequence', direction: 'RL' };
    const { doc, notes } = coerceDoc({
      version: 1,
      nodes: [],
      edges: [],
      groups: [{ id: 'g', meta: { $drawsmith: { layout } } }],
    });
    expect(doc.groups?.[0]).toEqual({ id: 'g', layout });
    expect(notes.map(n => n.code)).toEqual(['lifted-kept-value']);
  });

  it('reads a stack written the older way as the stack rule', () => {
    const { doc, notes } = coerceDoc({
      version: 1,
      nodes: [{ id: 'a', group: 'col' }],
      edges: [],
      groups: [
        { id: 'board', frame: false, stack: { axis: 'across', gap: 32 } },
        { id: 'col', group: 'board', stack: {} },
        { id: 'odd', stack: true },
      ],
    });
    expect(doc.groups?.map(g => g.layout)).toEqual([
      { name: 'stack', axis: 'across', gap: 32 },
      { name: 'stack' },
      { name: 'stack' },
    ]);
    expect(doc.groups?.some(g => 'stack' in g)).toBe(false);
    expect(notes.map(n => [n.code, n.path])).toEqual([
      ['converted', 'groups[0].stack'],
      ['converted', 'groups[1].stack'],
      ['converted', 'groups[2].stack'],
    ]);
    // Read again, nothing changes.
    expect(coerceDoc(doc).notes).toEqual([]);
  });

  it('keeps an older stack beside a rule of its own under meta', () => {
    const { doc } = coerceDoc({
      version: 1,
      nodes: [],
      edges: [],
      groups: [{ id: 'g', layout: { name: 'radial' }, stack: { gap: 4 } }],
    });
    expect(doc.groups?.[0]?.layout).toEqual({ name: 'radial' });
    expect(doc.groups?.[0]?.meta).toBeDefined();
  });
});
