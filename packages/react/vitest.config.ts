import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/* Tests read @drawsmith/core from source, as type-checking does, so they
   never wait for a build or run against a stale one. Longer subpaths come
   first: aliases are matched in order. */
const core = (path: string): string =>
  fileURLToPath(new URL(`../core/src/${path}`, import.meta.url));

export default defineConfig({
  test: {
    setupFiles: ['./src/test-setup.ts'],
    // Room for the longer waits that test-setup.ts allows.
    testTimeout: 30_000,
  },
  resolve: {
    alias: [
      /* The built-in icons, from source as well: only tests read them. */
      {
        find: '@drawsmith/icons/all',
        replacement: fileURLToPath(
          new URL('../icons/src/all.ts', import.meta.url)
        ),
      },
      {
        find: /^@drawsmith\/core\/text\/faces\/(.*)$/,
        replacement: core('text/faces/$1.ts'),
      },
      { find: '@drawsmith/core/edit', replacement: core('edit.ts') },
      {
        find: '@drawsmith/core/internal/stream/extend',
        replacement: core('stream/extend.ts'),
      },
      {
        find: '@drawsmith/core/internal/stream',
        replacement: core('stream/index.ts'),
      },
      {
        find: '@drawsmith/core/kinds',
        replacement: core('kinds/own/index.ts'),
      },
      {
        find: '@drawsmith/core/make-room',
        replacement: core('make-room/index.ts'),
      },
      {
        find: '@drawsmith/core/diagram-index',
        replacement: core('geometry/query.ts'),
      },
      {
        find: '@drawsmith/core/routing/edit',
        replacement: core('routing/edit.ts'),
      },
      { find: '@drawsmith/core/layout', replacement: core('layout/index.ts') },
      { find: '@drawsmith/core/drawio', replacement: core('drawio/index.ts') },
      {
        find: '@drawsmith/core/plantuml/load',
        replacement: core('plantuml/load.ts'),
      },
      {
        find: '@drawsmith/core/plantuml',
        replacement: core('plantuml/index.ts'),
      },
      {
        find: '@drawsmith/core/mermaid/write',
        replacement: core('mermaid/write/index.ts'),
      },
      {
        find: '@drawsmith/core/mermaid/load',
        replacement: core('mermaid/load.ts'),
      },
      {
        find: '@drawsmith/core/mermaid',
        replacement: core('mermaid/index.ts'),
      },
      {
        find: '@drawsmith/core/svg/selection',
        replacement: core('svg/selection.ts'),
      },
      { find: '@drawsmith/core/svg', replacement: core('svg/index.ts') },
      { find: '@drawsmith/core/theme', replacement: core('theme/public.ts') },
      {
        find: '@drawsmith/core/document',
        replacement: core('document/index.ts'),
      },
      { find: '@drawsmith/core/json', replacement: core('json/index.ts') },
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
      {
        find: '@drawsmith/core/validate',
        replacement: core('schema/index.ts'),
      },
      { find: /^@drawsmith\/core$/, replacement: core('index.ts') },
      /* The framework-free package, from source as well. */
      {
        find: '@drawsmith/dom/stream',
        replacement: fileURLToPath(
          new URL('../dom/src/stream.ts', import.meta.url)
        ),
      },
      {
        find: '@drawsmith/dom/make-room',
        replacement: fileURLToPath(
          new URL('../dom/src/make-room.ts', import.meta.url)
        ),
      },
      {
        find: /^@drawsmith\/dom\/overlay$/,
        replacement: fileURLToPath(
          new URL('../dom/src/overlay.ts', import.meta.url)
        ),
      },
      {
        find: '@drawsmith/dom/overlay/draw',
        replacement: fileURLToPath(
          new URL('../dom/src/overlay/draw.ts', import.meta.url)
        ),
      },
      {
        find: '@drawsmith/dom/edit',
        replacement: fileURLToPath(
          new URL('../dom/src/edit.ts', import.meta.url)
        ),
      },
      {
        find: /^@drawsmith\/dom$/,
        replacement: fileURLToPath(
          new URL('../dom/src/index.ts', import.meta.url)
        ),
      },
      // The viewer loads the content entry by the package's name.
      {
        find: /^@drawsmith\/react\/content$/,
        replacement: fileURLToPath(
          new URL('./src/content.ts', import.meta.url)
        ),
      },
      // The server entry reaches the client one by the package's name.
      {
        find: /^@drawsmith\/react$/,
        replacement: fileURLToPath(new URL('./src/index.ts', import.meta.url)),
      },
    ],
  },
});
