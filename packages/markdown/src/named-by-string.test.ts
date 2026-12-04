/* A host that names the plugin by a string, as Next.js's MDX setup must
   under Turbopack, gets it the way `@next/mdx` loads one: the path
   `require.resolve` gives, imported, and its default export. Run in Node
   over the built package (`bun run build` first). */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const PACKAGE = fileURLToPath(new URL('..', import.meta.url));

function node(code: string): string {
  const ran = spawnSync('node', ['--input-type=module', '-e', code], {
    cwd: PACKAGE,
    encoding: 'utf8',
  });
  if (ran.status !== 0) throw new Error(ran.stderr);
  return ran.stdout.trim();
}

describe.runIf(existsSync(`${PACKAGE}dist/index.cjs`))(
  'the plugin named by a string',
  () => {
    it('is the default export where @next/mdx looks for it', () => {
      const said = node(`
        import { createRequire } from 'node:module';
        const path = createRequire(import.meta.url).resolve('@drawsmith/markdown');
        const mod = await import(path);
        const plugin = mod.default || mod;
        console.log(path.endsWith('.cjs'), typeof plugin, plugin.name);
      `);
      expect(said).toBe('true function remarkDrawsmith');
    });

    it('keeps the named exports, in both module formats', () => {
      const said = node(`
        import { createRequire } from 'node:module';
        import * as esm from '@drawsmith/markdown';
        const cjs = createRequire(import.meta.url)('@drawsmith/markdown');
        const names = m => ['remarkDrawsmith', 'rehypeDrawsmith', 'clearDrawsmithCache'].map(n => typeof m[n]).join(',');
        console.log(names(esm), esm.default === esm.remarkDrawsmith, names(cjs), cjs.default === cjs.remarkDrawsmith);
      `);
      expect(said).toBe(
        'function,function,function true function,function,function true'
      );
    });
  }
);
