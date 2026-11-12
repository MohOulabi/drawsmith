import { existsSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join, relative } from 'node:path';
import type { BunupPlugin } from 'bunup';

/* bunup writes no declaration files for an entry that exports nothing, which
   leaves the exports map pointing at files that do not exist. A package calls
   this from onSuccess while its entry is still empty; delete the call once
   the package exports its first type or value. */
export function declareEmptyEntry(): void {
  for (const file of ['index.d.ts', 'index.d.cts']) {
    const path = join(process.cwd(), 'dist', file);
    if (!existsSync(path)) writeFileSync(path, 'export {};\n');
  }
}

/* Empties the output folder before a build writes anything. bunup's own
   `clean` (bunup 0.16.32) starts removing the folder and does not wait for
   it: the removal runs alongside the build, so when the folder already holds
   files it deletes outputs the build has just written. The build then fails
   reading them back for its size report (ENOENT), or, when the removal ends
   last, succeeds with files missing or an empty folder. bunup waits for a
   plugin's onBuildStart before it builds, so each package turns `clean` off
   in its first build and adds this plugin there instead. */
export const cleanDist: BunupPlugin = {
  name: 'clean-dist',
  hooks: {
    onBuildStart: async ({ options }) => {
      const root = process.cwd();
      const out = join(root, options.outDir);
      const inside = relative(root, out);
      if (!inside || inside.startsWith('..'))
        throw new Error(`Refusing to empty ${out}: not inside ${root}`);
      await rm(out, { recursive: true, force: true });
    },
  },
};
