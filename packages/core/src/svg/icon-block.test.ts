/**
 * An icon and its label are one block: the glyph above the words or beside
 * them with a fixed gap, placed in the node by its two alignments, in
 * wide, tall and fitted nodes, for words read either way, and inside
 * shapes whose outline leaves less room.
 */
import { describe, expect, it } from 'vitest';
import { ALIGNS, ICON_PLACES, VALIGNS } from '../model/constants';
import type { DiagramNode, IconPlace } from '../model/types';
import { DEFAULT_THEME } from '../theme/theme';
import type { IconGlyph } from './icons';
import { contentBox, nodePadding } from './measure/fit';
import type { SceneElement } from './scene/types';
import { testSet } from './test-icons';
import { drawDoc, SHAPES } from './test-setup';

/** A square that fills its view box, so the first point written is the
 *  glyph's top left corner. */
const SQUARE: IconGlyph = {
  viewBox: [0, 0, 24, 24],
  paths: [{ d: 'M0 0H24V24H0Z', paint: 'fill' }],
};
const ICONS = testSet({ square: SQUARE });
const GAP = DEFAULT_THEME.node.iconGap;
const SIZE = DEFAULT_THEME.node.iconSize;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function flat(elements: readonly SceneElement[]): SceneElement[] {
  return elements.flatMap(el =>
    el.type === 'g' ? [el, ...flat(el.children)] : [el]
  );
}

/** Where a node's box, glyph and words were drawn. */
function drawn(node: Omit<DiagramNode, 'id'>): {
  box: Rect;
  icon: Rect;
  words: Rect | undefined;
} {
  const { scene, geometry, measured } = drawDoc(
    { version: 1, nodes: [{ id: 'n', ...node }], edges: [] },
    { icons: ICONS }
  );
  const box = geometry.nodes[0] as Rect;
  const text = measured.nodes[0];
  const item = scene.items.find(i => i.kind === 'node');
  const all = flat(item?.elements ?? []);
  const glyph = all.find(
    el =>
      el.type === 'path' &&
      el.fill !== 'none' &&
      /^M[\d.-]+[ ,]/.test(el.d) &&
      all.some(
        g =>
          g.type === 'g' &&
          g.children.includes(el) &&
          g.className === 'drawsmith-icon'
      )
  );
  if (glyph?.type !== 'path' || !text?.icon) throw new Error('no glyph drawn');
  const [gx, gy] = glyph.d
    .slice(1)
    .split(/[ ,A-Za-z]/)
    .map(Number) as [number, number];
  const size = text.icon.size;
  const lines = all.filter(el => el.type === 'text');
  let words: Rect | undefined;
  const first = lines[0];
  if (first?.type === 'text') {
    const label = text.label;
    const anchor = first.textAnchor ?? 'start';
    /* `start` is the left of words read from the left, and the right of
       the others. */
    const leftEnd = anchor === (label.rtl ? 'end' : 'start');
    const x =
      anchor === 'middle'
        ? first.x - label.w / 2
        : leftEnd
          ? first.x
          : first.x - label.w;
    words = { x, y: first.y - label.baseline, w: label.w, h: label.h };
  }
  return { box, icon: { x: gx, y: gy, w: size, h: size }, words };
}

function around(a: Rect, b: Rect | undefined): Rect {
  if (!b) return a;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  };
}

/** The room a plain box leaves its content: its label box less the
 *  theme's padding. */
function room(box: Rect): Rect {
  const def = SHAPES.get('rect');
  const c = contentBox(
    def,
    { id: 'n' },
    box.w,
    box.h,
    nodePadding(def, undefined, DEFAULT_THEME.node.padding)
  );
  return { x: box.x + c.x, y: box.y + c.y, w: c.w, h: c.h };
}
const SIZES = {
  fitted: {},
  wide: { w: 320, h: 90 },
  tall: { w: 130, h: 260 },
} as const;

