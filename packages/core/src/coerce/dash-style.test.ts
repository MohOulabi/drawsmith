import { describe, expect, it } from 'vitest';
import { elementStyle, styleSelection } from '../commands/style';
import { doc, pure } from '../commands/test-commands';
import { validateDoc } from '../schema/validate';
import { coerceDoc } from './coerce';

describe('dashStyle in the format', () => {
  const input = (dashStyle: unknown) => ({
    version: 1,
    groups: [{ id: 'g', style: { dash: true, dashStyle } }],
    nodes: [{ id: 'a', group: 'g', style: { dash: true, dashStyle } }],
    edges: [{ id: 'aa', from: 'a', to: 'a', dash: true, dashStyle }],
  });

  it('is kept on a node, a frame and a line as dashed or dotted', () => {
    for (const dashStyle of ['dashed', 'dotted']) {
      const { doc: read, notes } = coerceDoc(input(dashStyle));
      expect(notes).toEqual([]);
      expect(read.nodes[0]?.style?.dashStyle).toBe(dashStyle);
      expect(read.groups?.[0]?.style?.dashStyle).toBe(dashStyle);
      expect(read.edges[0]?.dashStyle).toBe(dashStyle);
      expect(validateDoc(read).ok).toBe(true);
    }
  });

  it('keeps a word it does not know where a newer release may read it', () => {
    const { doc: read, notes } = coerceDoc(input('wavy'));
    expect(read.nodes[0]?.style?.dashStyle).toBeUndefined();
    expect(read.edges[0]?.dashStyle).toBeUndefined();
    expect(read.edges[0]?.dash).toBe(true);
    expect(read.edges[0]?.meta).toEqual({ $drawsmith: { dashStyle: 'wavy' } });
    expect(notes.length).toBeGreaterThan(0);
    expect(validateDoc(input('wavy')).ok).toBe(false);
    expect(validateDoc(input(true)).ok).toBe(false);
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
          dash: true,
          meta: { $drawsmith: { dashStyle: 'dotted' } },
        },
      ],
    });
    expect(read.edges[0]?.dashStyle).toBe('dotted');
    expect(read.edges[0]?.meta).toBeUndefined();
    expect(notes.map(n => n.code)).toEqual(['lifted-kept-value']);
  });

  it('is set, copied and cleared by the style commands', () => {
    const before = doc({
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
      groups: [{ id: 'g' }],
    });
    const r = pure(before, styleSelection, {
      ids: ['a', 'ab', 'g'],
      style: { dash: true, dashStyle: 'dotted' },
    });
    expect(r.doc.nodes[0]?.style).toEqual({ dash: true, dashStyle: 'dotted' });
    expect(r.doc.groups?.[0]?.style).toEqual({
      dash: true,
      dashStyle: 'dotted',
    });
    expect(r.doc.edges[0]).toMatchObject({ dash: true, dashStyle: 'dotted' });
    expect(elementStyle(r.doc, 'ab')).toMatchObject({ dashStyle: 'dotted' });
    expect(elementStyle(r.doc, 'a')).toMatchObject({ dashStyle: 'dotted' });
    const back = pure(r.doc, styleSelection, {
      ids: ['a', 'ab'],
      style: { dash: null, dashStyle: null },
    });
    expect(back.doc.nodes[0]?.style).toBeUndefined();
    expect(back.doc.edges[0]?.dashStyle).toBeUndefined();
  });
});
