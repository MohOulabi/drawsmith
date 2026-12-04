import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // [!mark optimize:4] [!note Only the dev server reads these lines. A production build needs nothing.]
  optimizeDeps: {
    exclude: ['@drawsmith/core'],
    include: ['@drawsmith/core > elkjs/lib/elk.bundled.js'],
  },
});
