// The site check's assertions that hold the rebuilt sections of the docs
// to the docs' standard, where a machine can: the reference covers every
// public export, each guide has its parts in order, every name a page
// uses is linked to its entry, every example opens on code, and no page
// is a bare list of facts. The sections are listed in
// `lib/reference/standard.ts`, so the next one is added there by a line.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isCodeFile } from '../lib/example-files.ts';
import { FINISHED } from '../lib/reference/catalog.ts';
import { referenceData } from '../lib/reference/data.ts';
import { defaultStillWritten } from '../lib/reference/defaults.ts';
import {
  FOREIGN_NAMES,
  hasEntry,
  linkFor,
  looksLikeApi,
  nameIn,
} from '../lib/reference/names.ts';
import { pageNames } from '../lib/reference/page-names.ts';
import { GUIDE_PARTS, REBUILT_SECTIONS } from '../lib/reference/standard.ts';
import { madeWith, referenceHash } from './reference-data.ts';

const HERE = join(import.meta.dir, '..');
const CONTENT = join(HERE, 'content/docs');

/** What one assertion found, for the check to report. */
export interface StandardResult {
  title: string;
  problems: string[];
}

/** The MDX file of a docs page, by its address. */
function fileOf(address: string): string {
  const rest = address.replace(/^\/docs\/?/, '');
  return join(CONTENT, rest ? `${rest}.mdx` : 'index.mdx');
}

/* --------------------------------------------- the reference is whole */

/** Every entry of the reference area, by the page it is on. */
function referenceItems() {
  return referenceData().model.packages.flatMap(pkg =>
    pkg.pages.flatMap(page =>
      page.groups.flatMap(group =>
        group.items.map(item => ({ pkg: pkg.id, page, item }))
      )
    )
  );
}

/** Every public export of every entry point has an entry on the page the
 *  reference places it on, as built: read from the built types when the
 *  data was made, and found here in the built HTML by its anchor. */
function referenceWhole(pages: Map<string, string>): StandardResult[] {
  const model = referenceData().model;
  const missing: string[] = model.unplaced.map(
    u => `${u.entry}: ${u.name} is in no group of the reference`
  );
  for (const { page, item } of referenceItems()) {
    const html = pages.get(page.address) ?? '';
    if (
      !html.includes(`data-api="${item.name}"`) ||
      !html.includes(` id="${item.name}"`)
    )
      missing.push(`${page.address}: no entry for ${item.entry} ${item.name}`);
  }
  return [
    {
      title: `the reference has an entry for every one of the ${model.exports} public exports of every entry point, read from the built types (${referenceItems().length} entries)`,
      problems: missing,
    },
  ];
}

/** Whether a page of the reference is held to having a sentence for
 *  every entry. */
function finished(pkg: string, page: string): boolean {
  return FINISHED.some(f => f.pkg === pkg && (!f.page || f.page === page));
}

/** Every entry has a one sentence description from its doc comment. The
 *  check fails for the pages marked finished, and lists the rest as the
 *  names that need a doc comment. */
function describedResults(): StandardResult[] {
  const wanted = referenceData().model.undescribed;
  const held = wanted.filter(u => finished(u.pkg, u.page));
  const rest = wanted.filter(u => !finished(u.pkg, u.page));
  if (rest.length)
    console.log(
      `  names that need a one sentence doc comment (${rest.length}, not yet held):\n     ${rest.map(u => `${u.entry} ${u.name}`).join('\n     ')}`
    );
  return [
    {
      title: `every entry on the finished reference pages (${FINISHED.map(f => (f.page ? `${f.pkg}/${f.page}` : f.pkg)).join(', ')}) has a one sentence description from its doc comment`,
      problems: held.map(u => `${u.entry} ${u.name}`),
    },
  ];
}

/** Every default a reference page prints is one the model read from the
 *  code, and the line it was read from still states it. */
