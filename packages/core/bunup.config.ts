import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BunPlugin } from 'bun';
import { defineConfig } from 'bunup';
import { cleanDist, stripInternal } from '../../bunup.shared';

import { buildFileJsonSchema } from './src/schema/file-json-schema.build';
import {
  buildJsonSchema,
  serializeJsonSchema,
} from './src/schema/json-schema.build';
import { buildOpsJsonSchema } from './src/schema/ops-json-schema.build';
import { DEFAULT_FACES } from './src/text/faces/default';
import { themeCss } from './src/theme/css';
import { DEFAULT_THEME } from './src/theme/theme';

/* Publishes the document's JSON Schema as dist/schema.json (the package's
   `./schema.json` export), generated from the zod schema with the doc
   comments of src/model/types.ts as its descriptions, and the JSON Schema
   of ops as dist/ops.schema.json (`./ops.schema.json`), described from
   src/ops/types.ts as well, and the JSON Schema of a file of pages as
   dist/file.schema.json (`./file.schema.json`), described from
   src/file/types.ts, which names the document's schema for each page. */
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
  const file = readFileSync(join(import.meta.dir, 'src/file/types.ts'), 'utf8');
  writeFileSync(
    join(import.meta.dir, 'dist/file.schema.json'),
    serializeJsonSchema(buildFileJsonSchema(file))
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

/* The default faces' files by weight. Each face is Fustat, with Inter
   Arabic behind it for Greek, Cyrillic and the symbols Fustat lacks. */
const FACE_FILES: Record<number, string> = {
  400: 'Regular',
  500: 'Medium',
  600: 'SemiBold',
  700: 'Bold',
};

/* Publishes the default family's files as dist/fonts/*.woff2 with their
   licences, and dist/fonts.css (the `./fonts.css` export) declaring them
   as the text tables measure them: "Fustat" for every code point its
   table measures, and "Inter Arabic", the family after it in the theme's
   stack, for the code points its table measures (Greek, Cyrillic and some
   symbols), each file with the `unicode-range` of its table, so a page
   draws each character in the face it was measured in and loads the
   second file only when a label needs it. Labels are sized from those
   tables, so a page drawing with another font gets labels that do not fit
   their boxes. Fustat has no italic: a browser slants the upright face,
   which keeps its advances. `swap` draws the fallback at once and the real
   face when it arrives, so a diagram is never invisible while its fonts
   load. The files are made by scripts/text/build-fonts.ts. */
function writeFonts(): void {
  const from = join(import.meta.dir, 'fonts');
  const to = join(import.meta.dir, 'dist/fonts');
  mkdirSync(to, { recursive: true });
  const rules: string[] = [];
  for (const face of DEFAULT_FACES) {
    const name = FACE_FILES[face.weight];
    const ranges = face.unicodeRange ?? [];
    const files = [`Fustat-${name}.woff2`, `InterArabicFallback-${name}.woff2`];
    const families = ['Fustat', 'Inter Arabic'];
    files.forEach((file, i) => {
      copyFileSync(join(from, file), join(to, file));
      rules.push(
        '@font-face {\n' +
          `  font-family: '${families[i]}';\n` +
          `  src: url('./fonts/${file}') format('woff2');\n` +
          `  font-weight: ${face.weight};\n` +
          '  font-style: normal;\n' +
          '  font-display: swap;\n' +
          `  unicode-range: ${(ranges[i] ?? '').replace(/,/g, ', ')};\n` +
          '}\n'
      );
    });
  }
  for (const license of [
    'Fustat-OFL.txt',
    'Inter-OFL.txt',
    'NotoSansArabic-OFL.txt',
  ])
    copyFileSync(join(from, license), join(to, license));
  /* The monospace set's files (`./font-set/mono`), which only that entry
     names: WOFF2 for pages, TrueType for PNG and PDF. */
  for (const file of MONO_FILES) copyFileSync(join(from, file), join(to, file));
  writeFileSync(
    join(import.meta.dir, 'dist/fonts.css'),
    '/* Drawsmith fonts: Fustat 1.010, and Inter 4.1 merged with Noto Sans\n' +
      '   Arabic 2.013 for what Fustat lacks, the faces Drawsmith measures\n' +
      '   labels with. SIL Open Font License 1.1, see fonts/Fustat-OFL.txt,\n' +
      '   fonts/Inter-OFL.txt and fonts/NotoSansArabic-OFL.txt. Generated; do\n' +
      '   not edit by hand. */\n' +
      rules.join('')
  );
}

/* The files of the monospace set, with their licence. */
const MONO_FILES: readonly string[] = [
  'CascadiaMono-Regular.woff2',
  'CascadiaMono-Regular.ttf',
  'CascadiaMono-Medium.woff2',
  'CascadiaMono-Medium.ttf',
  'CascadiaMono-SemiBold.woff2',
  'CascadiaMono-SemiBold.ttf',
  'CascadiaMono-Bold.woff2',
  'CascadiaMono-Bold.ttf',
  'CascadiaMono-OFL.txt',
];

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
   import names the published entry,
   `@drawsmith/core/internal/layout/arranged`, as routing's does. The entry
   is under `internal` because it exists only for that import and is not
   for hosts. */
const arrangedOnDemand: BunPlugin = {
  name: 'arranged-on-demand',
  setup(build) {
    build.onResolve({ filter: /^\.\/arranged$/ }, args =>
      args.importer.endsWith('/layout/layout-doc.ts')
        ? { path: '@drawsmith/core/internal/layout/arranged', external: true }
        : undefined
    );
  },
};

/* Layout loads the sequence, radial, tree and layered layouts only for the
   documents that use them, by a dynamic `import('./sequence')` and the
   like. Built, those imports name the published entries,
   `@drawsmith/core/internal/layout/sequence` and the rest, as routing's
   does, so a page that draws only flowcharts never loads the sequence
   layout, and one that draws only documents with positions never loads
   ELK's glue. The entries are under `internal` because they exist only for
   those imports and are not for hosts. */
const PART_ENTRIES: Record<string, string> = {
  './layered': '@drawsmith/core/internal/layout/layered',
  './sequence': '@drawsmith/core/internal/layout/sequence',
  './radial': '@drawsmith/core/internal/layout/radial',
  './tree': '@drawsmith/core/internal/layout/tree',
  './regions': '@drawsmith/core/internal/layout/regions',
};
const partsOnDemand: BunPlugin = {
  name: 'layout-parts-on-demand',
  setup(build) {
    build.onResolve(
      { filter: /^\.\/(layered|sequence|radial|tree|regions)$/ },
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
    build.onResolve({ filter: /^\.\/read\/[a-z0-9]+$/ }, args =>
      args.importer.endsWith('/mermaid/load.ts')
        ? {
            path: `@drawsmith/core/internal/mermaid/${args.path.slice(2)}`,
            external: true,
          }
        : undefined
    );
  },
};

/* Reading PlantUML one type at a time (`./plantuml/load`) loads a type's
   reader by a dynamic `import('./read/<name>')`. Built, that import names
   the published entry, `@drawsmith/core/internal/plantuml/read/<name>`, as
   the Mermaid readers' do. */
const plantumlReadersOnDemand: BunPlugin = {
  name: 'plantuml-readers-on-demand',
  setup(build) {
    build.onResolve({ filter: /^\.\/read\/[a-z0-9]+$/ }, args =>
      args.importer.endsWith('/plantuml/load.ts')
        ? {
            path: `@drawsmith/core/internal/plantuml/${args.path.slice(2)}`,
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
  '../parts': '@drawsmith/core',
  '../shapes': '@drawsmith/core',
  '../layout': '@drawsmith/core/layout',
  '../mermaid': '@drawsmith/core/mermaid',
  '../svg': '@drawsmith/core/svg',
  '../text': '@drawsmith/core/text',
  '../theme': '@drawsmith/core/theme',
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

/* Reading draw.io files (`./drawio`), files of pages (`./file`) and JSON
   text (`./json`) use the main entry for the little each shares with it (repairing a document,
   and for draw.io the limits and the link rule), by name: built, their
   imports of `../index` name `@drawsmith/core`, so each adds only its own
   code and a page that never reads such a text never loads it. */
const mainByName: BunPlugin = {
  name: 'main-by-name',
  setup(build) {
    build.onResolve({ filter: /^\.\.\/index$/ }, args =>
      args.importer.includes('/src/drawio/') ||
      args.importer.includes('/src/file/') ||
      args.importer.includes('/src/json/')
        ? { path: '@drawsmith/core', external: true }
        : undefined
    );
  },
};

/* What moves down when an edit makes a node taller (`./make-room`) reads
   the document through the drawing, document and editing entries, by
   name: built, its imports of `../svg`, `../document` and `../edit` name
   those entries, so it adds
   only its own code, and an editor that does not make room never loads
   it. */
const makeRoomByName: BunPlugin = {
  name: 'make-room-by-name',
  setup(build) {
    build.onResolve({ filter: /^\.\.\/(svg|document|edit)$/ }, args =>
      args.importer.includes('/src/make-room/')
        ? { path: `@drawsmith/core/${args.path.slice(3)}`, external: true }
        : undefined
    );
  },
};

/* Writing draw.io files (`./drawio/write`) lays a document out and draws
   nothing, through the render, drawing, document and theme entries, by
   name: built, its imports of `../../render`, `../../svg`,
   `../../document` and `../../theme` name `@drawsmith/core/render`,
   `@drawsmith/core/svg`, `@drawsmith/core/document` and
   `@drawsmith/core/theme`, so it adds only its own code and the reader's
   tables. */
const DRAWIO_WRITE_IMPORTS: Record<string, string> = {
  '../../render': '@drawsmith/core/render',
  '../../svg': '@drawsmith/core/svg',
  '../../document': '@drawsmith/core/document',
  '../../theme': '@drawsmith/core/theme',
};
const drawioWriteByName: BunPlugin = {
  name: 'drawio-write-by-name',
  setup(build) {
    build.onResolve({ filter: /^\.\.\/\.\.\/[a-z]+$/ }, args => {
      const published = DRAWIO_WRITE_IMPORTS[args.path];
      return published && args.importer.includes('/src/drawio/write/')
        ? { path: published, external: true }
        : undefined;
    });
  },
};

/* The monospace set (`./font-set/mono`) names its files by literal URLs
   beside itself: `../../fonts/` in the source, where the package's fonts
   folder is, and `../fonts/` once built to dist/font-set/mono.js, where
   the core build copies them to dist/fonts. It makes its set with the
   font set entry, by name, so it adds only its tables. In CommonJS there
   is no `import.meta`, so there it names a constant the banner sets from
   `__filename`. */
const MONO_URL = '__drawsmithMonoUrl';
const monoBuilt: BunPlugin = {
  name: 'mono-built',
  setup(build) {
    build.onLoad({ filter: /\/src\/font-set\/mono\.ts$/ }, async args => ({
      contents: (await Bun.file(args.path).text()).replaceAll(
        "'../../fonts/",
        "'../fonts/"
      ),
      loader: 'ts',
    }));
    build.onResolve({ filter: /^\.\/index$/ }, args =>
      args.importer.endsWith('/src/font-set/mono.ts')
        ? { path: '@drawsmith/core/font-set', external: true }
        : undefined
    );
    if (build.config.format === 'cjs')
      build.config.define = {
        ...build.config.define,
        'import.meta.url': MONO_URL,
      };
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
     (`./internal/layout/arranged`), and so are the layered, sequence, radial
     and tree layouts (`./internal/layout/layered`,
     `./internal/layout/sequence`, `./internal/layout/radial`,
     `./internal/layout/tree`), and the layout of a document with regions
     whose rule seats their members (`./internal/layout/regions`). Hit testing and culling over a spatial index are
     their own entry (`./diagram-index`), so a page that shows a small diagram
     loads them only when it needs them. A document read as a graph, for a
     program that runs what is drawn, is another (`./graph`), and so are
     the helpers for writing a diagram kind (`./kind-kit`), the check of
     one with no browser (`./kind-kit/test`), and the
     library's own kinds as objects (`./kinds`), which only an editor
     loads. Drawing a source to an SVG string
     in one call (`./render`) holds Mermaid, layout and the renderer
     together, for servers and build steps, so it is an entry of its own.
     The theme (`./theme`) is an entry beside the drawing entry, built with
     it so the two share the theme's code, and a page that loads both
     loads it once. The questions asked of a document with no drawing
     (`./document`) are another, built here so the drawing, the diagram
     index and the editing entry share one copy of each answer. */
    entry: [
      'src/index.ts',
      'src/edit.ts',
      'src/document/index.ts',
      'src/schema/index.ts',
      'src/geometry/query.ts',
      'src/graph/index.ts',
      'src/kind-kit/index.ts',
      'src/kind-kit/test.ts',
      'src/kinds/own/index.ts',
      'src/layout/index.ts',
      'src/layout/elk-worker.ts',
      'src/layout/arranged.ts',
      'src/layout/layered.ts',
      'src/layout/sequence/index.ts',
      'src/layout/radial/index.ts',
      'src/layout/tree/index.ts',
      'src/layout/regions.ts',
      'src/mermaid/index.ts',
      'src/mermaid/write/index.ts',
      'src/routing/index.ts',
      'src/render/index.ts',
      'src/routing/edit.ts',
      'src/svg/index.ts',
      'src/svg/selection.ts',
      'src/theme/public.ts',
      'src/text/index.ts',
      'src/text/faces/400.ts',
      'src/text/faces/500.ts',
      'src/text/faces/600.ts',
      'src/text/faces/700.ts',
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
      'src/mermaid/read/c4.ts',
      'src/mermaid/read/class.ts',
      'src/mermaid/read/er.ts',
      'src/mermaid/read/flowchart.ts',
      'src/mermaid/read/journey.ts',
      'src/mermaid/read/kanban.ts',
      'src/mermaid/read/mindmap.ts',
      'src/mermaid/read/requirement.ts',
      'src/mermaid/read/sequence.ts',
      'src/mermaid/read/state.ts',
      'src/mermaid/read/timeline.ts',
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
  {
    /* The monospace font set (`./font-set/mono`), once for each module
       format: a build of its own, so its files are named from where it is
       written and nothing else loads it. */
    name: 'mono-esm',
    entry: ['src/font-set/mono.ts'],
    ...shared,
    format: ['esm'],
    clean: false,
    plugins: [stripInternal, monoBuilt],
  },
  {
    name: 'mono-cjs',
    entry: ['src/font-set/mono.ts'],
    ...shared,
    format: ['cjs'],
    clean: false,
    plugins: [stripInternal, monoBuilt],
    banner: `const ${MONO_URL} = require('node:url').pathToFileURL(__filename).href;`,
  },
  {
    /* Reading PlantUML with every type's reader (`./plantuml`): a build of
       its own, so it never changes how the core entries are split. It
       holds the Mermaid adapters it hands its trees to. */
    name: 'plantuml',
    entry: ['src/plantuml/index.ts'],
    ...shared,
    clean: false,
    plugins: [stripInternal],
  },
  {
    /* Reading PlantUML one type at a time: the front end
       (`./plantuml/load`) and each reader
       (`./internal/plantuml/read/*`), which it loads on demand. A build of
       its own for the reason the Mermaid readers have one. */
    name: 'plantuml-load',
    entry: [
      'src/plantuml/load.ts',
      'src/plantuml/read/activity.ts',
      'src/plantuml/read/boxes.ts',
      'src/plantuml/read/class.ts',
      'src/plantuml/read/er.ts',
      'src/plantuml/read/sequence.ts',
      'src/plantuml/read/state.ts',
      'src/plantuml/read/tree.ts',
    ],
    ...shared,
    clean: false,
    plugins: [stripInternal, plantumlReadersOnDemand],
  },
  {
    /* Reading draw.io files: a build of its own, so it never changes how
       the core entries are split, and shares no file with them. */
    name: 'drawio',
    entry: ['src/drawio/index.ts'],
    ...shared,
    clean: false,
    plugins: [stripInternal, mainByName],
  },
  {
    /* Making room below a node that grew: a build of its own, so it never
       changes how the core entries are split. */
    name: 'make-room',
    entry: ['src/make-room/index.ts'],
    ...shared,
    clean: false,
    plugins: [stripInternal, makeRoomByName],
  },
  {
    /* A file of pages, each a whole document: a build of its own, reaching
       the main entry by its published name for `coerceDoc`, so it adds only
       the envelope's code and never changes how the core entries are
       split. Only a host that opens or saves files of pages loads it. */
    name: 'file',
    entry: ['src/file/index.ts'],
    ...shared,
    clean: false,
    plugins: [stripInternal, mainByName],
  },
  {
    /* Reading a document written as JSON text, whole or as it arrives: a
       build of its own, reaching the main entry by its published name, so
       it adds only its own code and never changes how the core entries
       are split. The viewer and an editor that is written into load it on
       demand. */
    name: 'json',
    entry: ['src/json/index.ts'],
    ...shared,
    clean: false,
    plugins: [stripInternal, mainByName],
  },
  {
    /* Merging text that arrives with what a person did: a build of its
       own, which only an editor that is written into loads. Matching an
       answer that extends the canvas (`./stream/extend`) is an entry of
       its own, loaded only by a writing that extends. */
    name: 'stream',
    entry: ['src/stream/index.ts', 'src/stream/extend.ts'],
    ...shared,
    clean: false,
    plugins: [stripInternal],
  },
  {
    /* Writing draw.io files: a build of its own, so a page that only reads
       them never loads the writer, and the reader's build is not split
       along the tables the two share. */
    name: 'drawio-write',
    entry: ['src/drawio/write/index.ts'],
    ...shared,
    clean: false,
    plugins: [stripInternal, drawioWriteByName],
  },
]);
