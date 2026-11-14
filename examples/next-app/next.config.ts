import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

// The example lives in the Drawsmith repository, two folders below its
// root, where the workspace's lockfile is.
const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

const config: NextConfig = {
  reactStrictMode: true,
  /* As Next's next major release has it everywhere: pages are prerendered
     in one task, and anything still waiting then is refused unless it is
     cached or under Suspense. The server-drawn and static pages hold
     ServerDiagram and StaticDiagram to that with no wrapper of their own. */
  cacheComponents: true,
  partialPrefetching: true,
  // `next dev` would otherwise write instruction files into the example.
  agentRules: false,
  outputFileTracingRoot: root,
  turbopack: { root },
};

export default config;