describe('an icon and its label as one block', () => {
  for (const [kind, size] of Object.entries(SIZES))
    for (const place of ICON_PLACES)
      for (const align of ALIGNS)
        for (const valign of VALIGNS)
          it(`${kind} node, icon ${place}, ${align} and ${valign}`, () => {
            const { box, icon, words } = drawn({
              label: 'Cart',
              icon: 'square',
              ...size,
              style: { align, valign, iconPlace: place },
            });
            if (!words) throw new Error('no words drawn');
            const block = around(icon, words);
            const inner = room(box);
            // The gap between the two is the theme's, whatever the size.
            if (place === 'above') {
              expect(words.y - (icon.y + icon.h)).toBeCloseTo(GAP, 1);
            } else if (place === 'before') {
              expect(words.x - (icon.x + icon.w)).toBeCloseTo(GAP, 1);
              expect(icon.y + icon.h / 2).toBeCloseTo(words.y + words.h / 2, 1);
            } else {
              expect(icon.x - (words.x + words.w)).toBeCloseTo(GAP, 1);
            }
            // The block stands where the two alignments say.
            if (align === 'left') expect(block.x).toBeCloseTo(inner.x, 1);
            else if (align === 'right')
              expect(block.x + block.w).toBeCloseTo(inner.x + inner.w, 1);
            else
              expect(block.x + block.w / 2).toBeCloseTo(box.x + box.w / 2, 1);
            if (valign === 'top') expect(block.y).toBeCloseTo(inner.y, 1);
            else if (valign === 'bottom')
              expect(block.y + block.h).toBeCloseTo(inner.y + inner.h, 1);
            else
              expect(block.y + block.h / 2).toBeCloseTo(box.y + box.h / 2, 1);
            // And inside the node.
            expect(block.x).toBeGreaterThanOrEqual(box.x - 0.01);
            expect(block.y).toBeGreaterThanOrEqual(box.y - 0.01);
            expect(block.x + block.w).toBeLessThanOrEqual(box.x + box.w + 0.01);
            expect(block.y + block.h).toBeLessThanOrEqual(box.y + box.h + 0.01);
          });

  it('is centred both ways by default, in a node of any size', () => {
    for (const size of Object.values(SIZES)) {
      const { box, icon, words } = drawn({
        label: 'Cart',
        icon: 'square',
        ...size,
      });
      const block = around(icon, words);
      expect(block.x + block.w / 2).toBeCloseTo(box.x + box.w / 2, 1);
      expect(block.y + block.h / 2).toBeCloseTo(box.y + box.h / 2, 1);
      expect(icon.y).toBeLessThan(words?.y ?? 0);
    }
  });

  it('puts an icon before words read from the right on their right', () => {
    const place = (iconPlace: IconPlace) =>
      drawn({
        label: 'السلة',
        icon: 'square',
        w: 260,
        h: 80,
        style: { iconPlace },
      });
    const before = place('before');
    const after = place('after');
    expect(before.icon.x).toBeGreaterThan(
      (before.words?.x ?? 0) + (before.words?.w ?? 0)
    );
    expect(after.icon.x + after.icon.w).toBeLessThan(after.words?.x ?? 0);
    for (const { box, icon, words } of [before, after]) {
      const block = around(icon, words);
      expect(block.x + block.w / 2).toBeCloseTo(box.x + box.w / 2, 1);
    }
  });

  it('is the icon alone, centred, when the node has no label', () => {
    for (const iconPlace of ICON_PLACES) {
      const { box, icon, words } = drawn({
        icon: 'square',
        w: 200,
        h: 120,
        style: { iconPlace },
      });
      expect(words).toBeUndefined();
      expect(icon.x + icon.w / 2).toBeCloseTo(box.x + box.w / 2, 1);
      expect(icon.y + icon.h / 2).toBeCloseTo(box.y + box.h / 2, 1);
    }
    // Fitted to it, the node is no smaller than the icon and its padding.
    const { box, icon } = drawn({ icon: 'square' });
    expect(room(box).w).toBeGreaterThanOrEqual(icon.w - 0.01);
    expect(room(box).h).toBeGreaterThanOrEqual(icon.h - 0.01);
  });

  it('keeps the block inside shapes whose outline leaves less room', () => {
    for (const shape of ['diamond', 'ellipse', 'cylinder', 'hexagon'] as const)
      for (const place of ICON_PLACES)
        for (const size of Object.values(SIZES)) {
          const { box, icon, words } = drawn({
            label: 'Orders',
            icon: 'square',
            shape,
            ...size,
            style: { iconPlace: place },
          });
          const block = around(icon, words);
          const where = `${shape} ${place} ${JSON.stringify(size)}`;
          expect(block.x, where).toBeGreaterThanOrEqual(box.x - 0.01);
          expect(block.y, where).toBeGreaterThanOrEqual(box.y - 0.01);
          expect(block.x + block.w, where).toBeLessThanOrEqual(
            box.x + box.w + 0.01
          );
          expect(block.y + block.h, where).toBeLessThanOrEqual(
            box.y + box.h + 0.01
          );
          expect(block.x + block.w / 2, where).toBeCloseTo(
            box.x + box.w / 2,
            1
          );
          // A curved or slanted outline centres the block up and down too.
          if (shape === 'diamond' || shape === 'ellipse')
            expect(block.y + block.h / 2, where).toBeCloseTo(
              box.y + box.h / 2,
              1
            );
        }
  });

  it('takes its size and its gap from the node when it says', () => {
    const { icon, words } = drawn({
      label: 'Cart',
      icon: 'square',
      style: { iconSize: 44, iconGap: 14 },
    });
    expect(icon.w).toBe(44);
    expect((words?.y ?? 0) - (icon.y + icon.h)).toBeCloseTo(14, 1);
    expect(SIZE).not.toBe(44);
  });

  it('wraps the words in the room the icon leaves beside it', () => {
    const { box, icon, words } = drawn({
      label: 'A longer label that has to wrap beside its icon',
      icon: 'square',
      w: 180,
      style: { iconPlace: 'before' },
    });
    const block = around(icon, words);
    expect(block.w).toBeLessThanOrEqual(room(box).w + 0.01);
    expect(words?.h ?? 0).toBeGreaterThan(20);
  });
});
