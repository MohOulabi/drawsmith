import { remarkDrawsmith } from '@drawsmith/markdown';
import { pageSchema } from 'fumadocs-core/source/schema';
import { defineConfig, defineDocs } from 'fumadocs-mdx/config';
import { z } from 'zod';
import { CODE_HIGHLIGHT } from './lib/code-highlight';
import { remarkMarkdownCode, remarkMarkdownLinks } from './lib/markdown/remark';
import { rehypeCodeNames } from './lib/rehype-code-names';
import { remarkCodeLinks } from './lib/remark-code-links';
import { remarkNamedColumns, remarkPageTitle } from './lib/remark-page-title';
import { remarkSiteUrl } from './lib/remark-site-url';

/* The docs are MDX files under content/docs, with the sidebar in their
   meta.json files. */
export const docs = defineDocs({
  dir: 'content/docs',
  docs: {
    schema: pageSchema.extend({
      /* The title block at the head of a page: plain facts. `packages`
         names what the page uses, `runs` where its code runs. */
      packages: z.array(z.string()).optional(),
      runs: z.string().optional(),
      /* What the page teaches sits on: the engine with no framework, the
         editing session, React, or the ready-made editor. */
      layer: z.enum(['engine', 'session', 'react', 'editor']).optional(),
      /* The apps its code is for, the one its examples lead with first:
         `[react]` a React app made with Vite, `[react, next]` that app
         with its Next.js files under In Next.js, `[server, react]` a
         Next.js app with its server files, the Vite app under In a Vite
         app, `[server]` code that runs on a server or a command line,
         `[plain]` a page made with Vite and no framework. A page without
         it has not been written for a Vite app yet (`lib/hosts.ts`). */
      hosts: z
        .array(z.enum(['react', 'next', 'server', 'plain']))
        .min(1)
        .optional(),
    }),
    /* The date of each page's last commit, for its Markdown version's
       `updated`, so that file changes only when the page does. */
    lastModified: true,
    postprocess: {
      /* Each page's Markdown, made from its own source, with the site's
         components given a Markdown form of their own
         (`lib/markdown/components.tsx`). An anchor with nothing in it
         (`<span id>`) and an MDX comment are left out of it. */
      includeProcessedMarkdown: {
        output: 'function',
        headingIds: false,
        filterElement: node =>
          node.type !== 'mdxFlowExpression' &&
          node.type !== 'mdxTextExpression' &&
          !(
            (node.type === 'mdxJsxFlowElement' ||
              node.type === 'mdxJsxTextElement') &&
            node.name === 'span' &&
            node.children.length === 0
          ),
      },
    },
  },
});

export default defineConfig({
  mdxOptions: {
    /* Fenced `mermaid` and `drawsmith` blocks are drawn by the product's
       own plugin when the site is built, as inline SVG coloured by the
       page's variables, so they follow light and dark with the rest of the
       page. A block the plugin cannot draw stops the build. A fence marked
       `nodraw` stays code and is coloured below. */
    /* The site's address goes into code first, before the install lines
       are split by package manager. */
    remarkPlugins: plugins => [
      /* The page's Markdown version takes its fences as written. */
      remarkMarkdownCode,
      remarkSiteUrl,
      ...plugins,
      remarkPageTitle,
      remarkNamedColumns,
      /* A code name with a reference entry links to it, on every page. */
      remarkCodeLinks,
      [remarkDrawsmith, { colors: 'page', failure: 'throw' }],
      /* Last, so the links it writes are the ones the page has. */
      remarkMarkdownLinks,
    ],
    rehypeCodeOptions: CODE_HIGHLIGHT,
    /* After the code is coloured, the names of the API in it link to
       their reference entries, as names in the prose do. */
    rehypePlugins: plugins => [...plugins, rehypeCodeNames],
    /* Every install line is shown for npm, pnpm and bun. */
    remarkNpmOptions: {
      persist: { id: 'package-manager' },
      packageManagers: [
        { name: 'npm', command: command => command },
        {
          name: 'pnpm',
          command: command =>
            command
              .replace(/^npm install\b/gm, 'pnpm add')
              .replace(/^npx\b/gm, 'pnpm dlx'),
        },
        {
          name: 'bun',
          command: command =>
            command
              .replace(/^npm install\b/gm, 'bun add')
              .replace(/^npx\b/gm, 'bunx'),
        },
      ],
    },
  },
});
