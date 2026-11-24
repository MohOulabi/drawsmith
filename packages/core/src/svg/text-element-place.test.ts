/**
 * A text element that was given a size keeps it, and its words are placed
 * in that room by both alignments.
 */
import { describe, expect, it } from 'vitest';
import { ALIGNS, VALIGNS } from '../model/constants';
import type { NodeStyle } from '../model/types';
import { contentBox, nodePadding } from './measure/fit';
import { drawDoc, SHAPES } from './test-setup';

function drawn(style: NodeStyle | undefined) {
  const { scene, geometry, measured } = drawDoc({
    version: 1,
    nodes: [
      {
        id: 't',
        shape: 'text',
        label: 'asd',
        w: 240,
        h: 160,
        ...(style ? { style } : {}),
      },
    ],
    edges: [],
  });
  const box = geometry.nodes[0];
  const label = measured.nodes[0]?.label;
  const line = scene.items
    .find(i => i.kind === 'node')
    ?.elements.find(el => el.type === 'text');
  if (!box || !label || line?.type !== 'text') throw new Error('not drawn');
  const def = SHAPES.get('text');
  const c = contentBox(
    def,
    { id: 't' },
    box.w,
    box.h,
    nodePadding(def, undefined, 8)
  );
  const anchor = line.textAnchor ?? 'start';
  const left =
    anchor === 'middle'
      ? line.x - label.w / 2
      : anchor === 'start'
        ? line.x
        : line.x - label.w;
  return {
    box,
    room: { x: box.x + c.x, y: box.y + c.y, w: c.w, h: c.h },
    words: { x: left, y: line.y - label.baseline, w: label.w, h: label.h },
  };
}

describe('a text element given a size', () => {
  it('keeps the size', () => {
    const { box } = drawn(undefined);
    expect([box.w, box.h]).toEqual([240, 160]);
    for (const align of ALIGNS)
      for (const valign of VALIGNS) {
        const again = drawn({ align, valign }).box;
        expect([again.w, again.h]).toEqual([240, 160]);
      }
  });

  it('starts its words at the top and on their reading side by default', () => {
    const { room, words } = drawn(undefined);
    expect(words.x).toBeCloseTo(room.x, 1);
    expect(words.y).toBeCloseTo(room.y, 1);
  });

  for (const align of ALIGNS)
    for (const valign of VALIGNS)
      it(`places its words ${align} and ${valign}`, () => {
        const { room, words } = drawn({ align, valign });
        if (align === 'left') expect(words.x).toBeCloseTo(room.x, 1);
        else if (align === 'right')
          expect(words.x + words.w).toBeCloseTo(room.x + room.w, 1);
        else expect(words.x + words.w / 2).toBeCloseTo(room.x + room.w / 2, 1);
        if (valign === 'top') expect(words.y).toBeCloseTo(room.y, 1);
        else if (valign === 'bottom')
          expect(words.y + words.h).toBeCloseTo(room.y + room.h, 1);
        else expect(words.y + words.h / 2).toBeCloseTo(room.y + room.h / 2, 1);
      });
});
