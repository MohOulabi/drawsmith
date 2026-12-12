import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/* Tests read @drawsmith/core from source, as type-checking does, so they
   never wait for a build or run against a stale one. Longer subpaths come
   first: aliases are matched in order. */
const core = (path: string): string =>
  fileURLToPath(new URL(`../core/src/${path}`, import.meta.url));
const own = (path: string): string =>
  fileURLToPath(new URL(`./src/${path}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@drawsmith\/core\/text\/faces\/(.*)$/,
        replacement: core('text/faces/$1.ts'),
      },
      { find: '@drawsmith/core/edit', replacement: core('edit.ts') },
      { find: '@drawsmith/core/graph', replacement: core('graph/index.ts') },
      { find: '@drawsmith/core/svg', replacement: core('svg/index.ts') },
      { find: '@drawsmith/core/theme', replacement: core('theme/public.ts') },
      {
        find: '@drawsmith/core/document',
        replacement: core('document/index.ts'),
      },
      { find: '@drawsmith/core/text', replacement: core('text/index.ts') },
      { find: /^@drawsmith\/core$/, replacement: core('index.ts') },
      // The runner and the delete reach the main entry by the package's
      // name.
      { find: /^@drawsmith\/workflow\/run$/, replacement: own('run/index.ts') },
      {
        find: /^@drawsmith\/workflow\/edit$/,
        replacement: own('edit/index.ts'),
      },
      { find: /^@drawsmith\/workflow$/, replacement: own('index.ts') },
    ],
  },
});
