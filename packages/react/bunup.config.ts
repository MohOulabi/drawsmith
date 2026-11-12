import { defineConfig } from 'bunup';

/* Three builds into one dist/: the client entry is marked 'use client', and
   the server entry is not, since a Server Component must not be. The
   server entry imports `Diagram` by the package's name, so it stays a
   reference to the client entry instead of a copy of it. The editing entry
   is a client entry of its own, so a page that only shows diagrams never
   loads it; it reaches the scene renderer of the main entry by the
   package's name too. */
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
    external: ['react', 'react-dom'],
    banner: "'use client';",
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
    external: ['react', 'react-dom', '@drawsmith/react'],
    banner: "'use client';",
    clean: false,
  },
]);