function defaultsTrue(pages: Map<string, string>): StandardResult {
  const problems: string[] = [];
  let count = 0;
  for (const { page, item } of referenceItems()) {
    const html = pages.get(page.address) ?? '';
    const printed = [
      ...html.matchAll(
        new RegExp(
          `data-default="${item.name.replace(/\$/g, '\\$')}:([^"]+)"`,
          'g'
        )
      ),
    ].map(m => m[1] ?? '');
    for (const path of printed) {
      count++;
      const source = item.defaults[path];
      if (!source)
        problems.push(
          `${page.address}: ${item.name} ${path} prints a default the code does not state`
        );
      else if (!defaultStillWritten(source))
        problems.push(
          `${page.address}: ${item.name} ${path} default ${source.value} is no longer at ${source.file}:${source.line}`
        );
    }
    for (const path of Object.keys(item.defaults))
      if (!printed.includes(path))
        problems.push(
          `${page.address}: ${item.name} ${path} default is not printed`
        );
  }
  return {
    title: `every default the reference prints (${count}) is a default constant, a destructuring default, a fallback or a tag the code states, at the line it was read from`,
    problems,
  };
}

/** Every link a reference page makes resolves to a built page and, when
 *  it names one, an element of it. */
function referenceLinks(pages: Map<string, string>): StandardResult {
  const problems: string[] = [];
  let count = 0;
  const idsOf = new Map<string, Set<string>>();
  const ids = (path: string) => {
    let known = idsOf.get(path);
    if (!known) {
      known = new Set(
        [...(pages.get(path) ?? '').matchAll(/\sid="([^"]+)"/g)].map(m =>
          fromHtml(m[1] ?? '')
        )
      );
      idsOf.set(path, known);
    }
    return known;
  };
  for (const [address, html] of pages) {
    if (!address.startsWith('/docs/reference')) continue;
    for (const m of articleOf(html).matchAll(/\shref="(\/[^"]*|#[^"]*)"/g)) {
      count++;
      const href = fromHtml(m[1] ?? '');
      const [path = '', hash] = href.split('#');
      const target = path === '' ? address : path.replace(/\/$/, '');
      if (
        !pages.has(target) &&
        !target.startsWith('/examples') &&
        !target.startsWith('/r/')
      )
        problems.push(`${address} -> ${href}: no such page`);
      else if (
        hash &&
        pages.has(target) &&
        !ids(target).has(decodeURIComponent(hash))
      )
        problems.push(`${address} -> ${href}: no such anchor`);
    }
  }
  return {
    title: `every link the reference pages make resolves (${count} links)`,
    problems: [...new Set(problems)],
  };
}

