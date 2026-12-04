import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // [!mark config] [!note The PNG renderer is native code, which Next.js loads from node_modules instead of bundling.]
  serverExternalPackages: ['@resvg/resvg-js'],
};

export default nextConfig;
