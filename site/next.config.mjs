import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMDX } from 'fumadocs-mdx/next';

const withMDX = createMDX();

/* The site lives in the Drawsmith repository, one folder below its root,
   where the workspace's lockfile is, and it reads the registry's source
   and the repository's own Markdown from there. */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** @type {import('next').NextConfig} */
const config = {
  // Every page is HTML in `out/`, served as files.
  output: 'export',
  images: { unoptimized: true },
  reactStrictMode: true,
  /* Not `cacheComponents`: Next refuses it with a static export, since it
     turns on partial prerendering. The repository's Next example holds the
     server-drawn diagrams to it instead. */
  // `next dev` would otherwise write instruction files into the site.
  agentRules: false,
  outputFileTracingRoot: root,
  /* The PNG example's route runs when the pages are built. The export
     package is loaded from node_modules as it is published: resvg is
     native code, and the package reads its fonts from beside its own
     files. */
  serverExternalPackages: ['@drawsmith/export', '@resvg/resvg-js'],
  turbopack: { root },
  experimental: {
    /* At most four workers make the pages. By default Next starts one for
       every core but one, and each loads the site's code, the engine and
       the highlighter again, which on a laptop or a hosted builder of 8 GB
       is more than there is. Next reads this in its build (`cpus` in its
       config schema); its own docs do not name it. */
    cpus: 4,
  },
};

export default withMDX(config);
