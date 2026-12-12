import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // [!mark server] [!note On your server, loads the PDF writer from node_modules, so its fonts and wasm file stay where it reads them.]
  serverExternalPackages: ['@drawsmith/export'],
  // [!mark page:3] [!note In the browser, gives Node's module an empty file. harfbuzzjs names it for servers only.]
  turbopack: {
    resolveAlias: { module: { browser: './empty.js' } },
  },
};

export default nextConfig;
