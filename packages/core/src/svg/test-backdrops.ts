/* Test support: a placed diagram with backdrops, at every depth the scene
   orders them by, drawn with the table measurer. Test use only. */

import type { Geometry } from '../geometry/types';
import type { DiagramDoc } from '../model/types';
import { measure } from './measure/measure';
import { renderSvg } from './render/render-svg';
import { buildScene } from './scene/build';
import { type Drawn, MEASURER, SHAPES } from './test-setup';

/**
 * Two top-level backdrops (a rectangle under everything and a circle), a
 * frame `outer` holding a backdrop of its own and a frame `inner`, nodes on
 * all of them, and edges over them: one with a label over the big
 * backdrop, one ending on it with a hollow head.
 */
export const BACKDROP_DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [
    { id: 'outer', label: 'Outer' },
    { id: 'inner', label: 'Inner', group: 'outer' },
  ],
  nodes: [
    { id: 'a', label: 'A', x: 100, y: 100, w: 100, h: 50 },
    {
      id: 'sheet',
      label: 'Sheet',
      x: 0,
      y: 0,
      w: 900,
      h: 600,
      backdrop: true,
      style: { fill: 'indigo' },
    },
    { id: 'b', label: 'B', x: 400, y: 100, w: 100, h: 50, group: 'outer' },
    {
      id: 'pad',
      label: 'Pad',
      x: 380,
      y: 80,
      w: 300,
      h: 300,
      backdrop: true,
      group: 'outer',
      shape: 'circle',
    },
    { id: 'c', label: 'C', x: 420, y: 260, w: 100, h: 50, group: 'inner' },
    {
      id: 'disc',
      label: 'Disc',
      x: 1000,
      y: 0,
      w: 200,
      h: 200,
      backdrop: true,
      shape: 'circle',
    },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b', label: 'over' },
    { id: 'cs', from: 'c', to: 'sheet', toHead: 'triangle' },
    { id: 'ca', from: 'c', to: 'a' },
  ],
};

export const BACKDROP_GEOMETRY: Geometry = {
  nodes: [
    { id: 'a', x: 100, y: 100, w: 100, h: 50 },
    { id: 'sheet', x: 0, y: 0, w: 900, h: 600 },
    { id: 'b', x: 400, y: 100, w: 100, h: 50 },
    { id: 'pad', x: 380, y: 80, w: 300, h: 300 },
    { id: 'c', x: 420, y: 260, w: 100, h: 50 },
    { id: 'disc', x: 1000, y: 0, w: 200, h: 200 },
  ],
  groups: [
    { id: 'outer', x: 360, y: 60, w: 340, h: 340 },
    { id: 'inner', x: 400, y: 240, w: 140, h: 90 },
  ],
  edges: [
    {
      id: 'ab',
      points: [
        { x: 200, y: 125 },
        { x: 400, y: 125 },
      ],
      label: { x: 270, y: 113, w: 40, h: 24 },
    },
    {
      id: 'cs',
      points: [
        { x: 470, y: 310 },
        { x: 470, y: 600 },
      ],
    },
    {
      id: 'ca',
      points: [
        { x: 420, y: 285 },
        { x: 150, y: 285 },
        { x: 150, y: 150 },
      ],
    },
  ],
  bounds: { x: 0, y: 0, w: 1200, h: 600 },
};

/** `doc` measured and drawn at `geometry`. */
export function drawPlaced(
  doc: DiagramDoc = BACKDROP_DOC,
  geometry: Geometry = BACKDROP_GEOMETRY
): Drawn {
  const measured = measure(doc, { shapes: SHAPES, measurer: MEASURER });
  const scene = buildScene(doc, measured, geometry, { shapes: SHAPES });
  return { measured, geometry, scene, svg: renderSvg(scene) };
}
