import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BunPlugin } from 'bun';
import { defineConfig } from 'bunup';
import { cleanDist, stripInternal } from '../../bunup.shared';

import {
  buildJsonSchema,
  serializeJsonSchema,
} from './src/schema/json-schema.build';
import { buildOpsJsonSchema } from './src/schema/ops-json-schema.build';
import { themeCss } from './src/theme/css';
import { DEFAULT_THEME } from './src/theme/theme';

/* Publishes the document's JSON Schema as dist/schema.json (the package's
   `./schema.json` export), generated from the zod schema with the doc
   comments of src/model/types.ts as its descriptions, and the JSON Schema
   of ops as dist/ops.schema.json (`./ops.schema.json`), described from
   src/ops/types.ts as well. */
function writeJsonSchemas(): void {
  const types = readFileSync(
    join(import.meta.dir, 'src/model/types.ts'),
    'utf8'
  );
  writeFileSync(
    join(import.meta.dir, 'dist/schema.json'),
    serializeJsonSchema(buildJsonSchema(types))
  );
  const ops = readFileSync(join(import.meta.dir, 'src/ops/types.ts'), 'utf8');
  writeFileSync(
    join(import.meta.dir, 'dist/ops.schema.json'),
    serializeJsonSchema(buildOpsJsonSchema(types, ops))
  );
}

/* Publishes the default theme's colours and fonts as dist/theme.css (the
   `./theme.css` export), from the same theme object the renderer embeds, so
   the stylesheet and the SVG can never disagree. */
function writeThemeCss(): void {
  writeFileSync(
    join(import.meta.dir, 'dist/theme.css'),
    themeCss(DEFAULT_THEME)
  );
}

/* The faces the text tables were built from, as the page must draw them:
   file name, CSS weight, CSS style. */
const FONT_FACES: [string, number, 'normal' | 'italic'][] = [
  ['InterArabic-Regular', 400, 'normal'],
  ['InterArabic-Medium', 500, 'normal'],
  ['InterArabic-SemiBold', 600, 'normal'],
  ['InterArabic-Bold', 700, 'normal'],
  ['InterArabic-Italic', 400, 'italic'],
];

/* Publishes the merged fonts as dist/fonts/*.woff2 with their licences, and
   dist/fonts.css (the `./fonts.css` export) declaring them as "Inter Arabic",
   the family the text tables measure. Labels are sized from those tables, so
   a page drawing with another font gets labels that do not fit their boxes.
   `swap` draws the fallback at once and the real face when it arrives, so a
   diagram is never invisible while its fonts load. The WOFF2 files are made
   from the TTFs by scripts/text/compress-fonts.py. */
function writeFonts(): void {
  const from = join(import.meta.dir, 'fonts');
  const to = join(import.meta.dir, 'dist/fonts');
  mkdirSync(to, { recursive: true });
  for (const [file] of FONT_FACES)
    copyFileSync(join(from, `${file}.woff2`), join(to, `${file}.woff2`));
  for (const license of ['Inter-OFL.txt', 'NotoSansArabic-OFL.txt'])
    copyFileSync(join(from, license), join(to, license));
  const rules = FONT_FACES.map(
    ([file, weight, style]) =>
      '@font-face {\n' +
      "  font-family: 'Inter Arabic';\n" +
      `  src: url('./fonts/${file}.woff2') format('woff2');\n` +
      `  font-weight: ${weight};\n` +
      `  font-style: ${style};\n` +
      '  font-display: swap;\n' +
      '}\n'
  );
  writeFileSync(
    join(import.meta.dir, 'dist/fonts.css'),
    '/* Drawsmith fonts: Inter 4.1 merged with Noto Sans Arabic 2.013, the\n' +
      '   faces Drawsmith measures labels with. SIL Open Font License 1.1, see\n' +
      '   fonts/Inter-OFL.txt and fonts/NotoSansArabic-OFL.txt. Generated; do\n' +
      '   not edit by hand. */\n' +
      rules.join('')
  );
}

function writeGenerated(): void {
  writeJsonSchemas();
  writeThemeCss();
  writeFonts();
}

/* Bun writes the absolute path of the source file in place of
   `import.meta.url` in CommonJS output. The layout module uses it only to
   start its worker in a browser page, which never loads the CommonJS build,
   so it is left undefined there. */
const noSourcePaths: BunPlugin = {
  name: 'no-source-paths',
  setup(build) {
    if (build.config.format === 'cjs')
      build.config.define = {
        ...build.config.define,
        'import.meta.url': 'undefined',
      };
  },
};

