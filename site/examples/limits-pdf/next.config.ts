import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // [!mark server] [!note The PDF writer reads its fonts and the text shaper's wasm file from node_modules, as installed.]
  serverExternalPackages: ['@drawsmith/export'],
  // [!mark page] [!note In a page, Node's module is empty.js, a file beside this one that exports nothing.]
  turbopack: { resolveAlias: { module: { browser: './empty.js' } } },
};

export default nextConfig;
