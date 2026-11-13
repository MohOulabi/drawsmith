import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/* The gallery takes the registry's source as a host takes it after
   `shadcn add`: through the `@/` alias, here pointed at the registry
   workspace itself, so what is shown is what is copied. */
const REGISTRY = fileURLToPath(new URL('../../registry/src', import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': REGISTRY },
    dedupe: ['react', 'react-dom'],
  },
  /* Two pages: the gallery, and the editor built from its parts. */
  build: {
    rollupOptions: {
      input: {
        gallery: fileURLToPath(new URL('./index.html', import.meta.url)),
        editor: fileURLToPath(new URL('./editor.html', import.meta.url)),
      },
    },
  },
  server: { port: 3144, strictPort: true },
  preview: { port: 3144, strictPort: true },
  /* As in the Vite example: the layout worker sits beside @drawsmith/core's
     layout module, so core is left out of pre-bundling and elkjs, which it
     loads, is pre-bundled in its place. */
  optimizeDeps: {
    exclude: ['@drawsmith/core'],
    include: ['@drawsmith/core > elkjs/lib/elk.bundled.js'],
  },
});
