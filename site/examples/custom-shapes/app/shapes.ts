import type { ShapeDefinition } from '@drawsmith/core';

export const SHAPES: readonly ShapeDefinition[] = [
  {
    name: 'custom:gate', // [!note Your own shapes are always named custom: and a word of yours.]
    size: { w: 150, h: 72 },
    // [!mark outline] [!note Path data for a box w wide and h high. Lines end on it and clicks hit it.]
    outline: (w, h) => `M14 0H${w}V${h}H14L0 ${h / 2}Z`,
    // [!mark parts:3]
    parts: (_w, h) => [
      { type: 'line', x1: 26, y1: 8, x2: 26, y2: h - 8, opacity: 0.5 },
    ],
    // [!mark label]
    label: (w, h) => ({ x: 26, y: 0, w: w - 26, h }),
    // [!mark ports:5] [!note From 0 to 1 across and down, with the way a line leaves.]
    ports: [
      { name: 'in', x: 0, y: 0.5, dir: 'left' },
      { name: 'now', x: 1, y: 0.3, dir: 'right' },
      { name: 'later', x: 1, y: 0.7, dir: 'right' },
    ],
    // [!mark stand-in] [!note What Mermaid and other formats with fixed shapes write it as.]
    standIn: 'diamond',
  },
];