/* Layout loads the edge router only for documents it routes over boxes
   already placed, by a dynamic `import('../routing')`. Built, that import
   names the published entry, `@drawsmith/core/routing`, so it stays a
   separate file a page loads on first use (as elkjs is), and a page that
   draws only Mermaid never loads it. */
const routingOnDemand: BunPlugin = {
  name: 'routing-on-demand',
  setup(build) {
    build.onResolve({ filter: /^(\.\.\/)+routing$/ }, args =>
      args.importer.endsWith('/layout/layered.ts') ||
      args.importer.endsWith('/layout/layout-doc.ts') ||
      args.importer.endsWith('/layout/tree/layout-tree.ts')
        ? { path: '@drawsmith/core/routing', external: true }
        : undefined
    );
  },
};

/* Layout loads the layout keeper only for documents where some nodes have
   a place and some do not, by a dynamic `import('./arranged')`. Built, that
   import names the published entry, `@drawsmith/core/layout/arranged`, as
   routing's does. */
const arrangedOnDemand: BunPlugin = {
  name: 'arranged-on-demand',
  setup(build) {
    build.onResolve({ filter: /^\.\/arranged$/ }, args =>
      args.importer.endsWith('/layout/layout-doc.ts')
        ? { path: '@drawsmith/core/layout/arranged', external: true }
        : undefined
    );
  },
};

/* Layout loads the sequence, radial, tree and layered layouts only for the
   documents that use them, by a dynamic `import('./sequence')` and the
   like. Built, those imports name the published entries,
   `@drawsmith/core/layout/sequence` and the rest, as routing's does, so a
   page that draws only flowcharts never loads the sequence layout, and one
   that draws only documents with positions never loads ELK's glue. */
const PART_ENTRIES: Record<string, string> = {
  './layered': '@drawsmith/core/layout/layered',
  './sequence': '@drawsmith/core/layout/sequence',
  './radial': '@drawsmith/core/layout/radial',
  './tree': '@drawsmith/core/layout/tree',
};
const partsOnDemand: BunPlugin = {
  name: 'layout-parts-on-demand',
  setup(build) {
    build.onResolve(
      { filter: /^\.\/(layered|sequence|radial|tree)$/ },
      args => {
        const published = PART_ENTRIES[args.path];
        return published && args.importer.endsWith('/layout/layout-doc.ts')
          ? { path: published, external: true }
          : undefined;
      }
    );
  },
};

/* Reading Mermaid one type at a time (`./mermaid/load`) loads the reader
   for a type, by a dynamic `import('./read/<type>')`, once a header names
   it. Built, that import names the published entry,
   `@drawsmith/core/internal/mermaid/read/<type>`, as routing's does, so
   each reader stays a file of its own and a page that draws only
   flowcharts never loads the others. The entries are under `internal`
   because they exist only for that import and are not for hosts. */
const mermaidReadersOnDemand: BunPlugin = {
  name: 'mermaid-readers-on-demand',
  setup(build) {
    build.onResolve({ filter: /^\.\/read\/[a-z]+$/ }, args =>
      args.importer.endsWith('/mermaid/load.ts')
        ? {
            path: `@drawsmith/core/internal/mermaid/${args.path.slice(2)}`,
            external: true,
          }
        : undefined
    );
  },
};

/* The render entry draws through the published entries, by name: built,
   its relative imports of the modules behind them name those entries, so
   it adds only its own code, never changes how the other entries are split
   into shared files, and loads the font tables from their own entry. */
const RENDER_IMPORTS: Record<string, string> = {
  '../coerce': '@drawsmith/core',
  '../describe': '@drawsmith/core',
  '../font-set': '@drawsmith/core/font-set',
  '../shapes': '@drawsmith/core',
  '../layout': '@drawsmith/core/layout',
  '../mermaid': '@drawsmith/core/mermaid',
  '../svg': '@drawsmith/core/svg',
  '../text': '@drawsmith/core/text',
  '../text/faces/default': '@drawsmith/core/text/faces/default',
};
const renderByName: BunPlugin = {
  name: 'render-by-name',
  setup(build) {
    build.onResolve({ filter: /^\.\.\/[a-z/-]+$/ }, args => {
      const published = RENDER_IMPORTS[args.path];
      return published && args.importer.endsWith('/render/render.ts')
        ? { path: published, external: true }
        : undefined;
    });
  },
};

/* The font set (`./font-set`) measures through the text entry by name, so a
   page that has loaded `./text` loads its code once. */
