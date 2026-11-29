import { defineConfig } from 'bunup';
import { cleanDist, stripInternal } from '../../bunup.shared';

/* Three builds into one dist/. The main entry is what a page that only
   shows diagrams loads. The editing entry is a build of its own, so such a
   page never loads it; it reaches the main entry by the package's name, so
   a page that views and edits holds one copy of it. Making room below a
   node that grew (`./make-room`) is a third, so an editor that does not
   turn it on never loads it. */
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
]);
