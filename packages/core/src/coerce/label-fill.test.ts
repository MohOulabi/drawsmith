import { describe, expect, it } from 'vitest';
import { elementStyle, styleSelection } from '../commands/style';
import { doc, pure } from '../commands/test-commands';
import { validateDoc } from '../schema/validate';
import { coerceDoc } from './coerce';

describe('labelFill in the format', () => {
  const input = (labelFill: unknown) => ({
    version: 1,
    nodes: [{ id: 'a' }],
    edges: [{ id: 'aa', from: 'a', to: 'a', label: 'x', style: { labelFill } }],
  });

  it("is kept on a line's style as a palette key or a hex colour", () => {
    for (const labelFill of ['amber', '#1e293b', '#1e293b80']) {
      const { doc: read, notes } = coerceDoc(input(labelFill));
      expect(notes).toEqual([]);
      expect(read.edges[0]?.style?.labelFill).toBe(labelFill);
      expect(validateDoc(read).ok).toBe(true);
    }
  });

  it('drops a value that is not a colour, as every colour is dropped', () => {
    const { doc: read, notes } = coerceDoc(input(12));
    expect(read.edges[0]?.style?.labelFill).toBeUndefined();
    expect(notes.length).toBeGreaterThan(0);
    expect(validateDoc(input(12)).ok).toBe(false);
    expect(validateDoc(input('not a colour')).ok).toBe(false);
  });

  it('is not a field of a node or a frame', () => {
    expect(
      validateDoc({
        version: 1,
        nodes: [{ id: 'a', style: { labelFill: 'amber' } }],
        edges: [],
      }).ok
    ).toBe(false);
  });

  it('is lifted back from what an older release kept', () => {
    const { doc: read, notes } = coerceDoc({
      version: 1,
      nodes: [{ id: 'a' }],
      edges: [
        {
          id: 'aa',
          from: 'a',
          to: 'a',
          style: { color: 'teal' },
          meta: { $drawsmith: { style: { labelFill: 'amber' } } },
        },
      ],
    });
    expect(read.edges[0]?.style).toEqual({ color: 'teal', labelFill: 'amber' });
    expect(read.edges[0]?.meta).toBeUndefined();
    expect(notes.map(n => n.code)).toEqual(['lifted-kept-value']);
  });

  it('is set, read and cleared by the style commands, on lines only', () => {
    const before = doc({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    });
    const r = pure(before, styleSelection, {
      ids: ['a', 'ab'],
      style: { labelFill: 'violet' },
    });
    expect(r.doc.edges[0]?.style).toEqual({ labelFill: 'violet' });
    expect(r.doc.nodes[0]?.style).toBeUndefined();
    expect(elementStyle(r.doc, 'ab')).toMatchObject({ labelFill: 'violet' });
    const back = pure(r.doc, styleSelection, {
      ids: ['ab'],
      style: { labelFill: null },
    });
    expect(back.doc.edges[0]?.style).toBeUndefined();
  });
});
