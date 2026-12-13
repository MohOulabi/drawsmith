import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 3175, strictPort: true },
  preview: { port: 3175, strictPort: true },
  optimizeDeps: {
    exclude: ['@drawsmith/core'],
    include: ['@drawsmith/core > elkjs/lib/elk.bundled.js'],
  },
});
