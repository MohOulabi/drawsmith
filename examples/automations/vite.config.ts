import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  resolve: { dedupe: ['react', 'react-dom'] },
  server: { port: 3173, strictPort: true },
  preview: { port: 3173, strictPort: true },
  /* The layout worker sits beside @drawsmith/core's layout module, so core
     is left out of pre-bundling and elkjs is pre-bundled in its place. A
     production build needs neither line. */
  optimizeDeps: {
    exclude: ['@drawsmith/core'],
    include: ['@drawsmith/core > elkjs/lib/elk.bundled.js'],
  },
});
