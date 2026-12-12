// Holds each docs page's Markdown version to the page, on the built site:
//
// - every docs page has its `.md` beside it, with the page's title and
//   every heading the page has, in the same order;
// - every file a code block of the page names is in the `.md` under the
//   same name, and an example's file with the same text (by a hash of the
//   file as its Copy button gives it);
// - every name a reference table or entry of the page shows is in it;
// - no component, notation of the site's or address token is left in it;
// - `/llms.txt` lists every page's Markdown once and nothing else, and
//   the files of whole pages it names (`/llms/<name>.txt`) hold every
//   page once between them, each after one page break, each file within
//   `LLMS_PART_MAX_BYTES` in `llms-limit.ts`.
//
// Part of `bun run check` (`check.ts`), on the build in `out/`.

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { readFile } from '../lib/code-notation.ts';
import { leftOver, outsideCode } from '../lib/markdown/left-over.ts';
import { LLMS_PART_MAX_BYTES } from '../lib/markdown/llms-limit.ts';
import { SITE } from '../lib/site.ts';
import { fileFor } from './serve.ts';

const HERE = join(import.meta.dir, '..');
const OUT = join(HERE, 'out');
const EXAMPLES = join(HERE, 'examples');

/** HTML text with its tags taken out and its entities read. */
function textOf(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/** A heading as compared: its letters alone, so code marks, counts and
 *  the page's small tags do not count. */
function key(text: string): string {
  return text.toLowerCase().replace(/[^a-z]/g, '');
}

function hash(text: string): string {
  return createHash('sha256').update(text.replace(/\n+$/, '')).digest('hex');
}

/** The part of a built page that is the page itself. */
function articleOf(html: string): string {
  const at = html.indexOf('<article class="page"');
  const end = html.indexOf('</article>', at);
  return at < 0 ? '' : html.slice(at, end < 0 ? undefined : end);
}

/** Where each element opened by `open` starts and ends, counting the
 *  elements of its tag inside it. */
function ranges(html: string, open: RegExp, tag: string): [number, number][] {
  const out: [number, number][] = [];
  const tags = new RegExp(`<(/?)${tag}\\b`, 'g');
  for (const m of html.matchAll(open)) {
    let depth = 0;
    tags.lastIndex = m.index;
    for (let t = tags.exec(html); t; t = tags.exec(html)) {
      depth += t[1] ? -1 : 1;
      if (depth === 0) {
        out.push([m.index, t.index]);
        break;
      }
    }
  }
  return out;
}

/** The page without what its live examples draw, whose own headings and
 *  words are the running example's, not the page's. */
function withoutResults(article: string): string {
  let out = article;
  for (const [from, to] of ranges(
    article,
    /<div class="example-result/g,
    'div'
  ).reverse())
    out = out.slice(0, from) + out.slice(to);
  return out;
}

/** The headings of a page's HTML, levels one to four. */
function htmlHeadings(article: string): string[] {
  return [
    ...withoutResults(article).matchAll(/<h([1-4])\b[^>]*>([\s\S]*?)<\/h\1>/g),
  ]
    .map(m => key(textOf(m[2] ?? '')))
    .filter(Boolean);
}

/** The headings of a Markdown file, outside its code. */
function markdownHeadings(markdown: string): string[] {
  return [...outsideCode(markdown).matchAll(/^#{1,4} (.+)$/gm)]
    .map(m => key(m[1] ?? ''))
    .filter(Boolean);
}

/** The blocks of a Markdown file, by the name in their fence. */
function markdownFiles(markdown: string): Map<string, string[]> {
  const files = new Map<string, string[]>();
  for (const m of markdown.matchAll(
    /^(`{3,})[^\n]*?title="((?:[^"\\]|\\.)*)"\n([\s\S]*?)\n\1[ \t]*$/gm
  )) {
    const name = JSON.parse(`"${m[2] ?? ''}"`) as string;
    files.set(name, [...(files.get(name) ?? []), m[3] ?? '']);
  }
  return files;
}

/** Whether `inner` comes in `outer` in order, not always side by side. */
function inOrder(inner: string[], outer: string[]): string | undefined {
  let at = 0;
  for (const item of inner) {
    const found = outer.indexOf(item, at);
    if (found < 0) return item;
    at = found + 1;
  }
  return undefined;
}

/** The file of `site/examples` a block names, if it is one: inside the
 *  folder of the example it is part of, or on its own. */
function exampleFile(
  name: string,
  example: string | undefined
): string | undefined {
  const tries = [
    ...(example ? [join(EXAMPLES, example, name)] : []),
    join(EXAMPLES, name),
  ];
  return tries.find(p => existsSync(p) && statSync(p).isFile());
}

function langOf(file: string): string {
  return file.slice(file.lastIndexOf('.') + 1);
}

/** What is wrong with one page's Markdown, against its HTML. */
export function markdownProblems(path: string, html: string): string[] {
  const file = join(OUT, `${path}.md`);
  if (!existsSync(file)) return [`${path}: no ${path}.md`];
  const markdown = readFileSync(file, 'utf8');
  const problems: string[] = [];
  const article = articleOf(html);
  const title = /<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(article)?.[1];
  if (!title || !markdown.includes(`\n# ${textOf(title)}\n`))
    problems.push(`${path}: the title is not its first heading`);
  const missing = inOrder(htmlHeadings(article), markdownHeadings(markdown));
  if (missing)
    problems.push(
      `${path}: the heading "${missing}" is missing or out of order`
    );
  // Every named block, and an example's file with the same text.
  const blocks = markdownFiles(markdown);
  const examples = ranges(article, /<section class="example/g, 'section');
  let example: string | undefined;
  for (const m of article.matchAll(
    /data-example="([^"]+)"|<figure class="code-block"[^>]*?data-file="([^"]*)"/g
  )) {
    if (m[1]) {
      example = m[1];
      continue;
    }
    const inExample = examples.some(([a, b]) => m.index > a && m.index < b);
    const name = textOf(m[2] ?? '');
    const found = blocks.get(name);
    if (!found?.length) {
      problems.push(`${path}: no block named ${name}`);
      continue;
    }
    // A file an example shows whole is the file as it is. A block cut
    // from a file elsewhere on the page is only named.
    const disk = inExample ? exampleFile(name, example) : undefined;
    if (!disk) continue;
    const code = readFile(
      readFileSync(disk, 'utf8').replace(/\n$/, ''),
      langOf(name),
      name
    ).code;
    if (!found.some(text => hash(text) === hash(code)))
      problems.push(`${path}: ${name} is not the file as it is`);
  }
  // Every name a reference entry or table shows.
  // The Markdown's own text: a link read as its words, as the page's
  // table cell reads it.
  const plain = markdown
    .replace(/\[([^\]]*)\]\([^)\s]*\)/g, '$1')
    .replace(/`/g, '')
    .replace(/\\\|/g, '|')
    .replace(/\s+/g, ' ');
  const names = [
    ...[...article.matchAll(/data-api="([^"]+)"/g)].map(m => m[1] ?? ''),
    ...[
      ...article.matchAll(/<table class="reference-table">[\s\S]*?<\/table>/g),
    ].flatMap(t =>
      [
        ...(t[0] ?? '').matchAll(/<tr\b[^>]*>\s*<td\b[^>]*>([\s\S]*?)<\/td>/g),
      ].map(r =>
        textOf(r[1] ?? '')
          .replace(/\s+/g, ' ')
          .trim()
      )
    ),
  ];
  for (const name of names)
    if (name && !plain.includes(name))
      problems.push(`${path}: the row or entry ${name} is missing`);
  for (const left of leftOver(markdown))
    problems.push(`${path}: ${left} is left in it`);
  return problems;
}

/** The docs pages with a Markdown version: all but the old addresses
 *  (`lib/moved.ts`), which only lead on. */
export function markdownPagesOf(pages: Map<string, string>): string[] {
  return [...pages.entries()]
    .filter(
      ([path, html]) =>
        (path === '/docs' || path.startsWith('/docs/')) &&
        !/data-moved-to="/.test(html)
    )
    .map(([path]) => path);
}

/** The sizes of the files of whole pages, by address, largest first,
 *  for the check's report. */
export function llmsPartSizes(): { at: string; bytes: number }[] {
  const dir = join(OUT, 'llms');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter(f => f.endsWith('.txt'))
    .map(f => ({ at: `/llms/${f}`, bytes: statSync(join(dir, f)).size }))
    .sort((a, b) => b.bytes - a.bytes);
}

/** What is wrong with the llms files: a page listed twice or not at all,
 *  a link to no page, or a file of whole pages over its limit. */
export function llmsProblems(paths: string[]): string[] {
  const problems: string[] = [];
  const index = join(OUT, 'llms.txt');
  if (!existsSync(index)) return ['no llms.txt'];
  // The index's own lines, one a page, not the links in its summary.
  const listed = [
    ...readFileSync(index, 'utf8').matchAll(/^- \[[^\]]*\]\(([^)]+)\)/gm),
  ]
    .map(m => m[1] ?? '')
    .filter(url => url.endsWith('.md'))
    .map(url => url.slice(SITE.url.length, -'.md'.length));
  // Every file of whole pages the index names. Together they hold each
  // page once, and each is every file there is.
  const wholes = [
    ...new Set(
      [
        ...readFileSync(index, 'utf8').matchAll(
          /https?:\/\/[^\s)]+\/llms\/[^\s)/]+\.txt/g
        ),
      ].map(m => m[0].slice(SITE.url.length))
    ),
  ];
  if (!wholes.length) problems.push('llms.txt names no file of whole pages');
  for (const { at } of llmsPartSizes())
    if (!wholes.includes(at)) problems.push(`llms.txt does not name ${at}`);
  const missingWholes = wholes.filter(at => !existsSync(join(OUT, at)));
  for (const at of missingWholes) problems.push(`no ${at}`);
  const fulls = wholes
    .filter(at => existsSync(join(OUT, at)))
    .map(at => ({ at, text: readFileSync(join(OUT, at), 'utf8') }));
  for (const { at, text } of fulls) {
    // Small enough to hand an assistant whole.
    const bytes = Buffer.byteLength(text);
    if (bytes > LLMS_PART_MAX_BYTES)
      problems.push(
        `${at} is ${bytes} bytes, over the ${LLMS_PART_MAX_BYTES} it may hold`
      );
    // A page break before every page and nowhere else, so no page's own
    // text reads as the start of another.
    const pages = text.split('\nAddress: ').length - 1;
    const breaks = text.split('\n\n---\n\n').length - 1;
    if (breaks !== pages)
      problems.push(
        `${at} holds ${pages} pages and ${breaks} page breaks, not one before each page`
      );
  }
  const fullText = fulls.map(f => f.text).join('\n');
  for (const path of paths) {
    const times = listed.filter(p => p === path).length;
    if (times !== 1) problems.push(`llms.txt lists ${path} ${times} times`);
    const inFull = fullText.split(`\nAddress: ${SITE.url}${path} (`).length - 1;
    if (inFull !== 1)
      problems.push(`the files of whole pages hold ${path} ${inFull} times`);
  }
  for (const path of listed)
    if (!paths.includes(path)) problems.push(`llms.txt lists ${path}, no page`);
  // Each package's own index is there.
  for (const m of readFileSync(index, 'utf8').matchAll(
    /\]\(([^)]+\/llms\.txt)\)/g
  )) {
    const at = (m[1] ?? '').slice(SITE.url.length);
    if (!existsSync(join(OUT, at))) problems.push(`no ${at}`);
  }
  return problems;
}

/** The one file of every page, from the site's folder. */
export const LLMS_FULL = 'llms-full.txt';

/** What is wrong with the one file of every page: not there or not
 *  named by the index, a page in it other than once, a page break that
 *  is not before a page, or a size other than the one it states. */
export function llmsFullProblems(paths: string[]): {
  bytes: number;
  problems: string[];
} {
  const at = join(OUT, LLMS_FULL);
  if (!existsSync(at)) return { bytes: 0, problems: [`no /${LLMS_FULL}`] };
  const problems: string[] = [];
  const text = readFileSync(at, 'utf8');
  const bytes = Buffer.byteLength(text);
  const index = join(OUT, 'llms.txt');
  if (
    existsSync(index) &&
    !readFileSync(index, 'utf8').includes(`${SITE.url}/${LLMS_FULL}`)
  )
    problems.push(`llms.txt does not name /${LLMS_FULL}`);
  const pages = text.split('\nAddress: ').length - 1;
  const breaks = text.split('\n\n---\n\n').length - 1;
  if (breaks !== pages)
    problems.push(
      `/${LLMS_FULL} holds ${pages} pages and ${breaks} page breaks, not one before each page`
    );
  if (pages !== paths.length)
    problems.push(
      `/${LLMS_FULL} holds ${pages} pages, not the ${paths.length} there are`
    );
  for (const path of paths) {
    const times = text.split(`\nAddress: ${SITE.url}${path} (`).length - 1;
    if (times !== 1)
      problems.push(`/${LLMS_FULL} holds ${path} ${times} times`);
  }
  // The size it states is its own.
  const said = /\. \d+ pages, ([\d.]+) (KB|MB)\./.exec(text);
  const stated = said ? Number(said[1]) * (said[2] === 'MB' ? 1e6 : 1e3) : 0;
  const step = said?.[2] === 'MB' ? 1e5 : 1e3;
  if (!said || Math.abs(stated - bytes) > step)
    problems.push(
      `/${LLMS_FULL} says it is ${said ? `${said[1]} ${said[2]}` : 'no size'}, and it is ${bytes} bytes`
    );
  return { bytes, problems };
}

/** Every file under `dir` whose name ends in one of `endings`. */
function filesOf(dir: string, endings: string[]): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesOf(path, endings);
    return endings.some(e => entry.name.endsWith(e)) ? [path] : [];
  });
}

/** What is wrong with the links of the Markdown layer: a link to a page
 *  or an index of the site, in a page's `.md` or an llms file, that leads
 *  to no file, or to an old address, which has no Markdown. */
export function markdownLinkProblems(): { count: number; problems: string[] } {
  const problems: string[] = [];
  let count = 0;
  const site = SITE.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const link = new RegExp(`${site}(/[^\\s)\\]>"'\`]*)`, 'g');
  const parts = existsSync(join(OUT, 'llms'))
    ? filesOf(join(OUT, 'llms'), ['.txt'])
    : [];
  for (const file of [
    ...filesOf(OUT, ['.md', 'llms.txt', LLMS_FULL]),
    ...parts,
  ]) {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(link)) {
      // An address a reader fills in, such as the registry's `{name}`, is
      // not one to follow.
      if (/[{}<]/.test(m[1] ?? '')) continue;
      // Only the site's pages and indexes: a schema's address is its name.
      if (!/^\/(docs|examples|llms)/.test(m[1] ?? '')) continue;
      const path =
        (m[1] ?? '/').replace(/[?#].*$/, '').replace(/[.,:]+$/, '') || '/';
      count++;
      const served = fileFor(OUT, path);
      if (!served) {
        problems.push(`${file.slice(OUT.length)} -> ${path}`);
        continue;
      }
      if (
        served.endsWith('.html') &&
        /data-moved-to="/.test(readFileSync(served, 'utf8'))
      )
        problems.push(`${file.slice(OUT.length)} -> ${path}, an old address`);
    }
  }
  return { count, problems: [...new Set(problems)] };
}
