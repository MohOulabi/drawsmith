import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'bunup';
import { cleanDist, stripInternal } from '../../bunup.shared';

/* Four builds into one dist/: the client entry is marked 'use client', and
   the server entry is not, since a Server Component must not be. The
   server entry imports `Diagram` by the package's name, so it stays a
   reference to the client entry instead of a copy of it. The editing entry
   is a client entry of its own, so a page that only shows diagrams never
   loads it; it reaches the scene renderer of the main entry by the
   package's name too. The UI kit is a fourth client entry that reaches the
   main and editing entries by name, so it holds no copy of the hooks, and
   ships its stylesheet beside it as dist/ui.css. A host's own content in
   nodes is a fifth client entry, which the main entry loads on demand and
   the editing entry reaches by name. */
const shared = {
  format: ['esm', 'cjs'] as ('esm' | 'cjs')[],
  /* For browsers as well as Node. Bun's `node` target, together with bunup's
     catch-all resolver, starts every CommonJS file with an unused
     require("node:module"). */
  target: 'browser' as const,
  /* The production JSX runtime: Bun picks the development one unless told,
     and that one is missing from React's production builds. */
  jsx: { runtime: 'automatic' as const, development: false },
};

export default defineConfig([
  {
    name: 'client',
    entry: 'src/index.ts',
    ...shared,
    // Loaded on demand, by the package's name, so it stays its own file.
    external: ['react', 'react-dom', '@drawsmith/react/internal/content'],
    banner: "'use client';",
    /* bunup's own clean does not wait; see cleanDist. */
    clean: false,
    plugins: [cleanDist, stripInternal],
  },
  {
    name: 'server',
    entry: 'src/server.ts',
    ...shared,
    external: ['react', 'react-dom', '@drawsmith/react'],
    // The client build has already written dist/.
    clean: false,
  },
  {
    name: 'edit',
    entry: 'src/edit.ts',
    ...shared,
    external: [
      'react',
      'react-dom',
      '@drawsmith/react',
      '@drawsmith/react/internal/content',
    ],
    banner: "'use client';",
    clean: false,
  },
  {
    name: 'ui',
    entry: 'src/ui.ts',
    ...shared,
    external: [
      'react',
      'react-dom',
      '@drawsmith/react',
      '@drawsmith/react/edit',
    ],
    banner: "'use client';",
    clean: false,
    onSuccess: () => {
      copyFileSync(
        join(import.meta.dir, 'src/ui/ui.css'),
        join(import.meta.dir, 'dist/ui.css')
      );
    },
  },
  {
    name: 'content',
    entry: 'src/content.ts',
    ...shared,
    external: ['react', 'react-dom'],
    banner: "'use client';",
    clean: false,
  },
]);
