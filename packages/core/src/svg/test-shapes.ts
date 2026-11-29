/**
 * Shapes of a host's own for tests, by the name a sample asks for them
 * with, so a sample stays plain JSON. Test and script use only.
 */
import type { ShapeDefinition } from '../shapes/types';

/** How tall the card's band is. */
const BAND = 18;

/**
 * A card with a tinted band across its top and a rule under the band,
 * each part at an opacity of its own. The label is laid out below the
 * band. It has no text part: one is drawn in the outline's colour, which
 * on the default fill is under the contrast the drawing check asks of
 * text.
 */
export const FIXTURE_CARD: ShapeDefinition = {
  name: 'custom:fixture-card',
  size: { w: 150, h: 72 },
  standIn: 'round',
  outline: (w, h) => `M0,0 H${w} V${h} H0 Z`,
  parts: w => [
    {
      type: 'path',
      d: `M0,0 H${w} V${BAND} H0 Z`,
      paint: 'solid',
      opacity: 0.25,
    },
    { type: 'line', x1: 0, y1: BAND, x2: w, y2: BAND, opacity: 0.5 },
  ],
  label: (w, h) => ({ x: 0, y: BAND, w, h: h - BAND }),
};

/**
 * A plain box with one named port, `plug`, in the middle of its right
 * side, leaving to the right: what a line naming the port meets when the
 * box is turned.
 */
export const FIXTURE_PLUG: ShapeDefinition = {
  name: 'custom:fixture-plug',
  size: { w: 120, h: 56 },
  standIn: 'rect',
  outline: (w, h) => `M0,0 H${w} V${h} H0 Z`,
  ports: [{ name: 'plug', x: 1, y: 0.5, dir: 'right' }],
};

/** The shape lists by name. */
export const TEST_SHAPE_SETS: Record<string, readonly ShapeDefinition[]> = {
  card: [FIXTURE_CARD, FIXTURE_PLUG],
};
