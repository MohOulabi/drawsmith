import createMDX from '@next/mdx'; // [!code highlight]
import type { NextConfig } from 'next';

// [!note Everything not marked is what create-next-app writes. Keep yours as it is.]
const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  pageExtensions: ['ts', 'tsx', 'md', 'mdx'], // [!mark pages] [!note Lets a page be a Markdown file.]
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

// [!mark plugin:7]
const withMDX = createMDX({
  options: {
    remarkPlugins: [
      ['@drawsmith/markdown', { colors: 'system', failure: 'throw' }], // [!note Named by a string, as Turbopack asks.]
    ],
  },
});

export default withMDX(nextConfig); // [!code highlight]
