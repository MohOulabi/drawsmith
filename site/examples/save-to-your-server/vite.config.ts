import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    exclude: ['@drawsmith/core'],
    include: ['@drawsmith/core > elkjs/lib/elk.bundled.js'],
  },
  // [!mark proxy:3] [!note In development, sends every request under /api to your server. Its address here is an example.]
  server: {
    proxy: { '/api': 'http://localhost:3000' },
  },
});
