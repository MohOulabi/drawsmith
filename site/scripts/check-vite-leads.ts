// Builds every example written as a React app made with Vite, outside
// Next.js, as a reader's own app builds it: each `site/examples/<name>/
// src/App.tsx` is rendered by the `src/main.tsx` of the first such example
// (`show-a-diagram`), put in the example's own `src/` folder, and built
// with Vite's own API under that example's `vite.config.ts`. So a lead
// that leans on something only Next.js gives (`next/*`, the site's `~/`
// alias, a server module) fails here, by its name.
//
// A lead that imports a Markdown page (`.mdx`) is built with the MDX
// plugin and the Markdown plugin, as its own `vite.config.ts` adds them,
// so each of its fences is drawn as a reader's build draws it.
//
// The one thing added to the template's configuration is the `@` alias
// into `registry/src`, which stands for the ready-made editor's files a
// reader copies into `src/components/lineweight` with the shadcn command,
// as the site's `tsconfig.json` does. An example's own stylesheet, which
// only `src/main.tsx` loads, is read as empty: it is the code that is
// proved here, and a stylesheet such as the ready-made editor's asks for
// Tailwind and the files the shadcn command copies.
//
// Part of the site's `check`. Run alone: `bun scripts/check-vite-leads.ts`
// from `site/`, or with names to build only those.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import remarkDrawsmith from '@drawsmith/markdown';
import mdx from '@mdx-js/rollup';
import { build, type Plugin } from 'vite';

const HERE = join(import.meta.dir, '..');
const EXAMPLES = join(HERE, 'examples');
const REGISTRY = join(HERE, '..', 'registry', 'src');

/** The example whose `src/main.tsx` and `vite.config.ts` every lead is
 *  built with. */
export const TEMPLATE = 'show-a-diagram';

/** The name the template's `src/main.tsx` takes inside each lead's own
 *  `src/`, so its `./App` is that lead's. */
const ENTRY = '__vite-lead-main.tsx';

/** Every example written as a Vite app: a folder with `src/App.tsx`. */
export function viteLeads(): string[] {
  return readdirSync(EXAMPLES)
    .filter(name => existsSync(join(EXAMPLES, name, 'src', 'App.tsx')))
    .sort();
}

/** Whether a module is one of the examples' own files, not a package's. */
function isExampleFile(id: string): boolean {
  return id.startsWith(`${EXAMPLES}/`) && !id.includes('/node_modules/');
}

/** The template's `src/main.tsx` as each lead's entry, an example's own
 *  stylesheet read as empty, and an example's own
 *  import of Node or of Next.js refused, which Vite would otherwise leave
 *  out of a page with a warning. */
function leadsPlugin(main: string): Plugin {
  return {
    name: 'drawsmith-vite-leads',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source.endsWith(ENTRY)) return source;
      if (
        importer &&
        isExampleFile(importer) &&
        /^(node:|next(\/|$)|fs$|path$)/.test(source)
      )
        this.error(
          `${importer.slice(EXAMPLES.length + 1)} imports ${source}, which a page made with Vite does not have`
        );
      if (
        importer &&
        isExampleFile(importer) &&
        source.startsWith('.') &&
        source.endsWith('.css')
      )
        return `\0empty-css:${source}`;
      return null;
    },
    load(id) {
      if (id.endsWith(ENTRY)) return main;
      if (id.startsWith('\0empty-css:')) return '';
      return null;
    },
  };
}

/** Builds the leads named with Vite, in one build. Throws what Vite
 *  throws. */
async function buildLeads(names: string[]): Promise<void> {
  const main = readFileSync(
    join(EXAMPLES, TEMPLATE, 'src', 'main.tsx'),
    'utf8'
  );
  await build({
    configFile: join(EXAMPLES, TEMPLATE, 'vite.config.ts'),
    root: join(EXAMPLES, TEMPLATE),
    logLevel: 'silent',
    plugins: [
      leadsPlugin(main),
      {
        enforce: 'pre',
        ...mdx({ remarkPlugins: [[remarkDrawsmith, { failure: 'throw' }]] }),
      },
    ],
    resolve: {
      alias: [
        {
          find: /^@\/components\/lineweight\/lib\//,
          replacement: `${join(REGISTRY, 'lib')}/`,
        },
        {
          find: /^@\/components\/lineweight\//,
          replacement: `${join(REGISTRY, 'components')}/`,
        },
        { find: /^@\//, replacement: `${REGISTRY}/` },
      ],
    },
    build: {
      write: false,
      minify: false,
      reportCompressedSize: false,
      chunkSizeWarningLimit: Number.POSITIVE_INFINITY,
      rolldownOptions: {
        input: Object.fromEntries(
          names.map(name => [name, join(EXAMPLES, name, 'src', ENTRY)])
        ),
      },
    },
  });
}

/** The first lines of an error, for the report. */
function said(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.split('\n').slice(0, 6).join('\n    ');
}

async function main(): Promise<void> {
  const asked = process.argv.slice(2).filter(a => !a.startsWith('-'));
  const leads = asked.length ? asked : viteLeads();
  for (const name of asked)
    if (!viteLeads().includes(name))
      throw new Error(`${name} has no src/App.tsx under site/examples`);
  const started = performance.now();
  try {
    await buildLeads(leads);
  } catch {
    // One build of them all stopped. Build each alone to name every one
    // that fails.
    const failed: string[] = [];
    for (const name of leads)
      try {
        await buildLeads([name]);
      } catch (error) {
        failed.push(`${name}: ${said(error)}`);
      }
    console.error(
      `✗ ${failed.length} of ${leads.length} examples written as a Vite app do not build with Vite:\n  ${failed.join('\n  ') || 'none alone, only together'}`
    );
    process.exit(1);
  }
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  console.log(
    `✓ the ${leads.length} examples written as a Vite app build with Vite from ${TEMPLATE}'s main.tsx and vite.config.ts, outside Next.js (${seconds} s): ${leads.join(', ')}`
  );
}

if (import.meta.main) await main();
