// The small diagrams whose pixels the tests hold, never part of an entry:
// each drawn by the server entry, decoded and hashed. The hashes are
// recorded per platform in __golden__/pixels.json by
// scripts/pixel-hashes.ts.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ShapeDefinition } from '@drawsmith/core';
import { renderDiagram } from '@drawsmith/core/render';
import {
  dashes,
  gradients,
  hostShapes,
  labelFills,
  lineJumps,
  richText,
  rotated,
  sceneWords,
  sequenceFree,
} from '../../../core/src/svg/test-docs';
import { TEST_SHAPE_SETS } from '../../../core/src/svg/test-shapes';
import { type NodePngOptions, renderPng } from './index';
import { decodePng } from './test-png';

/** One diagram drawn one way. */
export interface PixelCase {
  name: string;
  /** Mermaid text, or a document as JSON text. */
  source: string;
  options: NodePngOptions;
  /** The host's shapes it is drawn with. Absent: the built-ins alone. */
  shapes?: readonly ShapeDefinition[];
}

const FLOW = 'flowchart LR\n  A[Start] --> B{Ready?}\n  B -->|yes| C[Ship]';

export const PIXEL_CASES: readonly PixelCase[] = [
  { name: 'flowchart, light, 1x', source: FLOW, options: {} },
  {
    name: 'flowchart, dark, 2x, transparent',
    source: FLOW,
    options: { scale: 2, colors: 'dark', background: false },
  },
  {
    name: 'sequence with Arabic, light, 2x',
    source: 'sequenceDiagram\n  Alice->>Bob: Hello\n  Bob-->>Alice: مرحبا',
    options: { scale: 2 },
  },
  {
    name: 'emoji labels, light, 1x',
    source: 'flowchart LR\n  A[Launch 🚀] --> B[Done ✅]',
    options: {},
  },
  {
    // A link, which a PNG cannot hold, and opacity on a node over
    // another, on a line and on a frame.
    name: 'scene words, light, 2x',
    source: JSON.stringify(sceneWords().doc),
    options: { scale: 2 },
  },
  {
    // A host's shape with parts at an opacity of their own, once more
    // on a faded node, and a shape with no definition.
    name: 'host shapes, light, 2x',
    source: JSON.stringify(hostShapes().doc),
    options: { scale: 2 },
    shapes: TEST_SHAPE_SETS.card,
  },
  {
    // Turned nodes, four of them casting a shadow down the page, a fixed
    // end, a named port, a label below and a stack that keeps its member
    // upright.
    name: 'turned nodes, light, 2x',
    source: JSON.stringify(rotated().doc),
    options: { scale: 2 },
    shapes: TEST_SHAPE_SETS.card,
  },
  {
    // A sequence diagram spaced by hand: room above messages, one pulled
    // close, a lifeline pushed along, headers dropped and raised, and
    // tails set short and long.
    name: 'sequence spaced by hand, light, 2x',
    source: JSON.stringify(sequenceFree().doc),
    options: { scale: 2 },
  },
  {
    // Labels in several looks: weights, a run leant by the oblique face
    // beside upright ones, lines under and through runs, colours, a
    // larger run, another font, a linked run, and Arabic letters joined
    // across a bold stretch.
    name: 'rich text, light, 2x',
    source: JSON.stringify(richText().doc),
    options: { scale: 2 },
  },
  {
    // Lines and outlines dotted beside dashed ones: a frame, nodes, a
    // thicker line with an open head, and dots on a solid outline that
    // draw nothing.
    name: 'dashes and dots, light, 2x',
    source: JSON.stringify(dashes().doc),
    options: { scale: 2 },
  },
  {
    // Line labels on grounds of their own: palette and hex colours, a
    // faded line, a translucent ground over a frame and labels at both
    // ends.
    name: 'label grounds, light, 2x',
    source: JSON.stringify(labelFills().doc),
    options: { scale: 2 },
  },
  {
    // Fills fading into a second colour every way: palette and hex
    // colours, from a soft tint, mirrored, turned, a frame across with a
    // line's label over it.
    name: 'gradients, light, 2x',
    source: JSON.stringify(gradients().doc),
    options: { scale: 2 },
  },
  {
    name: 'gradients, dark, 1x',
    source: JSON.stringify(gradients().doc),
    options: { colors: 'dark' },
  },
  {
    // Lines that jump the lines painted before them: an arc, a gap and
    // two crossings drawn as one arc.
    name: 'line jumps, light, 2x',
    source: JSON.stringify(lineJumps().doc),
    options: { scale: 2 },
  },
];

/** The platform hashes are recorded for. */
export const PLATFORM: string = `${process.platform}-${process.arch}`;

/** Where the hashes are kept. */
export const PIXELS_FILE: string = join(
  import.meta.dirname,
  '__golden__',
  'pixels.json'
);

/** The size and a hash of the decoded pixels of one case. */
export async function pixelHash(c: PixelCase): Promise<string> {
  const drawn = await renderDiagram(
    c.source,
    c.shapes ? { shapes: c.shapes } : {}
  );
  if (drawn.status !== 'ok') throw new Error(`${c.name}: ${drawn.status}`);
  const image = decodePng((await renderPng(drawn.svg, c.options)).png);
  const hash = createHash('sha256').update(image.data).digest('hex');
  return `${image.width}x${image.height} ${hash.slice(0, 16)}`;
}

/** The hashes recorded for this platform, if any. */
export function recordedHashes(): Record<string, string> | undefined {
  if (!existsSync(PIXELS_FILE)) return undefined;
  const all = JSON.parse(readFileSync(PIXELS_FILE, 'utf8')) as Record<
    string,
    Record<string, string>
  >;
  return all[PLATFORM];
}
