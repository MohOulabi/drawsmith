/*
 * The map's own shapes: one card, three spines. A service has a solid
 * spine down its left edge, a store a spine of three stacked blocks, and
 * a queue a spine of short ticks, so the kind reads at a glance and in
 * every picture, since a shape is drawn by the library everywhere it
 * draws (the page, an SVG, a PNG). The spine is painted in the outline's
 * colour, so a status mark that recolours the outline recolours it too.
 *
 * The label box leaves the right of the card free for the live figure the
 * page lays over it (`card.tsx`).
 */

import {
  DEFAULT_CORNERS,
  type ShapeDefinition,
  type ShapePart,
} from '@drawsmith/core';
import { CARD } from './document';

/** Room on the right of a card for the live figure, in canvas units. */
export const FIGURE_ROOM = 70;
/** Where the words start, past the spine. */
const LABEL_START = 14;
const SPINE_X = 5;
const SPINE_W = 2.5;

function card(w: number, h: number, r: number): string {
  return [
    `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}`,
    `V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}`,
    `H${r}A${r} ${r} 0 0 1 0 ${h - r}`,
    `V${r}A${r} ${r} 0 0 1 ${r} 0Z`,
  ].join('');
}

function block(y: number, height: number): ShapePart {
  const x = SPINE_X;
  const w = SPINE_W;
  return {
    type: 'path',
    d: `M${x} ${y}h${w}v${height}h${-w}Z`,
    paint: 'solid',
  };
}

/** Blocks down the spine: `count` of them with `gap` between, filling the
 *  card's height less a margin. */
function blocks(h: number, count: number, gap: number): ShapePart[] {
  const top = 11;
  const room = h - top * 2;
  const each = (room - gap * (count - 1)) / count;
  return Array.from({ length: count }, (_, i) =>
    block(top + i * (each + gap), each)
  );
}

function cardShape(
  name: string,
  spine: (h: number) => ShapePart[]
): ShapeDefinition {
  return {
    name,
    size: { w: CARD.w, h: CARD.h },
    minSize: { w: 160, h: 48 },
    radius: true,
    flips: false,
    category: 'Atlas',
    outline: (w, h, node, c = DEFAULT_CORNERS) =>
      card(w, h, Math.min(node.style?.radius ?? c.round * 0.6, h / 2)),
    parts: (_w, h) => spine(h),
    label: (w, h) => ({
      x: LABEL_START,
      y: 0,
      w: Math.max(40, w - LABEL_START - FIGURE_ROOM),
      h,
    }),
  };
}

export const SHAPES: readonly ShapeDefinition[] = [
  cardShape('custom:service', h => blocks(h, 1, 0)),
  cardShape('custom:store', h => blocks(h, 3, 3)),
  cardShape('custom:queue', h => blocks(h, 6, 2.5)),
];
