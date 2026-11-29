import { describe, expect, it } from 'vitest';
import { BUILTIN_SHAPES } from '../../model/constants';
import type { DiagramNode } from '../../model/types';
import { MEASURER, SHAPES } from '../test-setup';
import { measure } from './measure';

/* A node whose width is fixed and whose height is free grows only in
   height as its label wraps. That must settle on a box a few lines tall
   in every shape, including those whose room across narrows as they grow
   taller (a stadium's ends, an ellipse, a circle, a diamond). */

const LONG = 'A much longer label that has to wrap onto several lines';
const WIDTHS = [100, 120, 160, 240];
const CURVED = ['stadium', 'ellipse', 'circle', 'diamond'] as const;

function sized(node: Omit<DiagramNode, 'id'>) {
  const m = measure(
    { version: 1, nodes: [{ id: 'n', ...node }], edges: [] },
    { shapes: SHAPES, measurer: MEASURER }
  );
  const size = m.sizes.nodes[0];
  const text = m.nodes[0];
  if (!size || !text) throw new Error('not measured');
  return { size, lines: text.label.lines };
}

describe('a long label at a fixed width', () => {
  for (const shape of BUILTIN_SHAPES) {
    it(`keeps a ${shape} to a sane height`, () => {
      for (const w of WIDTHS) {
        const { size } = sized({ shape, label: LONG, w });
        expect(size.w).toBe(w);
        expect(size.h).toBeLessThanOrEqual(Math.min(8 * w, 640));
      }
    });
  }

  /* At these widths every word fits in each of them, and no word is
     broken; a circle narrower than that shows what fits and cuts the rest. */
  for (const shape of CURVED) {
    it(`shows every word of a wrapped label in a ${shape}`, () => {
      for (const w of [160, 200, 240]) {
        const { size, lines } = sized({ shape, label: LONG, w });
        expect(lines.join(' ')).toBe(LONG);
        expect(lines.length).toBeLessThanOrEqual(6);
        expect(size.h).toBeLessThanOrEqual(2 * w);
      }
    });
  }

  it('gives a stadium as wide as a template step a few lines', () => {
    const { size, lines } = sized({ shape: 'stadium', label: LONG, w: 160 });
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.length).toBeLessThanOrEqual(4);
    expect(size.h).toBeLessThan(120);
  });

  it('measures the same box again from the size it gave', () => {
    for (const shape of CURVED) {
      const first = sized({ shape, label: LONG, w: 140 });
      const again = sized({ shape, label: LONG, w: 140, h: first.size.h });
      expect(again.size.h).toBe(first.size.h);
      expect(again.lines).toEqual(first.lines);
    }
  });
});
