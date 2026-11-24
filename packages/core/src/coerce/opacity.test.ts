import { describe, expect, it } from 'vitest';
import { elementStyle, styleSelection } from '../commands/style';
import { doc, pure } from '../commands/test-commands';
import { toMermaid } from '../mermaid/write/to-mermaid';
import { validateDoc } from '../schema/validate';
import { coerceDoc } from './coerce';

describe('style.opacity in the format', () => {
  const input = (opacity: unknown) => ({
    version: 1,
    groups: [{ id: 'g', style: { opacity } }],
    nodes: [{ id: 'a', group: 'g', style: { opacity } }],
    edges: [{ id: 'aa', from: 'a', to: 'a', style: { opacity } }],
  });

  it('is kept from 0 to 1, both ends included', () => {
    for (const opacity of [0, 0.4, 1]) {
      const { doc: read, notes } = coerceDoc(input(opacity));
      expect(notes).toEqual([]);
      expect(read.nodes[0]?.style?.opacity).toBe(opacity);
      expect(read.edges[0]?.style?.opacity).toBe(opacity);
      expect(read.groups?.[0]?.style?.opacity).toBe(opacity);
      expect(validateDoc(read).ok).toBe(true);
    }
  });

  it('is dropped when it is no share of the whole', () => {
    for (const opacity of [-0.1, 1.5, 'half', true, Number.NaN]) {
      const { doc: read } = coerceDoc(input(opacity));
      expect(read.nodes[0]?.style?.opacity).toBeUndefined();
      expect(read.edges[0]?.style?.opacity).toBeUndefined();
      expect(read.groups?.[0]?.style?.opacity).toBeUndefined();
      expect(validateDoc(input(opacity)).ok).toBe(false);
    }
  });

  it('is part of the look a style command reads, writes and clears', () => {
    const start = doc({
      groups: [{ id: 'g' }],
      nodes: [
        { id: 'a', style: { opacity: 0.4 } },
        { id: 'b', group: 'g' },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    });
    const style = elementStyle(start, 'a');
    expect(style?.opacity).toBe(0.4);
    if (!style) throw new Error('no style');
    const copied = pure(start, styleSelection, {
      style,
      ids: ['b', 'ab', 'g'],
    }).doc;
    expect(copied.nodes[1]?.style?.opacity).toBe(0.4);
    expect(copied.edges[0]?.style?.opacity).toBe(0.4);
    expect(copied.groups?.[0]?.style?.opacity).toBe(0.4);
    const cleared = pure(copied, styleSelection, {
      style: { opacity: null },
      ids: ['a', 'ab'],
    }).doc;
    expect(cleared.nodes[0]?.style).toBeUndefined();
    expect(cleared.edges[0]?.style).toBeUndefined();
  });

  it('is said to be left out by a Mermaid flowchart, in the words every style property gets', () => {
    const { doc: read } = coerceDoc({
      ...input(0.4),
      kind: 'flowchart',
      nodes: [
        { id: 'a', group: 'g', style: { opacity: 0.4 } },
        { id: 'b', style: { padding: 4 } },
      ],
    });
    const out = toMermaid(read);
    const lost = out.warnings
      .filter(w => w.code === 'dropped')
      .map(w => w.message);
    // Said once for the three elements, in the words padding gets.
    const said = (m: string): string =>
      m.replace(/"(opacity|padding)"/, '').replace(/\(first on .*\)/, '');
    expect(lost.filter(m => m.includes('"opacity"'))).toHaveLength(1);
    expect(
      new Set(lost.filter(m => /"(opacity|padding)"/.test(m)).map(said)).size
    ).toBe(1);
    expect(out.text).not.toContain('opacity');
  });
});