const fontsByName: BunPlugin = {
  name: 'fonts-by-name',
  setup(build) {
    build.onResolve({ filter: /^\.\.\/text$/ }, args =>
      args.importer.includes('/src/font-set/')
        ? { path: '@drawsmith/core/text', external: true }
        : undefined
    );
  },
};

/* Each build writes its entries to dist/, keeping their path under src/
   whatever the set of entry points is, for browsers as well as Node. */
const shared = {
  sourceBase: './src',
  format: ['esm', 'cjs'] as ('esm' | 'cjs')[],
  /* Bun's `node` target, together with bunup's catch-all resolver, starts
     every CommonJS file with an unused require("node:module"). */
  target: 'browser' as const,
};

export default defineConfig([
  {
    name: 'core',
    /* The text module is its own entry point, and so is each font face, so a
     page that uses one weight loads one table. The main entry never loads a
     table. Strict validation is its own entry point too (`./validate`), so
     the main entry never loads zod, and so is everything that changes a
     document (`./edit`). Writing Mermaid (`./mermaid/write`) is apart from
     reading it, so a page that only reads never loads the writer. The layout
     worker is an entry of its own so a bundler can start it as a worker.
     Routing over placed boxes is its own entry, which layout loads on
     demand, and the router kept for editing another (`./routing/edit`), so a
     read-only page never loads it. The layout keeper, for documents where
     only some nodes have a place, is another entry layout loads on demand
     (`./layout/arranged`), and so are the layered, sequence, radial and tree
     layouts (`./layout/layered`, `./layout/sequence`, `./layout/radial`,
     `./layout/tree`). Hit testing and culling over a spatial index are
     their own entry (`./diagram-index`), so a page that shows a small diagram
     loads them only when it needs them. Drawing a source to an SVG string
     in one call (`./render`) holds Mermaid, layout and the renderer
     together, for servers and build steps, so it is an entry of its own. */
    entry: [
      'src/index.ts',
      'src/edit.ts',
      'src/schema/index.ts',
      'src/geometry/query.ts',
      'src/layout/index.ts',
      'src/layout/elk-worker.ts',
      'src/layout/arranged.ts',
      'src/layout/layered.ts',
      'src/layout/sequence/index.ts',
      'src/layout/radial/index.ts',
      'src/layout/tree/index.ts',
      'src/mermaid/index.ts',
      'src/mermaid/write/index.ts',
      'src/routing/index.ts',
      'src/render/index.ts',
      'src/routing/edit.ts',
      'src/svg/index.ts',
      'src/svg/selection.ts',
      'src/text/index.ts',
      'src/text/faces/400.ts',
      'src/text/faces/500.ts',
      'src/text/faces/600.ts',
      'src/text/faces/700.ts',
      'src/text/faces/400-italic.ts',
      'src/text/faces/default.ts',
    ],
    /* Without `sourceBase` the layout of dist/ follows the entries' common
     ancestor, which moves when an entry is added. */
    ...shared,
    /* bunup's own clean does not wait; see cleanDist. */
    clean: false,
    plugins: [
      cleanDist,
      stripInternal,
      noSourcePaths,
      routingOnDemand,
      arrangedOnDemand,
      partsOnDemand,
      renderByName,
    ],
    onSuccess: writeGenerated,
  },
  {
    /* Reading Mermaid one type at a time: the front end (`./mermaid/load`)
       and each type's reader (`./internal/mermaid/read/*`), which it
       loads on demand. A build of its own, so the readers share files only with
       each other: built beside `./mermaid`, the files `./mermaid` is made
       of would be cut along the readers' lines and its parsers and
       adapters interleaved, which gzips about 1 kB worse. A browser page
       loads one or the other, never both. */
    name: 'mermaid-load',
    entry: [
      'src/mermaid/load.ts',
      'src/mermaid/read/architecture.ts',
      'src/mermaid/read/class.ts',
      'src/mermaid/read/er.ts',
      'src/mermaid/read/flowchart.ts',
      'src/mermaid/read/mindmap.ts',
      'src/mermaid/read/sequence.ts',
      'src/mermaid/read/state.ts',
    ],
    ...shared,
    // The core build has already written dist/.
    clean: false,
    plugins: [stripInternal, mermaidReadersOnDemand],
  },
  {
    /* A host's own fonts: the font set (`./font-set`) and the builder of
       metric tables from a font file (`./text/build`), which the command
       line's `font add` runs. A build of their own, so adding them never
       changes how the core entries are split; a page that uses only the
       bundled font loads neither. */
    name: 'fonts',
    entry: ['src/font-set/index.ts', 'src/text/build/index.ts'],
    ...shared,
    clean: false,
    plugins: [stripInternal, fontsByName],
  },
]);
