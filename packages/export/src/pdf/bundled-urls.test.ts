/* The built PDF entry names each bundled font file by a literal URL, as
   bundlers read it: Vite, webpack and Turbopack copy each file a module
   names that way, and Turbopack maps a URL with a part filled in at run
   time to one file for every value. The oblique faces are shipped beside
   them for the PNG entries only, so the PDF entry does not name them.
   Needs `bun run build` first. */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BUNDLED_FONT_FILES, BUNDLED_OBLIQUE_FILES } from '../fonts/files';

const DIST = fileURLToPath(new URL('../../dist/', import.meta.url));

describe('the built PDF entry', () => {
  it.runIf(existsSync(`${DIST}pdf/index.js`))(
    'names every bundled font by its own literal URL',
    () => {
      const code = readFileSync(`${DIST}pdf/index.js`, 'utf8');
      const shipped = readdirSync(`${DIST}fonts`).filter(f =>
        f.endsWith('.ttf')
      );
      expect(shipped.sort()).toEqual(
        [...BUNDLED_FONT_FILES, ...BUNDLED_OBLIQUE_FILES].sort()
      );
      expect(BUNDLED_FONT_FILES).toHaveLength(20);
      for (const font of BUNDLED_FONT_FILES)
        expect(code, font).toContain(
          `new URL("../fonts/${font}", import.meta.url)`
        );
      expect(code).not.toMatch(/new URL\(`[^`]*`, import\.meta\.url\)/);
    }
  );
});
