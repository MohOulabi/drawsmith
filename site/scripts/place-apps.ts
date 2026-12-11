// Builds the gallery's whole apps into the built site, each at the address
// its entry names (`out/wall/` for the wall at /wall/), after `next build`,
// which empties `out/` first. Each is built from its own folder with Vite,
// at that address, so its page, its editor and their files are the
// example's own and nothing is copied into the repository.
//
//   bun scripts/place-apps.ts      (from site/, after next build)

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { GALLERY } from '../gallery/entries.ts';

const ROOT = join(import.meta.dir, '../..');

/** Builds every whole app of the gallery into `out` and gives how many. */
export function placeApps(out: string): number {
  let count = 0;
  for (const entry of GALLERY) {
    const app = entry.app;
    if (!app) continue;
    const to = join(out, app.path);
    const made = Bun.spawnSync(
      [
        process.execPath,
        'run',
        'build',
        '--base',
        app.path,
        '--outDir',
        to,
        '--emptyOutDir',
        '--logLevel',
        'warn',
      ],
      { cwd: join(ROOT, app.folder), stdout: 'ignore', stderr: 'inherit' }
    );
    if (made.exitCode !== 0 || !existsSync(join(to, 'index.html')))
      throw new Error(`${app.folder} did not build into ${app.path}`);
    count++;
  }
  return count;
}

if (import.meta.main) {
  const count = placeApps(join(import.meta.dir, '../out'));
  console.log(`built ${count} app${count === 1 ? '' : 's'} into the site`);
}
