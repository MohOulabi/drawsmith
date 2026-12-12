/*
 * Which app the code of a docs page is for. A page says so in its front
 * matter as `hosts`: the first is the app its examples lead with. The
 * default is a React app made with Vite (`react`). Next.js (`next`) comes
 * second, under a section headed In Next.js, on the pages of
 * `NEXT_SECTION_PAGES` only. A page whose feature needs a server leads
 * with a Next.js app and its server files (`server`), and is one of
 * `SERVER_LEADS`. The site's check holds every page that has `hosts` to
 * these lists (`hostProblems` in `scripts/check-docs.ts`), and the
 * page's Markdown says in its first line which app its code is for.
 */

/** An app a page's code is for. `plain` is a page made with Vite and no
 *  framework, for the page whose point is to need none. */
export type PageHost = 'react' | 'next' | 'server' | 'plain';

/** The pages, by their file under `content/docs`, whose lead example is a
 *  Next.js app with its server files, each with the reason. Their client
 *  files in a Vite app come second, under In a Vite app. */
export const SERVER_LEADS: Readonly<Record<string, string>> = {
  'guides/server.mdx':
    'the page is about HTML drawn with no script in the browser',
  'guides/export-server.mdx': 'a PNG made on the server is the feature',
  'guides/model-output.mdx':
    'the model’s key must stay on a server, so a route is part of the feature',
  'guides/workflow-save.mdx': 'saving a workflow to a store',
  'guides/cli.mdx': 'command line and Node scripts, with no page',
  'guides/ci.mdx': 'command line and Node scripts, with no page',
};

/** The pages, by their file under `content/docs`, that show the Next.js
 *  files of their lead example under In Next.js. Every other page leaves
 *  Next.js to the one page that shows the same app in Next.js. */
export const NEXT_SECTION_PAGES: readonly string[] = [
  'learn/export.mdx',
  'learn/save-to-your-server.mdx',
  'guides/from-your-data.mdx',
  'guides/large-diagrams.mdx',
  'guides/permissions.mdx',
  'guides/ready-made-editor.mdx',
  'guides/pages.mdx',
  'guides/markdown.mdx',
  'guides/export-pdf.mdx',
  'guides/fonts.mdx',
  'guides/export-server.mdx',
  'guides/save-and-load.mdx',
  'guides/check.mdx',
  'guides/editor-model-answer.mdx',
];

/** The heading of the section that holds a page's Next.js files. */
export const NEXT_HEADING = 'In Next.js';

/** The heading of the section that holds a server-led page's Vite app. */
export const VITE_HEADING = 'In a Vite app';

/** The first line of a page's Markdown: which app its code is for. */
export function hostLine(hosts: readonly PageHost[]): string {
  if (hosts[0] === 'plain')
    return 'Code on this page is a page made with Vite and no framework.';
  if (hosts[0] === 'server')
    return hosts.includes('react')
      ? `Code on this page is a Next.js app with the files that run on its server. The same client files in a React app made with Vite are under ${VITE_HEADING}.`
      : 'Code on this page runs on a server or from the command line, with no page of its own.';
  return hosts.includes('next')
    ? `Code on this page is a React app made with Vite. Files for Next.js are under ${NEXT_HEADING}.`
    : 'Code on this page is a React app made with Vite.';
}
