import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMDX } from 'fumadocs-mdx/next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

const withMDX = createMDX();

/* The site lives in the Drawsmith repository, one folder below its root,
   where the workspace's lockfile is, and it reads the registry's source
   and the repository's own Markdown from there. */
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

/* The port of each whole app of the gallery's own development server, by
   its address on the site (`scripts/app-servers.ts` starts them). */
const appDevPorts = JSON.parse(
  readFileSync(join(here, 'gallery/dev-ports.json'), 'utf8')
);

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

/** What the development server adds: each whole app's address passed on
 *  to the app's own development server, since only a built site holds
 *  the app's build. The address keeps its closing slash, so the app's
 *  relative links resolve inside it. Next says once, when it starts, that
 *  rewrites do not work with a static export: the built site needs none. */
const development = {
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return Object.entries(appDevPorts).flatMap(([path, port]) => [
      // The app's own page, which the pattern after it does not take.
      { source: path, destination: `http://localhost:${port}${path}` },
      {
        source: `${path}:rest*`,
        destination: `http://localhost:${port}${path}:rest*`,
      },
    ]);
  },
};

export default phase =>
  withMDX(
    phase === PHASE_DEVELOPMENT_SERVER ? { ...config, ...development } : config
  );
