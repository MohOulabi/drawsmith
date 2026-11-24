import { describe, expect, it } from 'vitest';
import { elementStyle, styleSelection } from '../commands/style';
import { doc, pure } from '../commands/test-commands';
import { toMermaid } from '../mermaid/write/to-mermaid';
import { validateDoc } from '../schema/validate';
import { coerceDoc } from './coerce';

describe('style.shadow in the format', () => {
  const input = (shadow: unknown) => ({
    version: 1,
    groups: [{ id: 'g', style: { shadow } }],
    nodes: [{ id: 'a', group: 'g', style: { shadow } }],
    edges: [{ id: 'aa', from: 'a', to: 'a' }],
  });

  it('is kept as a name of letters, digits and hyphens, 32 at most', () => {
    for (const shadow of ['low', 'high', 'Glow-2', 'x'.repeat(32)]) {
      const { doc: read, notes } = coerceDoc(input(shadow));
      expect(notes).toEqual([]);
      expect(read.nodes[0]?.style?.shadow).toBe(shadow);
      expect(read.groups?.[0]?.style?.shadow).toBe(shadow);
      expect(validateDoc(read).ok).toBe(true);
    }
  });

  it('is dropped when it could not name a shadow', () => {
    for (const shadow of ['', 'two words', 'x'.repeat(33), 'a_b', true, 1]) {
      const { doc: read } = coerceDoc(input(shadow));
      expect(read.nodes[0]?.style?.shadow).toBeUndefined();
      expect(read.groups?.[0]?.style?.shadow).toBeUndefined();
      expect(validateDoc(input(shadow)).ok).toBe(false);
    }
  });

  it('is no field of an edge, which keeps it as any field it does not know', () => {
    const given = {
      version: 1,
      nodes: [{ id: 'a' }],
      edges: [{ id: 'aa', from: 'a', to: 'a', style: { shadow: 'low' } }],
    };
    const { doc: read, notes } = coerceDoc(given);
    expect(read.edges[0]?.style ?? {}).not.toHaveProperty('shadow');
    expect(read.edges[0]?.meta).toEqual({
      $drawsmith: { style: { shadow: 'low' } },
    });
    expect(notes.map(n => n.code)).toEqual(['kept-unknown-field']);
    expect(validateDoc(given).ok).toBe(false);
  });

  it('is lifted back from what an older release kept', () => {
    const { doc: read, notes } = coerceDoc({
      version: 1,
      nodes: [{ id: 'a', meta: { $drawsmith: { style: { shadow: 'high' } } } }],
      edges: [],
    });
    expect(read.nodes[0]?.style?.shadow).toBe('high');
    expect(read.nodes[0]?.meta).toBeUndefined();
    expect(notes.map(n => n.code)).toEqual(['lifted-kept-value']);
  });

  it('is part of the look a style command reads, writes and clears, on nodes and frames only', () => {
    const start = doc({
      groups: [{ id: 'g' }],
      nodes: [
        { id: 'a', style: { shadow: 'high' } },
        { id: 'b', group: 'g' },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    });
    const style = elementStyle(start, 'a');
    expect(style?.shadow).toBe('high');
    expect(elementStyle(start, 'b')?.shadow).toBeNull();
    expect(elementStyle(start, 'g')?.shadow).toBeNull();
    expect(elementStyle(start, 'ab')).not.toHaveProperty('shadow');
    if (!style) throw new Error('no style');
    const copied = pure(start, styleSelection, {
      style,
      ids: ['b', 'ab', 'g'],
    }).doc;
    expect(copied.nodes[1]?.style?.shadow).toBe('high');
    expect(copied.groups?.[0]?.style?.shadow).toBe('high');
    expect(copied.edges[0]?.style).toBeUndefined();
    expect(validateDoc(copied).ok).toBe(true);
    const cleared = pure(copied, styleSelection, {
      style: { shadow: null },
      ids: ['a', 'g'],
    }).doc;
    expect(cleared.nodes[0]?.style).toBeUndefined();
    expect(cleared.groups?.[0]?.style).toBeUndefined();
  });

  it('is said to be left out by a Mermaid flowchart, in the words every style property gets', () => {
    const { doc: read } = coerceDoc({
      ...input('low'),
      kind: 'flowchart',
      nodes: [
        { id: 'a', group: 'g', style: { shadow: 'low' } },
        { id: 'b', style: { padding: 4 } },
      ],
    });
    const lost = toMermaid(read)
      .warnings.filter(w => w.code === 'dropped')
      .map(w => w.message);
    const said = (m: string): string =>
      m.replace(/"(shadow|padding)"/, '').replace(/\(first on .*\)/, '');
    const shadow = lost.filter(m => m.includes('"shadow"'));
    expect(shadow.length).toBeGreaterThan(0);
    expect(said(shadow[0] as string)).toBe(
      said(lost.find(m => m.includes('"padding"')) as string)
    );
  });
});
