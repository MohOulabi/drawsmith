import { defineConfig } from 'bunup';

export default defineConfig({
  entry: 'src/index.ts',
  format: ['esm', 'cjs'],
  /* For browsers as well as Node. Bun's `node` target, together with bunup's
     catch-all resolver, starts every CommonJS file with an unused
     require("node:module"). */
  target: 'browser',
  external: ['react', 'react-dom'],
  /* The production JSX runtime: Bun picks the development one unless told,
     and that one is missing from React's production builds. */
  jsx: { runtime: 'automatic', development: false },
  banner: "'use client';",
});
