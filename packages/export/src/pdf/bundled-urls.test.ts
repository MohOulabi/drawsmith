/* The built PDF entry names each bundled font file by a literal URL, as
   bundlers read it: Vite, webpack and Turbopack copy each file a module
   names that way, and Turbopack maps a URL with a part filled in at run
   time to one file for every value. Needs `bun run build` first. */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const DIST = fileURLToPath(new URL('../../dist/', import.meta.url));

describe('the built PDF entry', () => {
  it.runIf(existsSync(`${DIST}pdf/index.js`))(
    'names every bundled font by its own literal URL',
    () => {
      const code = readFileSync(`${DIST}pdf/index.js`, 'utf8');
      const fonts = readdirSync(`${DIST}fonts`).filter(f => f.endsWith('.ttf'));
      expect(fonts.length).toBe(20);
      for (const font of fonts)
        expect(code, font).toContain(
          `new URL("../fonts/${font}", import.meta.url)`
        );
      expect(code).not.toMatch(/new URL\(`[^`]*`, import\.meta\.url\)/);
    }
  );
});
