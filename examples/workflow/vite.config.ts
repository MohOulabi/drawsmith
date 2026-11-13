import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/* The registry's files are reached through the `@/` alias, as a host
   reaches them after `shadcn add`; here it points at the registry itself. */
const REGISTRY = fileURLToPath(new URL('../../registry/src', import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': REGISTRY },
    dedupe: ['react', 'react-dom'],
  },
  server: { port: 3145, strictPort: true },
  preview: { port: 3145, strictPort: true },
  /* The layout worker sits beside @drawsmith/core's layout module, so core
     is left out of pre-bundling and elkjs is pre-bundled in its place. */
  optimizeDeps: {
    exclude: ['@drawsmith/core'],
    include: ['@drawsmith/core > elkjs/lib/elk.bundled.js'],
  },
});
