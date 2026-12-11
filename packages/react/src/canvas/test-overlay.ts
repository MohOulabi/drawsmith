/* Overlays for tests: one holding something of everything the canvas
   draws over a diagram, and one with a refused connection. */

import { EMPTY_OVERLAY, type Overlay } from '@drawsmith/dom/edit';

const BOX = { x: 10, y: 20, w: 120, h: 60 };

/** Something of everything the overlay draws. */
export const EVERYTHING: Overlay = {
  ...EMPTY_OVERLAY,
  zoom: 2,
  selection: [
    { type: 'node', id: 'a', box: BOX, angle: 30 },
    {
      type: 'edge',
      id: 'ab',
      points: [
        { x: 0, y: 0 },
        { x: 0, y: 50 },
      ],
    },
  ],
  hover: { type: 'node', id: 'b', box: { x: 300, y: 20, w: 80, h: 40 } },
  entered: { type: 'group', id: 'g', box: { x: 0, y: 0, w: 400, h: 200 } },
  focus: { type: 'node', id: 'a', box: BOX },
  row: {
    id: 'a',
    compartment: 0,
    row: 1,
    column: 1,
    box: { x: 10, y: 40, w: 120, h: 18 },
    cell: { x: 60, y: 40, w: 60, h: 18 },
    node: BOX,
    angle: 30,
  },
  drop: { type: 'group', id: 'f', box: { x: 200, y: 0, w: 200, h: 200 } },
  regions: [
    {
      id: 'r1',
      box: { x: 500, y: 0, w: 200, h: 100 },
      chip: { x: 500, y: -14, w: 40, h: 10 },
      words: 'Mind map',
      rtl: false,
      selected: false,
    },
    {
      id: 'r2',
      box: { x: 800, y: 0, w: 200, h: 100 },
      chip: { x: 800, y: -14, w: 10, h: 10 },
      words: null,
      rtl: false,
      selected: true,
    },
  ],
  marquee: { x: 5, y: 5, w: 50, h: 40 },
  guides: [
    {
      type: 'align',
      axis: 'x',
      side: 'start',
      at: 10,
      from: 0,
      to: 200,
      boxes: [],
    },
  ],
  handles: [
    { handle: 'nw', x: 10, y: 20, angle: 30 },
    { handle: 'se', x: 130, y: 80 },
  ],
  resizeBox: { x: 0, y: 0, w: 300, h: 100 },
  rotate: {
    id: 'a',
    x: 150,
    y: 0,
    corner: { x: 130, y: 20 },
    angle: 30,
    cx: 70,
    cy: 50,
  },
  connect: {
    ports: [
      { id: 'a', port: 'top', x: 70, y: 0, active: false, hovered: false },
      { id: 'a', port: 'right', x: 150, y: 50, active: false, hovered: true },
      { id: 'b', port: 'left', x: 280, y: 40, active: true, hovered: false },
    ],
    ends: [
      {
        end: 'from',
        x: 0,
        y: 0,
        setting: 'automatic',
        side: null,
        along: null,
      },
      {
        end: 'to',
        x: 0,
        y: 50,
        setting: 'fixed',
        side: 'top',
        along: { x: 1, y: 0 },
      },
    ],
    preview: [
      { x: 150, y: 50 },
      { x: 280, y: 40 },
    ],
    target: { x: 300, y: 20, w: 80, h: 40 },
    side: { a: { x: 300, y: 20 }, b: { x: 300, y: 60 } },
    head: true,
    refused: null,
    slide: {
      side: 'left',
      line: [
        { x: 300, y: 20 },
        { x: 300, y: 60 },
      ],
      ticks: [{ x: 300, y: 40, along: { x: 0, y: 1 }, active: true }],
    },
    merge: { x: 280, y: 40, count: 2, merges: true, text: 'Merges' },
    moved: [
      [
        { x: 1, y: 1 },
        { x: 2, y: 2 },
      ],
    ],
  },
  ghost: { box: { x: 0, y: 300, w: 100, h: 50 }, d: 'M0 0H100V50H0Z' },
  insert: { from: { x: 0, y: 400 }, to: { x: 50, y: 400 } },
  stop: { from: { x: 0, y: 420 }, to: { x: 50, y: 420 } },
  bends: [
    { index: 1, middle: false, x: 0, y: 25, set: true },
    { index: 0, middle: true, x: 0, y: 12, set: false },
  ],
  labelPlace: {
    id: 'ab',
    box: { x: 10, y: 20, w: 40, h: 16 },
    auto: { x: 20, y: 30, w: 40, h: 16 },
    onAuto: false,
  },
  hint: { x: 5, y: 5, text: 'On the right side', back: 'Double click' },
  hold: { x: 60, y: 60 },
  touch: false,
};

/** The same with a node `canConnect` refuses under the line. */
export const REFUSED: Overlay = {
  ...EMPTY_OVERLAY,
  connect: {
    ports: [],
    ends: [],
    preview: [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
    ],
    target: null,
    side: null,
    head: true,
    refused: { id: 'c', box: BOX, reason: 'Not here' },
    slide: null,
    merge: { x: 40, y: 0, count: 1, merges: false, text: 'Ends here' },
  },
};
