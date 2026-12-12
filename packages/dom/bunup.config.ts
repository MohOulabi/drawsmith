import { defineConfig } from 'bunup';
import { cleanDist, stripInternal } from '../../bunup.shared';

/* Six builds into one dist/. The main entry is what a page that only
   shows diagrams loads. The editing entry is a build of its own, so such a
   page never loads it; it reaches the main entry by the package's name, so
   a page that views and edits holds one copy of it. Making room below a
   node that grew (`./make-room`) is a third, so an editor that does not
   turn it on never loads it, and a writing of text that arrives
   (`./stream`) a fourth. The overlay's looks as records (`./overlay`) are a
   fifth, which every binding loads, and the overlay drawn with no framework
   (`./overlay/draw`) a sixth, which only a page with no framework loads. */
const shared = {
  format: ['esm', 'cjs'] as ('esm' | 'cjs')[],
  /* For browsers as well as Node. Bun's `node` target, together with bunup's
     catch-all resolver, starts every CommonJS file with an unused
     require("node:module"). */
  target: 'browser' as const,
};

export default defineConfig([
  {
    name: 'main',
    entry: 'src/index.ts',
    ...shared,
    /* bunup's own clean does not wait; see cleanDist. */
    clean: false,
    plugins: [cleanDist, stripInternal],
  },
  {
    name: 'edit',
    entry: 'src/edit.ts',
    ...shared,
    external: ['@drawsmith/dom'],
    // The main build has already written dist/.
    clean: false,
    plugins: [stripInternal],
  },
  {
    name: 'make-room',
    entry: 'src/make-room.ts',
    ...shared,
    external: ['@drawsmith/dom', '@drawsmith/dom/edit'],
    clean: false,
    plugins: [stripInternal],
  },
  {
    /* A writing of text that arrives into a session: only a host that
       streams into an editor loads it. */
    name: 'stream',
    entry: 'src/stream.ts',
    ...shared,
    external: ['@drawsmith/dom', '@drawsmith/dom/edit'],
    clean: false,
    plugins: [stripInternal],
  },
  {
    /* The library's look of the overlay as drawing records, with no DOM:
       what every binding draws the overlay from. */
    name: 'overlay',
    entry: 'src/overlay.ts',
    ...shared,
    clean: false,
    plugins: [stripInternal],
  },
  {
    /* The overlay drawn with no framework: only a page that draws it
       without one loads it, and it reaches the looks by name. */
    name: 'overlay-draw',
    entry: 'src/overlay/draw.ts',
    ...shared,
    /* Written to dist/overlay/draw, its path under src/. */
    sourceBase: './src',
    external: [
      '@drawsmith/dom',
      '@drawsmith/dom/edit',
      '@drawsmith/dom/overlay',
    ],
    clean: false,
    plugins: [stripInternal],
  },
]);
