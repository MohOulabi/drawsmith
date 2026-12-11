import { describe, expect, it } from 'vitest';
import { validateDoc } from '../schema/validate';
import { coerceDoc } from './coerce';

describe('a node flip in the format', () => {
  const input = (fields: Record<string, unknown>) => ({
    version: 1,
    nodes: [{ id: 'a', ...fields }],
    edges: [],
  });

  it('keeps flipX and flipY as written', () => {
    for (const fields of [
      { flipX: true },
      { flipY: true },
      { flipX: true, flipY: true },
      { flipX: false },
    ]) {
      const { doc: read, notes } = coerceDoc(input(fields));
      expect(notes).toEqual([]);
      expect(read.nodes[0]).toMatchObject(fields);
      expect(validateDoc(read).ok).toBe(true);
    }
  });

  it('drops a flag that is no boolean', () => {
    for (const v of ['yes', 1, null, {}]) {
      const { doc: read } = coerceDoc(input({ flipX: v, flipY: v }));
      expect(read.nodes[0]).not.toHaveProperty('flipX');
      expect(read.nodes[0]).not.toHaveProperty('flipY');
    }
    expect(validateDoc(input({ flipX: 1 })).ok).toBe(false);
  });

  it('reads `flipH` and `flipV` on a node as its flips, and only there', () => {
    const { doc: read } = coerceDoc(input({ flipH: true, flipV: true }));
    expect(read.nodes[0]).toMatchObject({ flipX: true, flipY: true });
    expect(read.nodes[0]).not.toHaveProperty('flipH');
    expect(read.nodes[0]).not.toHaveProperty('flipV');
    const other = coerceDoc({
      version: 1,
      nodes: [{ id: 'a' }],
      groups: [{ id: 'g', flipX: true, flipH: true }],
      edges: [{ id: 'e', from: 'a', to: 'a', flipV: true }],
    }).doc;
    expect(other.groups?.[0]).not.toHaveProperty('flipX');
    expect(other.edges[0]).not.toHaveProperty('flipY');
  });
});
