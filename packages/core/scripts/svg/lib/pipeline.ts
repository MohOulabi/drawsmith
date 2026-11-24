// The whole drawing pipeline for the SVG scripts, with the grid stand-in for
// layout (or sequence, radial or tree layout, which are pure and synchronous): measure,
// place, build the scene, write the string. Pure: it is
// bundled once and run unchanged in Node and Bun by the determinism check.

import { finish } from '../../../src/layout/finish.ts';
import { prepare } from '../../../src/layout/graph.ts';
import { layoutRadial } from '../../../src/layout/radial/layout-radial.ts';
import { placeTree } from '../../../src/layout/tree/layout-tree.ts';
import type { DiagramDoc } from '../../../src/model/types.ts';
import { shapeRegistry } from '../../../src/shapes/registry.ts';
import { measure } from '../../../src/svg/measure/measure.ts';
import {
  type RenderSvgOptions,
  renderSvg,
} from '../../../src/svg/render/render-svg.ts';
import { buildScene } from '../../../src/svg/scene/build.ts';
import type { Scene } from '../../../src/svg/scene/types.ts';
import { gridLayout } from '../../../src/svg/test-grid.ts';
import { sequenceGeometry } from '../../../src/svg/test-sequence.ts';
import { TEST_SHAPE_SETS } from '../../../src/svg/test-shapes.ts';
import { DEFAULT_FACES } from '../../../src/text/faces/default.ts';
import { createTableMeasurer } from '../../../src/text/measure.ts';
import { iconSetNamed } from './icon-sets.ts';

export interface Input {
  name: string;
  doc: DiagramDoc;
  columns?: number;
  /** Laid out as a sequence diagram rather than on the grid. */
  sequence?: boolean;
  /** Laid out round its root, as `layoutDoc` lays out a mind map. */
  radial?: boolean;
  /** Laid out as a tree, as `layoutDoc` lays out a tree document, with
   *  only the tree's own edges drawn (the rest are routed, which is
   *  checked elsewhere). */
  tree?: boolean;
  /** The icon set to draw with, by name (see `icon-sets.ts`). Absent:
   *  none. */
  icons?: string;
  /** The host's shapes to draw with, by name (see `TEST_SHAPE_SETS`).
   *  Absent: the built-ins alone. */
  shapes?: string;
}

const measurer = createTableMeasurer(DEFAULT_FACES);

/** One document drawn as an SVG string. */
export function draw(input: Input, options: RenderSvgOptions = {}): string {
  return renderSvg(sceneFor(input), options);
}

/** The scene of one document, placed as `draw` places it. */
export function sceneFor(input: Input): Scene {
  const shapes = shapeRegistry(
    input.shapes === undefined ? undefined : TEST_SHAPE_SETS[input.shapes]
  );
  const measured = measure(input.doc, {
    shapes,
    measurer,
    icons: iconSetNamed(input.icons),
  });
  const geometry = input.sequence
    ? sequenceGeometry(input.doc, measured.sizes, shapes)
    : input.radial
      ? finish(
          layoutRadial(
            input.doc,
            prepare(input.doc, measured.sizes, shapes, []),
            shapes,
            []
          )
        )
      : input.tree
        ? finish(
            placeTree(
              input.doc,
              prepare(input.doc, measured.sizes, shapes, []),
              shapes,
              []
            )
          )
        : gridLayout(input.doc, measured.sizes, { columns: input.columns });
  return buildScene(input.doc, measured, geometry, { shapes });
}

/** FNV-1a over UTF-16 code units. */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

export interface DeterminismResult {
  documents: number;
  bytes: number;
  /** Over every SVG, in order. */
  hash: string;
  /** One hash per document, to find the one that differs. */
  perDoc: string[];
}

/** Draws every input in light, dark and auto, and hashes the bytes. */
export function runDeterminism(inputs: Input[]): DeterminismResult {
  const perDoc: string[] = [];
  let all = '';
  let bytes = 0;
  for (const input of inputs) {
    let one = '';
    for (const colors of ['light', 'dark', 'system'] as const)
      one += draw(input, { colors });
    perDoc.push(hash(one));
    all += one;
    bytes += one.length;
  }
  return { documents: inputs.length, bytes, hash: hash(all), perDoc };
}
