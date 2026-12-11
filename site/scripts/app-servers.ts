// The gallery's whole apps under the site's development server. A built
// site has each app's own build in `out/` (`place-apps.ts`), and Next's
// development server has none, so each app runs its own development
// server at its address and Next passes that address on to it (the
// rewrites of `next.config.mjs` in development). Each app's port is in
// `gallery/dev-ports.json`, by its address, which the config reads too.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GALLERY } from '../gallery/entries.ts';

const HERE = join(import.meta.dir, '..');
const ROOT = join(HERE, '..');

/** The port of each whole app's development server, by its address. */
export function appDevPorts(): Record<string, number> {
  return JSON.parse(
    readFileSync(join(HERE, 'gallery/dev-ports.json'), 'utf8')
  ) as Record<string, number>;
}

/** The apps' development servers, running. */
export interface AppServers {
  /** Stops every one of them and waits until they have ended. */
  stop(): Promise<void>;
}

/** Starts the Vite development server of every whole app of the gallery, each
 *  at its address on its port, and returns once each answers. Throws when
 *  an app has no port or does not answer within a minute. */
export async function startAppServers(): Promise<AppServers> {
  const ports = appDevPorts();
  const running: Bun.Subprocess[] = [];
  const stop = async () => {
    for (const server of running) server.kill();
    await Promise.all(running.map(s => s.exited));
  };
  try {
    for (const entry of GALLERY) {
      const app = entry.app;
      if (!app) continue;
      const port = ports[app.path];
      if (!port)
        throw new Error(`gallery/dev-ports.json gives ${app.path} no port`);
      running.push(
        Bun.spawn(
          [
            join(ROOT, app.folder, 'node_modules/.bin/vite'),
            '--base',
            app.path,
            '--port',
            String(port),
            '--strictPort',
            '--logLevel',
            'warn',
          ],
          { cwd: join(ROOT, app.folder), stdout: 'inherit', stderr: 'inherit' }
        )
      );
      const at = `http://localhost:${port}${app.path}`;
      let up = false;
      for (let i = 0; i < 120 && !up; i++) {
        up = !!(await fetch(at).catch(() => null))?.ok;
        if (!up) await Bun.sleep(500);
      }
      if (!up) throw new Error(`${app.folder} did not answer at ${at}`);
    }
  } catch (error) {
    await stop();
    throw error;
  }
  return { stop };
}
