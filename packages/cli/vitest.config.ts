import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/* Unit tests read @drawsmith/core from source, as type-checking does, so
   they never wait for a build or run against a stale one. Longer subpaths
   come first: aliases are matched in order. The tests that run the built
   command as a subprocess (cli.test.ts) use dist/ instead, so they need
   `bun run build` first. */
const core = (path: string): string =>
  fileURLToPath(new URL(`../core/src/${path}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@drawsmith\/core\/text\/faces\/(.*)$/,
        replacement: core('text/faces/$1.ts'),
      },
      { find: '@drawsmith/core/render', replacement: core('render/index.ts') },
      {
        find: '@drawsmith/core/drawio/write',
        replacement: core('drawio/write/index.ts'),
      },
      { find: '@drawsmith/core/drawio', replacement: core('drawio/index.ts') },
      {
        find: '@drawsmith/core/plantuml',
        replacement: core('plantuml/index.ts'),
      },
      { find: '@drawsmith/core/layout', replacement: core('layout/index.ts') },
      {
        find: '@drawsmith/core/mermaid/write',
        replacement: core('mermaid/write/index.ts'),
      },
      {
        find: '@drawsmith/core/mermaid',
        replacement: core('mermaid/index.ts'),
      },
      {
        find: '@drawsmith/core/validate',
        replacement: core('schema/index.ts'),
      },
      { find: '@drawsmith/core/svg', replacement: core('svg/index.ts') },
      {
        find: '@drawsmith/core/text/build',
        replacement: core('text/build/index.ts'),
      },
      {
        find: '@drawsmith/core/font-set/mono',
        replacement: core('font-set/mono.ts'),
      },
      {
        find: '@drawsmith/core/font-set',
        replacement: core('font-set/index.ts'),
      },
      { find: '@drawsmith/core/text', replacement: core('text/index.ts') },
      { find: /^@drawsmith\/core$/, replacement: core('index.ts') },
      {
        find: '@drawsmith/icons/all',
        replacement: fileURLToPath(
          new URL('../icons/src/all.ts', import.meta.url)
        ),
      },
    ],
  },
});
