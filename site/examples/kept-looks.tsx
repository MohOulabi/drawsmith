import type { ShapeDefinition } from '@drawsmith/core';
import { StaticDiagram } from '@drawsmith/react/server';

// A card of your own, drawn by the engine: a band across the top, tinted
// by a part at a quarter of full opacity, with a rule under it. The label
// is laid out below the band.
const BAND = 14;
const CARD: ShapeDefinition = {
  name: 'custom:card',
  size: { w: 150, h: 64 },
  standIn: 'round',
  outline: (w, h) => `M0 0H${w}V${h}H0Z`,
  parts: w => [
    {
      type: 'path',
      d: `M0 0H${w}V${BAND}H0Z`,
      paint: 'solid',
      opacity: 0.25, // [!code highlight]
    },
    { type: 'line', x1: 0, y1: BAND, x2: w, y2: BAND, opacity: 0.5 },
  ],
  label: (w, h) => ({ x: 0, y: BAND, w, h: h - BAND }),
};
// Made once, so the list is checked once.
const SHAPES = [CARD];

const doc = {
  version: 1,
  direction: 'LR',
  nodes: [
    { id: 'build', label: 'Build', shape: 'custom:card' },
    {
      id: 'test',
      label: 'Test',
      shape: 'custom:card',
      style: { color: 'teal' },
    },
    {
      id: 'ship',
      label: 'Ship',
      shape: 'custom:card',
      style: { color: 'amber' },
    },
  ],
  edges: [
    { id: 'bt', from: 'build', to: 'test' },
    { id: 'ts', from: 'test', to: 'ship' },
  ],
};

// Markup made when the page is built, with no script: the card is in the
// scene, so it is in this picture as it would be in a PNG.
export function KeptLooks() {
  return <StaticDiagram doc={doc} shapes={SHAPES} title='A build in cards' />;
}
