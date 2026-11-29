import { describe, expect, it } from 'vitest';
import { normalAngle } from '../geometry/angle';
import { validateDoc } from '../schema/validate';
import { coerceDoc } from './coerce';

describe('a node angle in the format', () => {
  const input = (angle: unknown, key = 'angle') => ({
    version: 1,
    nodes: [{ id: 'a', [key]: angle }],
    edges: [],
  });

  it('is kept as written from 0 up to but not 360', () => {
    for (const angle of [0, 0.5, 30, 90, 359.99]) {
      const { doc: read, notes } = coerceDoc(input(angle));
      expect(notes).toEqual([]);
      expect(read.nodes[0]?.angle).toBe(angle);
      expect(validateDoc(read).ok).toBe(true);
    }
  });

  it('brings other angles into range, to 0.01, with a note', () => {
    for (const [given, read] of [
      [-90, 270],
      [450, 90],
      [-0.004, undefined],
      [360, undefined],
      [-720, undefined],
      [725.126, 5.13],
    ] as const) {
      const out = coerceDoc(input(given));
      expect(out.doc.nodes[0]?.angle, `${given}`).toBe(read);
      expect(out.notes.map(n => n.code)).toEqual(['converted']);
      expect(validateDoc(out.doc).ok).toBe(true);
      expect(validateDoc(input(given)).ok).toBe(false);
    }
  });

  it('brings an angle into range as geometry does', () => {
    for (let v = -1000; v <= 1000; v += 0.37) {
      const read = coerceDoc(input(v)).doc.nodes[0]?.angle;
      const want = v >= 0 && v < 360 ? v : normalAngle(v);
      expect(read ?? 0, `${v}`).toBe(want);
    }
  });

  it('drops what is no angle', () => {
    for (const angle of ['a lot', true, Number.NaN, 40_000, -40_000]) {
      const { doc: read } = coerceDoc(input(angle));
      expect(read.nodes[0]?.angle).toBeUndefined();
    }
  });

  it('reads `rotation` and `rotate` on a node as its angle, and only there', () => {
    for (const key of ['rotation', 'rotate']) {
      const { doc: read } = coerceDoc(input(45, key));
      expect(read.nodes[0]?.angle).toBe(45);
      expect(Object.hasOwn(read.nodes[0] ?? {}, key)).toBe(false);
    }
    const { doc: read } = coerceDoc({
      version: 1,
      nodes: [{ id: 'a' }],
      groups: [{ id: 'g', rotation: 45 }],
      edges: [{ id: 'e', from: 'a', to: 'a', rotate: 45 }],
    });
    expect(read.groups?.[0]).not.toHaveProperty('angle');
    expect(read.edges[0]).not.toHaveProperty('angle');
  });
});
