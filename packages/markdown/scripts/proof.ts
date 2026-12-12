// Builds scripts/proof.md into a standalone page with the rehype plugin,
// as a docs site would: the theme and font stylesheets beside it, a light
// and dark switch, and nothing else. Open the page it prints to look at it.
//
//   bun scripts/proof.ts [--out <folder>]
//
// Needs `bun run build` first, for the stylesheets and fonts of
// @drawsmith/core. The folder is proof/ by default, which git ignores.

import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import rehypeStringify from 'rehype-stringify';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import { type DiagramEvent, rehypeDrawsmith } from '../src/index';

const HERE = import.meta.dir;

/** Where the page goes unless `--out` says otherwise. */
export const DEFAULT_OUT: string = join(HERE, '..', 'proof');

/* The page's own look: a column of text, colours from the theme's
   variables so the page and its diagrams switch together. */
const PAGE_CSS = `
body {
  margin: 0;
  background: var(--drawsmith-surface);
  color: var(--drawsmith-ink);
  font: 16px/1.6 var(--drawsmith-font);
}
main { max-width: 760px; margin: 0 auto; padding: 24px 16px 64px; }
header { display: flex; justify-content: flex-end; }
button {
  font: inherit;
  color: inherit;
  background: var(--drawsmith-background);
  border: 1px solid var(--drawsmith-muted);
  border-radius: 6px;
  padding: 4px 12px;
  cursor: pointer;
}
figure.drawsmith { margin: 24px 0; }
figure.drawsmith svg { display: block; border-radius: 8px; }
.drawsmith-note { color: var(--drawsmith-muted); font-size: 14px; }
pre { background: var(--drawsmith-background); padding: 12px; border-radius: 8px; overflow: auto; }
code { font-family: var(--drawsmith-font-mono); }
`;

/* The site's own switch, not part of any diagram: it sets the class that
   theme.css reads. */
const SWITCH = `
const button = document.getElementById('mode');
button.addEventListener('click', () => {
  const dark = document.documentElement.classList.toggle('dark');
  button.setAttribute('aria-pressed', String(dark));
});
`;

/** Builds the page into `out` and says what was drawn. */
export async function buildProof(
  out: string = DEFAULT_OUT
): Promise<{ page: string; events: DiagramEvent[] }> {
  const events: DiagramEvent[] = [];
  const markdown = readFileSync(join(HERE, 'proof.md'), 'utf8');
  const body = String(
    await unified()
      .use(remarkParse)
      .use(remarkRehype)
      .use(rehypeDrawsmith, {
        colors: 'page',
        cache: false,
        onDiagram: event => events.push(event),
      })
      .use(rehypeStringify)
      .process(markdown)
  );

  const require = createRequire(join(HERE, '..', 'package.json'));
  const themeCss = require.resolve('@drawsmith/core/theme.css');
  const fontsCss = require.resolve('@drawsmith/core/fonts.css');
  mkdirSync(out, { recursive: true });
  cpSync(themeCss, join(out, 'theme.css'));
  cpSync(fontsCss, join(out, 'fonts.css'));
  cpSync(join(dirname(fontsCss), 'fonts'), join(out, 'fonts'), {
    recursive: true,
  });

  const page = join(out, 'index.html');
  writeFileSync(
    page,
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Drawsmith in Markdown</title>
<link rel="stylesheet" href="./fonts.css">
<link rel="stylesheet" href="./theme.css">
<style>${PAGE_CSS}</style>
</head>
<body>
<main>
<header><button type="button" id="mode" aria-pressed="false">Dark mode</button></header>
${body}
</main>
<script>${SWITCH}</script>
</body>
</html>
`
  );
  return { page, events };
}

if (import.meta.main) {
  const at = process.argv.indexOf('--out');
  const out = at > 0 ? resolve(process.argv[at + 1] ?? '') : DEFAULT_OUT;
  const { page, events } = await buildProof(out);
  for (const e of events)
    console.log(`${e.status.padEnd(12)}${e.language} ${e.title ?? ''}`);
  console.log(`\nOpen ${page}`);
}
