import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/* The repository's script tests. Some of them load the registry's own
   modules, which reach each other through the `@/` alias a host sets up
   when it copies them, so the alias is set here as the gallery sets it,
   and some the site's, which use the site's `~/`. */
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('../registry/src', import.meta.url)),
      // The site's own modules reach each other through `~/`.
      '~': fileURLToPath(new URL('../site', import.meta.url)),
    },
  },
  test: {
    dir: fileURLToPath(new URL('.', import.meta.url)),
  },
});
