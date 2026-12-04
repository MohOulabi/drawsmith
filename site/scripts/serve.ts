// Serves the built site (`out/`) as a static host would: a path is its
// file, else that file with `.html`, else its folder's `index.html`, and
// anything else is the site's own 404 page with a 404 status.
//
//   bun scripts/serve.ts [--port <n>]      (from site/, after a build)

import { existsSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.xml': 'application/xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

/** The file a path is served from, or undefined. */
export function fileFor(root: string, path: string): string | undefined {
  const clean = decodeURIComponent(path).replace(/\/+$/, '') || '/';
  const tries =
    clean === '/'
      ? [join(root, 'index.html')]
      : [
          join(root, clean),
          join(root, `${clean}.html`),
          join(root, clean, 'index.html'),
        ];
  return tries.find(
    file => file.startsWith(root) && existsSync(file) && statSync(file).isFile()
  );
}

/** A running server over a built folder. */
export interface SiteServer {
  origin: string;
  stop(): void;
}

/** Serves `root` on `port` (0 for any free one). */
export function serveSite(root: string, port = 0): SiteServer {
  const server = Bun.serve({
    port,
    fetch(request) {
      const path = new URL(request.url).pathname;
      const file = fileFor(root, path);
      if (!file) {
        const missing = join(root, '404.html');
        return new Response(
          existsSync(missing) ? Bun.file(missing) : 'not found',
          { status: 404, headers: { 'content-type': TYPES['.html'] ?? '' } }
        );
      }
      return new Response(Bun.file(file), {
        headers: {
          'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        },
      });
    },
  });
  return {
    origin: `http://127.0.0.1:${server.port}`,
    stop() {
      server.stop(true);
    },
  };
}

if (import.meta.main) {
  const at = process.argv.indexOf('--port');
  const port = at >= 0 ? Number(process.argv[at + 1]) : 3147;
  const served = serveSite(join(import.meta.dir, '../out'), port);
  console.log(`Serving the built site at ${served.origin}`);
}
