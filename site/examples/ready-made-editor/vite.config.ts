import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // [!mark tailwind] [!note Tailwind 4 builds the editor's classes. A new app set up for shadcn has this line.]
  plugins: [react(), tailwindcss()],
  // [!mark alias:3] [!note The editor's files import each other through @, which shadcn's setup points at src.]
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // [!mark optimize:4] [!note The two lines from Show a diagram, for the dev server.]
  optimizeDeps: {
    exclude: ['@drawsmith/core'],
    include: ['@drawsmith/core > elkjs/lib/elk.bundled.js'],
  },
  // [!mark proxy:3] [!note In development, sends the saves to your server. Its address here is an example.]
  server: {
    proxy: { '/api': 'http://localhost:3000' },
  },
});
