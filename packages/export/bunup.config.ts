import type { BunPlugin } from 'bun';
import { defineConfig } from 'bunup';
import { cleanDist } from '../../bunup.shared';
import { writeFonts } from './scripts/lib/fonts';

/* The server entry finds its fonts beside itself through
   `import.meta.url`. In CommonJS there is no `import.meta`, and Bun would
   write the absolute path of the source file in its place, so there it
   names a constant the banner below sets from `__filename`. */
const MODULE_URL = '__drawsmithModuleUrl';
const moduleUrlInCjs: BunPlugin = {
  name: 'module-url-in-cjs',
  setup(build) {
    build.config.define = {
      ...build.config.define,
      'import.meta.url': MODULE_URL,
    };
  },
};

/* The wasm entry finds resvg's wasm file through `import.meta.resolve`,
   which CommonJS does not have: there it is left undefined, and the host
   passes the module. */
const noImportMetaInCjs: BunPlugin = {
  name: 'no-import-meta-in-cjs',
  setup(build) {
    if (build.config.format === 'cjs')
      build.config.define = {
        ...build.config.define,
        'import.meta.resolve': 'undefined',
      };
  },
};

const server = {
  entry: ['src/node/index.ts'],
  sourceBase: './src',
  target: 'node' as const,
  clean: false,
};

/* The PDF entry finds the bundled fonts beside itself through
   `import.meta.url` too, in pages as on servers, so it is built for the
   browser. In CommonJS, which only servers load, the constant the banner
   sets from `__filename` stands in for it. */
const PDF_URL = '__drawsmithPdfUrl';
const pdfUrlInCjs: BunPlugin = {
  name: 'pdf-url-in-cjs',
  setup(build) {
    build.config.define = {
      ...build.config.define,
      'import.meta.url': PDF_URL,
    };
  },
};

const pdf = {
  entry: ['src/pdf/index.ts'],
  sourceBase: './src',
  target: 'browser' as const,
  clean: false,
};

export default defineConfig([
  {
    name: 'pure',
    /* The flattener is the main entry. Workers and edge runtimes (resvg's
       wasm build, an optional peer) and pages (the browser's canvas) have
       an entry each, so a page that only flattens never loads them, nor any
       font. */
    entry: ['src/index.ts', 'src/wasm/index.ts', 'src/browser/index.ts'],
    sourceBase: './src',
    format: ['esm', 'cjs'],
    /* For browsers and workers as well as Node. */
    target: 'browser',
    /* bunup's own clean does not wait; see cleanDist. */
    clean: false,
    plugins: [cleanDist, noImportMetaInCjs],
  },
  /* PDF, built on its own so none of its code is shared with the
     entries that do not load it. */
  { name: 'pdf-esm', ...pdf, format: ['esm'] },
  {
    name: 'pdf-cjs',
    ...pdf,
    format: ['cjs'],
    plugins: [pdfUrlInCjs],
    banner: `const ${PDF_URL} = typeof __filename === 'string' ? require('node:url').pathToFileURL(__filename).href : undefined;`,
  },
  /* The server entry, which reads files and loads resvg's native binding,
     is built for Node, once for each module format. */
  { name: 'node-esm', ...server, format: ['esm'] },
  {
    name: 'node-cjs',
    ...server,
    format: ['cjs'],
    plugins: [moduleUrlInCjs],
    banner: `const ${MODULE_URL} = require('node:url').pathToFileURL(__filename).href;`,
    /* The fonts the PNG entries draw with, with their licences. */
    onSuccess: () => {
      writeFonts();
    },
  },
]);
