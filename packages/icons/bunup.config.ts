import { defineConfig } from 'bunup';

export default defineConfig({
  /* The built-in icons and `createIconSet` are the main entry; every
     built-in at once, the Iconify reader and the cloud loader are entries
     of their own, so a page that imports a few icons loads nothing else. */
  entry: ['src/index.ts', 'src/all.ts', 'src/iconify.ts', 'src/cloud.ts'],
  sourceBase: './src',
  format: ['esm', 'cjs'],
  /* For browsers as well as Node. Bun's `node` target, together with bunup's
     catch-all resolver, starts every CommonJS file with an unused
     require("node:module"). */
  target: 'browser',
});
