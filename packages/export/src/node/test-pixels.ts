// The small diagrams whose pixels the tests hold, never part of an entry:
// each drawn by the server entry, decoded and hashed. The hashes are
// recorded per platform in __golden__/pixels.json by
// scripts/pixel-hashes.ts.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderDiagram } from '@drawsmith/core/render';
import { type NodePngOptions, renderPng } from './index';
import { decodePng } from './test-png';

/** One diagram drawn one way. */
export interface PixelCase {
  name: string;
  mermaid: string;
  options: NodePngOptions;
}

const FLOW = 'flowchart LR\n  A[Start] --> B{Ready?}\n  B -->|yes| C[Ship]';

export const PIXEL_CASES: readonly PixelCase[] = [
  { name: 'flowchart, light, 1x', mermaid: FLOW, options: {} },
  {
    name: 'flowchart, dark, 2x, transparent',
    mermaid: FLOW,
    options: { scale: 2, mode: 'dark', background: 'transparent' },
  },
  {
    name: 'sequence with Arabic, light, 2x',
    mermaid: 'sequenceDiagram\n  Alice->>Bob: Hello\n  Bob-->>Alice: مرحبا',
    options: { scale: 2 },
  },
  {
    name: 'emoji labels, light, 1x',
    mermaid: 'flowchart LR\n  A[Launch 🚀] --> B[Done ✅]',
    options: {},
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
  const drawn = await renderDiagram(c.mermaid);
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
