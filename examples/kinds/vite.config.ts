import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 3156, strictPort: true },
  preview: { port: 3156, strictPort: true },
  /* index.html links to the three pages, one kind each. */
  build: {
    rolldownOptions: {
      input: {
        main: 'index.html',
        timeline: 'timeline.html',
        chat: 'chat.html',
        callFlow: 'call-flow.html',
      },
    },
  },
  /* Drawsmith lays diagrams out in a Web Worker that sits next to its
     layout module, so @drawsmith/core is left out of the dev server's
     pre-bundling and elkjs, which it loads, is pre-bundled in its place.
     Production builds need none of this. */
  optimizeDeps: {
    exclude: ['@drawsmith/core'],
    include: ['@drawsmith/core > elkjs/lib/elk.bundled.js'],
  },
});
