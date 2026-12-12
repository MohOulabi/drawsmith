import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // [!mark config] [!note The PNG renderer is native code, which Next.js loads from node_modules instead of bundling.]
  serverExternalPackages: ['@resvg/resvg-js'],
  // [!mark trace:3] [!note A file read by path ships with the route only when it is listed, on a host that copies traced files alone.]
  outputFileTracingIncludes: {
    '/api/shipping/png': ['./fonts/**'],
  },
};

export default nextConfig;