function fromHtml(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/* ------------------------------------- guides have their parts in order */

function partsInOrder(pages: Map<string, string>): StandardResult[] {
  return REBUILT_SECTIONS.map(section => {
    const problems: string[] = [];
    const want = GUIDE_PARTS.map(p => p.id);
    for (const address of section.guides) {
      const html = articleOf(pages.get(address) ?? '');
      const parts = [...html.matchAll(/data-part="([a-z]+)"/g)].map(
        m => m[1] ?? ''
      );
      // A task page has no parts: it is held to its opening words and its
      // live result, and to the code rule every rewritten page is held to.
      if (section.pattern === 'parts' && parts.join(',') !== want.join(','))
        problems.push(
          `${address}: parts ${parts.join(', ') || 'none'}, wants ${want.join(', ')}`
        );
      const firstPart = html.indexOf('data-part=');
      const firstExample = html.search(/class="example"|class="api-signature"/);
      if (firstExample < 0 || (firstPart >= 0 && firstExample > firstPart))
        problems.push(`${address}: no live result before the first part`);
      const firstHeading = html.search(/<h2\b/);
      const opening = html.slice(0, Math.max(0, firstHeading));
      if ((opening.match(/<p\b/g) ?? []).length < 1)
        problems.push(`${address}: no opening words before the first heading`);
    }
    return {
      title:
        section.pattern === 'parts'
          ? `${section.name}: every guide opens with what it is and a live result, then has its parts in order (${want.join(', ')})`
          : `${section.name}: every guide opens with what it is and has a live result`,
      problems,
    };
  });
}

/* ------------------------------------------- the overview maps the rest */

function overviewMaps(pages: Map<string, string>): StandardResult[] {
  return REBUILT_SECTIONS.flatMap(section => {
    const address = section.overview;
    // The reference hub maps a section with no overview of its own.
    if (address === undefined) return [];
    const html = articleOf(pages.get(address) ?? '');
    const problems: string[] = [];
    for (const target of [
      ...section.guides,
      ...section.reference,
      ...section.examples,
    ])
      if (!html.includes(`href="${target}"`))
        problems.push(`${address} does not link ${target}`);
    const source = readFileSync(fileOf(address), 'utf8');
    if (!/^npm install /m.test(source))
      problems.push(`${address}: no install line`);
    if (!/<svg|class="example"/.test(html))
      problems.push(`${address}: no picture of the package's parts`);
    return [
      {
        title: `${section.name}: the overview installs the package, pictures its parts and links every page of the section`,
        problems,
      },
    ];
  });
}

/* ------------------------------------------------- every name linked */

/** The page's article, without the site's frame. */
function articleOf(html: string): string {
  const start = html.indexOf('<article');
  const end = html.lastIndexOf('</article>');
  return start >= 0 && end > start ? html.slice(start, end) : html;
}

/** The code spans of prose: outside code blocks, headings and the parts a
 *  reference draws from the types (which link their own names), each
 *  with whether it sits inside a link. */
function proseCode(html: string): { code: string; linked: boolean }[] {
  const text = articleOf(html)
    .replace(/<pre\b[\s\S]*?<\/pre>/g, '')
    .replace(/<h[1-6]\b[\s\S]*?<\/h[1-6]>/g, '')
    .replace(/<code class="api-(?:type|name)"[\s\S]*?<\/code>/g, '')
    .replace(/<nav class="api-index"[\s\S]*?<\/nav>/g, '')
    .replace(/<p class="api-internal"[\s\S]*?<\/p>/g, '');
  const out: { code: string; linked: boolean }[] = [];
  let depth = 0;
  for (const m of text.matchAll(
    /<a\b[^>]*>|<\/a>|<code\b[^>]*>([\s\S]*?)<\/code>/g
  )) {
    if (m[0].startsWith('<a')) depth++;
    else if (m[0] === '</a>') depth = Math.max(0, depth - 1);
    else
      out.push({
        code: (m[1] ?? '')
          .replace(/<[^>]+>/g, '')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&amp;/g, '&')
          .replace(/&quot;/g, '"')
          .replace(/&#x27;|&#39;/g, "'"),
        linked: depth > 0,
      });
  }
  return out;
}

/** A docs page's MDX source, by its address, or nothing. */
function sourceOf(address: string): string {
  const at = join(CONTENT, address.replace(/^\/docs\/?/, ''));
  for (const file of [`${at}.mdx`, join(at, 'index.mdx')])
    if (existsSync(file)) return readFileSync(file, 'utf8');
  return '';
}

function namesLinked(pages: Map<string, string>): StandardResult[] {
  return REBUILT_SECTIONS.flatMap(section => {
    const unlinked: string[] = [];
    const unknown: string[] = [];
    const own = [section.overview, ...section.guides, ...section.examples];
    for (const [address, html] of pages) {
      if (!own.includes(address)) continue;
      const shown = new Set(
        [...html.matchAll(/<pre\b[\s\S]*?<\/pre>/g)].flatMap(
          m =>
            fromHtml(m[0].replace(/<[^>]+>/g, '')).match(/[A-Za-z_$][\w$]*/g) ??
            []
        )
      );
      // The names the page has in view, read from its source as its build
      // read them.
      const near = pageNames(sourceOf(address));
      for (const { code, linked } of proseCode(html)) {
        if (!looksLikeApi(code)) continue;
        const name = nameIn(code) ?? code;
        if (FOREIGN_NAMES.has(name)) continue;
        const href = linkFor(code, address, near);
        // A name a code block's own list already links has its entry.
        if (linked) continue;
        // A name the page's own example declares or imports from another
        // package is the reader's, or that package's: the reference has an
        // entry for every export of ours, so one with no entry that the
        // example shows is not ours to link.
        if (!href && shown.has(name.replace(/\(\)$/, ''))) continue;
        // A member whose owner the page does not have in view links to
        // none of its owners, and still has its entry.
        if (!href && hasEntry(code)) continue;
        if (!href) unknown.push(`${address}: ${code}`);
        else unlinked.push(`${address}: ${code}`);
      }
    }
    return [
      {
        title: `${section.name}: every name of the API in prose links to its entry`,
        problems: [...new Set(unlinked)],
      },
      {
        title: `${section.name}: every name of the API a page uses has an entry somewhere in the docs`,
        problems: [...new Set(unknown)],
      },
    ];
  });
}

/* -------------------------------------------- examples open on code */

function examplesOpenOnCode(pages: Map<string, string>): StandardResult {
  const problems: string[] = [];
  let count = 0;
  for (const [address, html] of pages)
    for (const m of html.matchAll(/<section class="example"[^>]*>/g)) {
      count++;
      const name = /data-example="([^"]+)"/.exec(m[0])?.[1] ?? '?';
      const opens = /data-opens="([^"]*)"/.exec(m[0])?.[1] ?? '';
      if (!isCodeFile(opens) && !/data-open-chosen/.test(m[0]))
        problems.push(`${address}: ${name} opens on ${opens || 'nothing'}`);
    }
  return {
    title: `every live example on the site opens on a code file (${count} examples)`,
    problems,
  };
}

