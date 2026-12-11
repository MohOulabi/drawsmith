import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/* The editor is the registry's, taken from its source as a host takes it
   after `shadcn add`: through the `@/` alias. */
const REGISTRY = fileURLToPath(new URL('../../registry/src', import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': REGISTRY },
    dedupe: ['react', 'react-dom'],
  },
  /* Two pages: the poster at `/`, and the editor at `/editor/`, so a
     plain static server answers both. */
  build: {
    rollupOptions: {
      input: {
        wall: fileURLToPath(new URL('./index.html', import.meta.url)),
        editor: fileURLToPath(new URL('./editor/index.html', import.meta.url)),
      },
    },
  },
  server: { port: 3157, strictPort: true },
  preview: { port: 3157, strictPort: true },
  /* The layout worker sits beside @drawsmith/core's layout module, so core
     is left out of pre-bundling and elkjs is pre-bundled in its place. */
  optimizeDeps: {
    exclude: ['@drawsmith/core'],
    include: ['@drawsmith/core > elkjs/lib/elk.bundled.js'],
  },
});
