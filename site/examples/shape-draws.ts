import {
  type ShapeDefinition,
  shapeDraws,
  shapeRegistry,
} from '@drawsmith/core';

// A caption: words on a rule, with no box round them. It says so itself:
// nothing paints its outline, and it draws no icon.
export const SHAPES: readonly ShapeDefinition[] = [
  {
    name: 'custom:caption',
    size: { w: 140, h: 40 },
    outline: (w, h) => `M0 0H${w}V${h}H0Z`,
    outlinePaint: 'none',
    parts: (w, h) => [{ type: 'path', d: `M0 ${h}H${w}`, paint: 'line' }],
    icon: false,
  },
];

// What a panel asks before it offers a setting for a node of this shape.
const caption = shapeDraws(shapeRegistry(SHAPES).get('custom:caption'));

export const offered = {
  fill: caption.fill, // false: nothing is filled
  outline: caption.outline, // true: the rule is drawn in the node's colour
  radius: caption.radius, // false: no corner to round
  icon: caption.icon, // false: an icon field would do nothing
};
