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
  turbopack: { root },
};

export default withMDX(config);
