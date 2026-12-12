import { describe, expect, it } from 'vitest';
import { elementStyle, styleSelection } from '../commands/style';
import { doc, pure } from '../commands/test-commands';
import { validateDoc } from '../schema/validate';
import { coerceDoc } from './coerce';
import { asReader } from './test-reader';

describe('gradient in the format', () => {
  const input = (gradient: unknown, gradientDirection?: unknown) => ({
    version: 1,
    groups: [{ id: 'g', style: { gradient, gradientDirection } }],
    nodes: [
      {
        id: 'a',
        group: 'g',
        style: { fill: 'sky', gradient, gradientDirection },
      },
    ],
    edges: [],
  });

  it("is kept on a node's and a frame's style with its direction", () => {
    for (const gradient of ['violet', '#1e293b', '#1e293b80'])
      for (const gradientDirection of ['bottom', 'right', 'top', 'left']) {
        const { doc: read, notes } = coerceDoc(
          input(gradient, gradientDirection)
        );
        expect(notes).toEqual([]);
        expect(read.nodes[0]?.style).toEqual({
          fill: 'sky',
          gradient,
          gradientDirection,
        });
        expect(read.groups?.[0]?.style).toEqual({
          gradient,
          gradientDirection,
        });
        expect(validateDoc(read).ok).toBe(true);
      }
  });

  it('drops a colour or a direction it cannot read, as every such value is dropped', () => {
    const { doc: read, notes } = coerceDoc(input(12, 'diagonal'));
    expect(read.nodes[0]?.style).toEqual({ fill: 'sky' });
    expect(notes.length).toBeGreaterThan(0);
    expect(validateDoc(input(12)).ok).toBe(false);
    expect(validateDoc(input('violet', 'diagonal')).ok).toBe(false);
  });

  it("is not a field of a line's style", () => {
    expect(
      validateDoc({
        version: 1,
        nodes: [{ id: 'a' }],
        edges: [{ id: 'aa', from: 'a', to: 'a', style: { gradient: 'amber' } }],
      }).ok
    ).toBe(false);
  });

  it('is kept by an older release and lifted back by this one', () => {
    const kept = asReader(
      {
        forget: [
          'node.style.gradient',
          'node.style.gradientDirection',
          'group.style.gradient',
          'group.style.gradientDirection',
        ],
      },
      () => coerceDoc(input('violet', 'right'))
    );
    expect(kept.doc.nodes[0]?.style).toEqual({ fill: 'sky' });
    const { doc: read, notes } = coerceDoc(kept.doc);
    expect(read.nodes[0]?.style).toEqual({
      fill: 'sky',
      gradient: 'violet',
      gradientDirection: 'right',
    });
    expect(read.nodes[0]?.meta).toBeUndefined();
    expect(read.groups?.[0]?.style).toEqual({
      gradient: 'violet',
      gradientDirection: 'right',
    });
    expect(notes.map(n => n.code)).toContain('lifted-kept-value');
  });

  it('is set, read and cleared by the style commands, on nodes and frames only', () => {
    const before = doc({
      groups: [{ id: 'g' }],
      nodes: [{ id: 'a', group: 'g' }, { id: 'b' }],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    });
    const r = pure(before, styleSelection, {
      ids: ['a', 'g', 'ab'],
      style: { gradient: 'violet', gradientDirection: 'left' },
    });
    const want = { gradient: 'violet', gradientDirection: 'left' };
    expect(r.doc.nodes[0]?.style).toEqual(want);
    expect(r.doc.groups?.[0]?.style).toEqual(want);
    expect(r.doc.edges[0]?.style).toBeUndefined();
    expect(elementStyle(r.doc, 'a')).toMatchObject(want);
    const back = pure(r.doc, styleSelection, {
      ids: ['a', 'g'],
      style: { gradient: null, gradientDirection: null },
    });
    expect(back.doc.nodes[0]?.style).toBeUndefined();
    expect(back.doc.groups?.[0]?.style).toBeUndefined();
  });
});
