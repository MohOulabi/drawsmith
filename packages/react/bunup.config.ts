import { defineConfig } from 'bunup';
import { declareEmptyEntry } from '../../bunup.shared';

export default defineConfig({
  entry: 'src/index.ts',
  format: ['esm', 'cjs'],
  /* For browsers as well as Node. Bun's `node` target, together with bunup's
     catch-all resolver, starts every CommonJS file with an unused
     require("node:module"). */
  target: 'browser',
  external: ['react', 'react-dom'],
  banner: "'use client';",
  onSuccess: declareEmptyEntry,
});
