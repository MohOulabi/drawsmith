// Records the pixel hashes of the small diagrams the server entry's tests
// hold (src/node/test-pixels.ts) for this platform, keeping those of
// others. Run after a deliberate change to drawing, fonts or resvg, once
// the pictures have been looked at.
//
//   bun scripts/pixel-hashes.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  PIXEL_CASES,
  PIXELS_FILE,
  PLATFORM,
  pixelHash,
} from '../src/node/test-pixels.ts';
import { writeFonts } from './lib/fonts.ts';

writeFonts();
const all: Record<string, Record<string, string>> = existsSync(PIXELS_FILE)
  ? JSON.parse(readFileSync(PIXELS_FILE, 'utf8'))
  : {};
const mine: Record<string, string> = {};
for (const c of PIXEL_CASES) {
  mine[c.name] = await pixelHash(c);
  console.log(`${c.name.padEnd(36)} ${mine[c.name]}`);
}
all[PLATFORM] = mine;
const sorted = Object.fromEntries(
  Object.keys(all)
    .sort()
    .map(k => [k, all[k]])
);
mkdirSync(dirname(PIXELS_FILE), { recursive: true });
writeFileSync(PIXELS_FILE, `${JSON.stringify(sorted, null, 2)}\n`);
console.log(`recorded for ${PLATFORM} in ${PIXELS_FILE}`);
