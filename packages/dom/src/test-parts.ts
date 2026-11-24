/* A host's own shape and layout for tests: a hexagon, and a layout that
   puts every node in one column, 150 apart. The same two are used at each
   entry point that draws, in each package's tests. Test use only. */

import type {
  DiagramDoc,
  LayoutEngine,
  ShapeDefinition,
} from '@drawsmith/core';

export const HEX: ShapeDefinition = {
  name: 'custom:hex',
  size: { w: 120, h: 60 },
  outline: (w, h) =>
    `M10,0 H${w - 10} L${w},${h / 2} L${w - 10},${h} H10 L0,${h / 2} Z`,
};

/** How `HEX` is drawn at its own size. */
export const HEX_PATH = 'M10,0 H110 L120,30 L110,60 H10 L0,30 Z';

export const COLUMN: LayoutEngine = {
  name: 'custom:column',
  run: async d => ({
    doc: { ...d, nodes: d.nodes.map((n, i) => ({ ...n, x: 0, y: i * 150 })) },
  }),
};

export const PARTS_DOC: DiagramDoc = {
  version: 1,
  layout: 'custom:column',
  nodes: [
    { id: 'a', shape: 'custom:hex', label: 'A' },
    { id: 'b', label: 'B' },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

/** Where `COLUMN` puts the nodes of `PARTS_DOC`. */
export const COLUMN_PLACES: [string, number, number][] = [
  ['a', 0, 0],
  ['b', 0, 150],
];
