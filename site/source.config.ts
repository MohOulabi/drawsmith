import { remarkDrawsmith } from '@drawsmith/markdown';
import { pageSchema } from 'fumadocs-core/source/schema';
import { defineConfig, defineDocs } from 'fumadocs-mdx/config';
import { z } from 'zod';
import { CODE_HIGHLIGHT } from './lib/code-highlight';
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
      /* A page that has moved: its old address, kept so links to it
         still work, sends the reader on to this one. */
      moved: z.string().optional(),
    }),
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
      remarkSiteUrl,
      ...plugins,
      remarkPageTitle,
      remarkNamedColumns,
      /* A code name with a reference entry links to it, on every page. */
      remarkCodeLinks,
      [remarkDrawsmith, { colors: 'page', failure: 'throw' }],
    ],
    rehypeCodeOptions: CODE_HIGHLIGHT,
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
