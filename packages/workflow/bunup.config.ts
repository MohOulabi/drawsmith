import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'bunup';
import { cleanDist, stripInternal } from '../../bunup.shared';

/* Three builds into one dist/. The main entry is the step kinds, the
   connection rule and the rules, which an editor and a server both load.
   The runner (`./run`) is a build of its own that reaches the main entry
   by the package's name, so a page that runs and edits holds one copy of
   it, and a page that only draws steps never loads the runner. The delete
   that keeps the flow joined (`./edit`) is a third, so only an editor that
   turns it on loads it. */
const shared = {
  sourceBase: './src',
  format: ['esm', 'cjs'] as ('esm' | 'cjs')[],
  /* For browsers as well as Node. Bun's `node` target, together with
     bunup's catch-all resolver, starts every CommonJS file with an unused
     require("node:module"). */
  target: 'browser' as const,
};

/* The stylesheet that moves a flowing line is plain CSS, copied as it is. */
function copyStylesheet(): void {
  copyFileSync(
    join(import.meta.dir, 'src/run/run.css'),
    join(import.meta.dir, 'dist/run.css')
  );
}

export default defineConfig([
  {
    name: 'main',
    entry: ['src/index.ts'],
    ...shared,
    /* bunup's own clean does not wait; see cleanDist. */
    clean: false,
    plugins: [cleanDist, stripInternal],
  },
  {
    name: 'run',
    entry: ['src/run/index.ts'],
    ...shared,
    external: ['@drawsmith/workflow'],
    // The main build has already written dist/.
    clean: false,
    plugins: [stripInternal],
    onSuccess: copyStylesheet,
  },
  {
    name: 'edit',
    entry: ['src/edit/index.ts'],
    ...shared,
    external: ['@drawsmith/workflow'],
    clean: false,
    plugins: [stripInternal],
  },
]);
