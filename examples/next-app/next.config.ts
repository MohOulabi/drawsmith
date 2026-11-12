import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

// The example lives in the Drawsmith repository, two folders below its
// root, where the workspace's lockfile is.
const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

const config: NextConfig = {
  reactStrictMode: true,
  // `next dev` would otherwise write instruction files into the example.
  agentRules: false,
  outputFileTracingRoot: root,
  turbopack: { root },
};

export default config;
