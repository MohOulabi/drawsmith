// The site check's assertions that hold the rebuilt sections of the docs
// to the docs' standard, where a machine can: the reference covers every
// public export, each guide has its parts in order, every name a page
// uses is linked to its entry, every example opens on code, and no page
// is a bare list of facts. The sections are listed in
// `lib/reference/standard.ts`, so the next one is added there by a line.

import { readdirSync, readFileSync, readFileSync as readText } from 'node:fs';
import { join } from 'node:path';
import { isCodeFile } from '../lib/example-files.ts';
import { REFERENCE_DATA } from '../lib/reference/data.ts';
import {
  FOREIGN_NAMES,
  linkFor,
  looksLikeApi,
  nameIn,
} from '../lib/reference/names.ts';
import { publicNames } from '../lib/reference/names-build.ts';
import { GUIDE_PARTS, REBUILT_SECTIONS } from '../lib/reference/standard.ts';
import { makeReferenceData } from './reference-data.ts';

const HERE = join(import.meta.dir, '..');
const CONTENT = join(HERE, 'content/docs');

/** What one assertion found, for the check to report. */
export interface StandardResult {
  title: string;
  problems: string[];
}

/** A section's pages in the sidebar's order, split by its separators. */
function sectionPages(folder: string): {
  overview: string[];
  guides: string[];
  reference: string[];
  examples: string[];
} {
  const meta = JSON.parse(
    readFileSync(join(CONTENT, folder, 'meta.json'), 'utf8')
  ) as { pages: string[] };
  const out = {
    overview: [] as string[],
    guides: [] as string[],
    reference: [] as string[],
    examples: [] as string[],
  };
  let into: keyof typeof out = 'overview';
  for (const page of meta.pages) {
    const separator = /^---(.+)---$/.exec(page)?.[1]?.toLowerCase();
    if (separator) {
      if (separator in out) into = separator as keyof typeof out;
      continue;
    }
    out[into].push(page);
  }
  return out;
}

/** The address of a page of a section. */
function addressOf(folder: string, page: string): string {
  return page === 'index' ? `/docs/${folder}` : `/docs/${folder}/${page}`;
}

/* --------------------------------------------- the reference is whole */

function referenceWhole(pages: Map<string, string>): StandardResult[] {
  return REBUILT_SECTIONS.flatMap(section => {
    const { reference } = sectionPages(section.folder);
    const html = reference
      .map(p => pages.get(addressOf(section.folder, p)) ?? '')
      .join('\n');
    return section.entries.map(entry => {
      const names = publicNames(entry);
      const missing = names.filter(
        name => !html.includes(`data-api="${name}"`)
      );
      return {
        title: `${section.folder}: the reference has an entry for all ${names.length} public exports of ${entry}, read from its built types`,
        problems: names.length ? missing : ['the entry exports nothing'],
      };
    });
  });
}

/* ------------------------------------- guides have their parts in order */

function partsInOrder(pages: Map<string, string>): StandardResult[] {
  return REBUILT_SECTIONS.map(section => {
    const problems: string[] = [];
    const want = GUIDE_PARTS.map(p => p.id);
    for (const page of sectionPages(section.folder).guides) {
      const address = addressOf(section.folder, page);
      const html = articleOf(pages.get(address) ?? '');
      const parts = [...html.matchAll(/data-part="([a-z]+)"/g)].map(
        m => m[1] ?? ''
      );
      if (parts.join(',') !== want.join(','))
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
      title: `${section.folder}: every guide opens with what it is and a live result, then has its parts in order (${want.join(', ')})`,
      problems,
    };
  });
}

/* ------------------------------------------- the overview maps the rest */

function overviewMaps(pages: Map<string, string>): StandardResult[] {
  return REBUILT_SECTIONS.map(section => {
    const all = sectionPages(section.folder);
    const address = addressOf(section.folder, 'index');
    const html = articleOf(pages.get(address) ?? '');
    const problems: string[] = [];
    for (const page of [...all.guides, ...all.reference, ...all.examples]) {
      const target = addressOf(section.folder, page);
      if (!html.includes(`href="${target}"`))
        problems.push(`${address} does not link ${target}`);
    }
    const source = readFileSync(
      join(CONTENT, section.folder, 'index.mdx'),
      'utf8'
    );
    if (!/^npm install /m.test(source))
      problems.push(`${address}: no install line`);
    if (!/<svg|class="example"/.test(html))
      problems.push(`${address}: no picture of the package's parts`);
    return {
      title: `${section.folder}: the overview installs the package, pictures its parts and links every page of the section`,
      problems,
    };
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

function namesLinked(pages: Map<string, string>): StandardResult[] {
  return REBUILT_SECTIONS.flatMap(section => {
    const unlinked: string[] = [];
    const unknown: string[] = [];
    for (const [address, html] of pages) {
      if (
        address !== `/docs/${section.folder}` &&
        !address.startsWith(`/docs/${section.folder}/`)
      )
        continue;
      for (const { code, linked } of proseCode(html)) {
        if (!looksLikeApi(code)) continue;
        const name = nameIn(code) ?? code;
        if (FOREIGN_NAMES.has(name)) continue;
        const href = linkFor(code, address);
        if (!href) unknown.push(`${address}: ${code}`);
        else if (!linked) unlinked.push(`${address}: ${code}`);
      }
    }
    return [
      {
        title: `${section.folder}: every name of the API in prose links to its entry`,
        problems: [...new Set(unlinked)],
      },
      {
        title: `${section.folder}: every name of the API a page uses has an entry somewhere in the docs`,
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
  return REBUILT_SECTIONS.map(section => {
    const problems: string[] = [];
    for (const page of sectionPages(section.folder).guides) {
      const file = join(CONTENT, section.folder, `${page}.mdx`);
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
      const where = `${section.folder}/${page}`;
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
      title: `${section.folder}: no guide is a bare list of facts: at least ${TEXT_RULES.codeBlocks} code blocks, ${TEXT_RULES.explained * 100}% of them with words before and after, prose at least ${TEXT_RULES.proseOverLists} times the words in lists, and no list without words before it`,
      problems,
    };
  });
}

/** The reference data the build read is the data the packages and pages
 *  give now, so no page was drawn from stale types. */
function dataCurrent(): StandardResult {
  const made = `${JSON.stringify(makeReferenceData())}\n`;
  const used = readText(REFERENCE_DATA, 'utf8');
  return {
    title:
      'the reference data the build read matches the packages’ built types and the reference pages',
    problems:
      made === used ? [] : ['made again, it differs: build the site again'],
  };
}

/** Every assertion of the standard over the built pages. */
export function standardResults(pages: Map<string, string>): StandardResult[] {
  return [
    dataCurrent(),
    ...referenceWhole(pages),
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
    readdirSync(join(CONTENT, section.folder))
      .filter(f => f.endsWith('.mdx'))
      .map(f => join(CONTENT, section.folder, f))
  );
}
