import remarkDrawsmith from '@drawsmith/markdown'; // [!code highlight]
import mdx from '@mdx-js/rollup'; // [!code highlight]
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    // [!mark plugin:8] [!note Runs before React's plugin, so the page reaches it as code.]
    {
      enforce: 'pre',
      ...mdx({
        remarkPlugins: [
          [remarkDrawsmith, { colors: 'system', failure: 'throw' }],
        ],
      }),
    },
    react({ include: /\.(mdx|js|jsx|ts|tsx)$/ }), // [!mark react]
  ],
  optimizeDeps: {
    exclude: ['@drawsmith/core'],
    include: ['@drawsmith/core > elkjs/lib/elk.bundled.js'],
  },
});
