import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/* Tests read @drawsmith/core from source, as type-checking does, so they
   never wait for a build or run against a stale one. Longer subpaths come
   first: aliases are matched in order. */
const core = (path: string): string =>
  fileURLToPath(new URL(`../core/src/${path}`, import.meta.url));

export default defineConfig({
  test: {
    // Laying out the corpus takes a few seconds.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // Writes the font files the PNG entries draw with, when missing.
    globalSetup: ['./scripts/lib/fonts-setup.ts'],
  },
  resolve: {
    alias: [
      {
        find: /^@drawsmith\/core\/text\/faces\/(.*)$/,
        replacement: core('text/faces/$1.ts'),
      },
      { find: '@drawsmith/core/layout', replacement: core('layout/index.ts') },
      {
        find: '@drawsmith/core/mermaid',
        replacement: core('mermaid/index.ts'),
      },
      { find: '@drawsmith/core/render', replacement: core('render/index.ts') },
      { find: '@drawsmith/core/svg', replacement: core('svg/index.ts') },
      { find: '@drawsmith/core/theme', replacement: core('theme/public.ts') },
      {
        find: '@drawsmith/core/document',
        replacement: core('document/index.ts'),
      },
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
    ],
  },
});
