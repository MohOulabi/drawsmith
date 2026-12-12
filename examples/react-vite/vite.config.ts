import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: { port: 3172, strictPort: true },
  preview: { port: 3172, strictPort: true },
  /* Drawsmith lays diagrams out in a Web Worker whose file sits beside
     @drawsmith/core. Vite's dev server moves packages into a cache of its
     own, where that file is not, so core stays out of it and elkjs, the
     layout engine it loads, is prepared in its place. A production build
     needs neither line. */
  optimizeDeps: {
    exclude: ['@drawsmith/core'],
    include: ['@drawsmith/core > elkjs/lib/elk.bundled.js'],
  },
});
