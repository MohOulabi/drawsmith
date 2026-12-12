import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: { port: 3142, strictPort: true },
  preview: { port: 3142, strictPort: true },
  /* bench.html is a bare page that scripts/bench.ts times the viewer
     with; it is built beside the app but nothing links to it. edit.html is
     an editor whose controls are built from the hooks. custom.html draws
     nodes with the page's own React components. looks.html shows the
     looks of the drawing in src/looks one at a time. marks.html shows live
     state drawn from the theme's marks, and exports it. stream.html
     replays a recorded answer into an editor while a person edits, and
     stream-react.html does the same through EditorRoot's props.
     plain.html is an editor with no framework, its overlay drawn by
     drawOverlays. */
  build: {
    rolldownOptions: {
      input: {
        main: 'index.html',
        edit: 'edit.html',
        bench: 'bench.html',
        custom: 'custom.html',
        looks: 'looks.html',
        marks: 'marks.html',
        stream: 'stream.html',
        'stream-react': 'stream-react.html',
        plain: 'plain.html',
      },
    },
  },
  /* Drawsmith lays diagrams out in a Web Worker that sits next to its
     layout module and is started with `new URL('./elk-worker.js',
     import.meta.url)`. Vite's dev server moves pre-bundled packages into its
     cache, where that file is not, so @drawsmith/core is left out of
     pre-bundling; elkjs, which it loads, is CommonJS and is pre-bundled in
     its place. Production builds need none of this. */
  optimizeDeps: {
    exclude: ['@drawsmith/core'],
    include: ['@drawsmith/core > elkjs/lib/elk.bundled.js'],
  },
});
