import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import createMDX from '@next/mdx';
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
  pageExtensions: ['ts', 'tsx', 'mdx'],
  /* The PNG renderer is native code, which Node loads as it is installed.
     Under webpack Next.js leaves a package to Node only when the app
     itself can load it, so the app lists it among its own dependencies. */
  serverExternalPackages: ['@resvg/resvg-js'],
  // `next dev` would otherwise write instruction files into the example.
  agentRules: false,
  outputFileTracingRoot: root,
  /* harfbuzzjs, which sets a PDF's text, names Node's `module` for
     servers; a page has none, so the page's bundle gets an empty file. */
  turbopack: { root, resolveAlias: { module: { browser: './empty.js' } } },
  webpack(bundle, { isServer }) {
    if (!isServer)
      bundle.resolve.fallback = { ...bundle.resolve.fallback, module: false };
    return bundle;
  },
};

/* The Markdown plugin named by its package's name, with plain options,
   as Turbopack asks; webpack takes the same. */
const withMDX = createMDX({
  options: {
    remarkPlugins: [
      ['@drawsmith/markdown', { colors: 'system', failure: 'throw' }],
    ],
  },
});

export default withMDX(config);