/* ------------------------------------- not a bare list of facts */

/** A page's MDX as blocks: paragraphs, lists, code (fences and the
 *  components that show code or a result) and headings. */
function blocksOf(source: string): { kind: string; words: number }[] {
  const body = source.replace(/^---[\s\S]*?\n---\n/, '');
  const blocks: { kind: string; words: number }[] = [];
  const lines = body.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (!line.trim()) continue;
    if (line.startsWith('```')) {
      while (i + 1 < lines.length && !(lines[i + 1] ?? '').startsWith('```'))
        i++;
      i++;
      blocks.push({ kind: 'code', words: 0 });
      continue;
    }
    if (/^<(Example|Source|Signature|ApiEntries)\b/.test(line)) {
      blocks.push({ kind: 'code', words: 0 });
      while (!/\/>\s*$/.test(lines[i] ?? '') && i + 1 < lines.length) i++;
      continue;
    }
    const part = /^<Part of=['"]([a-z]+)['"]/.exec(line);
    if (part) {
      blocks.push({ kind: `part:${part[1]}`, words: 0 });
      continue;
    }
    if (/^#{1,6} /.test(line)) {
      blocks.push({ kind: 'heading', words: 0 });
      continue;
    }
    if (/^<\/?[A-Za-z]/.test(line)) {
      blocks.push({ kind: 'other', words: 0 });
      continue;
    }
    const list = /^\s*(-|\d+\.) /.test(line);
    let words = line.split(/\s+/).length;
    while (
      i + 1 < lines.length &&
      (lines[i + 1] ?? '').trim() &&
      !/^(#|```|<[A-Za-z/])/.test(lines[i + 1] ?? '')
    ) {
      i++;
      words += (lines[i] ?? '').split(/\s+/).length;
    }
    blocks.push({ kind: list ? 'list' : 'prose', words });
  }
  return blocks;
}

/** The rules a guide's text is held to, stated so they can be tested. */
export const TEXT_RULES = {
  /** At least this many code blocks, examples or signatures. */
  codeBlocks: 4,
  /** Of the runs of code blocks, at least this share with words before
   *  and after. */
  explained: 0.75,
  /** Words in paragraphs at least this many times the words in lists. */
  proseOverLists: 2,
} as const;

function notBareFacts(): StandardResult[] {
  // A task page's code is its one whole example, so the count of code
  // blocks says nothing about it.
  return REBUILT_SECTIONS.filter(s => s.pattern === 'parts').map(section => {
    const problems: string[] = [];
    for (const page of section.guides) {
      const file = fileOf(page);
      const blocks = blocksOf(readFileSync(file, 'utf8'));
      // A run of code blocks one after another (the code, then its live
      // result) is one unit, explained when words come before it and words
      // or a list after it.
      const units: { before?: string; after?: string }[] = [];
      for (let i = 0; i < blocks.length; i++) {
        if (blocks[i]?.kind !== 'code') continue;
        const start = i;
        while (blocks[i + 1]?.kind === 'code') i++;
        units.push({
          before: blocks[start - 1]?.kind,
          after: blocks[i + 1]?.kind,
        });
      }
      const code = blocks.filter(b => b.kind === 'code');
      const explained = units.filter(
        u => u.before === 'prose' && (u.after === 'prose' || u.after === 'list')
      );
      const prose = blocks
        .filter(b => b.kind === 'prose')
        .reduce((n, b) => n + b.words, 0);
      const lists = blocks
        .filter(b => b.kind === 'list')
        .reduce((n, b) => n + b.words, 0);
      // The list of links that ends a page stands under its heading alone.
      const next = blocks.findIndex(b => b.kind === 'part:next');
      const bareLists = blocks.filter(
        (b, i) =>
          b.kind === 'list' &&
          blocks[i - 1]?.kind !== 'prose' &&
          (next < 0 || i < next)
      ).length;
      const where = page;
      if (code.length < TEXT_RULES.codeBlocks)
        problems.push(
          `${where}: ${code.length} code blocks, at least ${TEXT_RULES.codeBlocks}`
        );
      if (
        units.length &&
        explained.length / units.length < TEXT_RULES.explained
      )
        problems.push(
          `${where}: ${explained.length} of ${units.length} runs of code have words before and after`
        );
      if (prose < TEXT_RULES.proseOverLists * lists)
        problems.push(
          `${where}: ${prose} words of prose against ${lists} in lists`
        );
      if (bareLists)
        problems.push(`${where}: ${bareLists} lists with no words before them`);
    }
    return {
      title: `${section.name}: no guide is a bare list of facts: at least ${TEXT_RULES.codeBlocks} code blocks, ${TEXT_RULES.explained * 100}% of them with words before and after, prose at least ${TEXT_RULES.proseOverLists} times the words in lists, and no list without words before it`,
      problems,
    };
  });
}

/** The reference data the build read was made from what the packages,
 *  their source and the pages hold now, so no page was drawn from stale
 *  types: the hash it was made with is the hash of those files now. */
function dataCurrent(): StandardResult {
  return {
    title:
      'the reference data the build read was made from the packages’ built types, their source and the pages as they are now',
    problems:
      madeWith() === referenceHash()
        ? []
        : ['the files it is made from have changed: build the site again'],
  };
}

/** Every assertion of the standard over the built pages. */
export function standardResults(pages: Map<string, string>): StandardResult[] {
  return [
    dataCurrent(),
    ...referenceWhole(pages),
    ...describedResults(),
    defaultsTrue(pages),
    referenceLinks(pages),
    ...partsInOrder(pages),
    ...overviewMaps(pages),
    ...namesLinked(pages),
    examplesOpenOnCode(pages),
    ...notBareFacts(),
  ];
}

/** The MDX files of the rebuilt sections, for other checks. */
export function rebuiltFiles(): string[] {
  return REBUILT_SECTIONS.flatMap(section =>
    [
      ...(section.overview === undefined ? [] : [section.overview]),
      ...section.guides,
      ...section.examples,
    ].map(fileOf)
  );
}
