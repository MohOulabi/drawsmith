import { LLMS_PAGE_MAX_BYTES, LLMS_PART_MAX_BYTES } from './llms-limit';

/*
 * The files of whole pages an assistant is given, one for each group of
 * the docs, made from the pages' Markdown with what makes them large and
 * says little taken out, each change said in words where it is made:
 *
 * - a block an earlier page of the same file already holds whole (an
 *   example's file shown on several pages, a table of fields repeated
 *   under each name that takes them) is written once, and later a line
 *   names the page that has it;
 * - in the reference, every table (the parameters and fields of each
 *   name, made from the code) is left in the page's own Markdown, and a
 *   line says how many rows it has there;
 * - a page still longer than `LLMS_PAGE_MAX_BYTES` stops at the last
 *   heading that keeps it within it, and a line names the headings left
 *   in the page's own Markdown;
 * - a group longer than `LLMS_PART_MAX_BYTES` is split between pages
 *   into numbered files.
 *
 * Nothing here reads the site's pages: it takes their Markdown as text,
 * so it is held by tests with no site built.
 */

/** A page as a file of whole pages takes it. */
export interface PartPage {
  title: string;
  /** Its address on the site, such as `https://example.dev/docs/learn`. */
  address: string;
  /** The address of its Markdown. */
  markdown: string;
  /** Its Markdown body: its title as a heading of the first level, its
   *  lead and its content, with no front matter. */
  text: string;
  /** Whether its tables are left in its own Markdown: the reference's,
   *  made from the code. */
  tablesApart?: boolean;
}

/** A group's pages, as given to `partFiles`. */
export interface PartGroup {
  /** Its file's name, `guides-layout`, numbered after the first when
   *  the group is split: `reference-core-2`. */
  slug: string;
  /** Its heading, `Guides: Layout`. */
  title: string;
  pages: PartPage[];
}

/** One file of whole pages, as written. */
export interface PartFile {
  /** `guides-layout`, or `reference-core-2` for the second of a split
   *  group. */
  name: string;
  title: string;
  /** Which of how many files the group was split into, from 1. */
  index: number;
  count: number;
  /** The titles of the pages it holds, in order. */
  pages: string[];
  text: string;
}

/** What a file says about itself after its heading, given by the site:
 *  where the index is. */
export interface PartWords {
  /** The heading's start: `Drawsmith docs`. */
  name: string;
  /** The address of the index of every page. */
  index: string;
}

/** The line between two pages. */
export const PAGE_BREAK = '\n\n---\n\n';

/** A block repeated within a file is written once only when it is at
 *  least this long: a short line said twice costs less than the line
 *  that points to it. */
const REPEAT_MIN = 300;

/** Markdown cut into blocks at blank lines, a fenced block whole however
 *  many blank lines it holds. */
export function markdownBlocks(text: string): string[] {
  const blocks: string[] = [];
  let lines: string[] = [];
  let fence: string | null = null;
  for (const line of text.split('\n')) {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length)
        if (line.trim() === mark) fence = null;
    } else if (mark) fence = mark;
    if (!fence && line.trim() === '' && lines.length) {
      blocks.push(lines.join('\n'));
      lines = [];
    } else if (fence || line.trim() !== '') lines.push(line);
  }
  if (lines.length) blocks.push(lines.join('\n'));
  return blocks;
}

function isTable(block: string): boolean {
  return block.startsWith('|');
}

function isFence(block: string): boolean {
  return /^ {0,3}(`{3,}|~{3,})/.test(block);
}

/** A table as a line that says where it is: joined to the label before
 *  it when there is one (`**Parameters:**`). */
function tableLine(table: string, label: string | undefined): string {
  const rows = Math.max(table.split('\n').length - 2, 0);
  const where = `${rows} ${rows === 1 ? 'row' : 'rows'}, in the page's own Markdown.`;
  return label ? `${label} ${where}` : `A table of ${where}`;
}

/** A page's blocks with its tables left in its own Markdown, when it
 *  says so. */
function withoutTables(blocks: string[], apart: boolean): string[] {
  if (!apart) return blocks;
  const out: string[] = [];
  for (const block of blocks) {
    if (!isTable(block)) {
      out.push(block);
      continue;
    }
    const before = out[out.length - 1];
    if (before && /^\*\*[^*\n]+:\*\*$/.test(before)) {
      out.pop();
      out.push(tableLine(block, before));
    } else out.push(tableLine(block, undefined));
  }
  return out;
}

/** The bytes of a text as UTF-8. */
function bytes(text: string): number {
  return Buffer.byteLength(text);
}

/** A page's blocks cut at the last heading of the second level or lower
 *  that keeps it within `most` bytes, with a line naming what is left in
 *  its own Markdown. The page is whole when it fits. */
function withinPage(blocks: string[], most: number): string[] {
  let size = 0;
  for (const block of blocks) size += bytes(block) + 2;
  if (size <= most) return blocks;
  let cut = -1;
  let running = 0;
  for (const [i, block] of blocks.entries()) {
    if (i > 0 && /^#{2,6} /.test(block) && running <= most - 400) cut = i;
    running += bytes(block) + 2;
  }
  if (cut < 0) return blocks;
  const left = blocks
    .slice(cut)
    .filter(b => /^## /.test(b))
    .map(b => `"${b.replace(/^## /, '')}"`);
  return [
    ...blocks.slice(0, cut),
    `The rest of this page is in its own Markdown, linked above${left.length ? `: ${left.join(', ')}` : ''}. It is left out of this file for its length.`,
  ];
}

/** A page as written into a file: its title, its addresses, then its
 *  blocks, each block an earlier page of the file holds whole replaced
 *  by a line naming that page. `seen` holds the blocks written so far in
 *  the file, by text, with the page that holds each. */
function pageText(
  page: PartPage,
  seen: Map<string, string>,
  most: number = LLMS_PAGE_MAX_BYTES
): string {
  const blocks = withinPage(
    withoutTables(markdownBlocks(page.text), !!page.tablesApart),
    most
  );
  const out: string[] = [];
  for (const [i, block] of blocks.entries()) {
    if (i === 0) {
      // The title, then where the page is.
      out.push(
        `${block}\n\nAddress: ${page.address} (Markdown: ${page.markdown})`
      );
      continue;
    }
    const first = seen.get(block);
    if (first !== undefined && bytes(block) >= REPEAT_MIN) {
      out.push(
        first === page.title
          ? `${isFence(block) ? 'The same file' : 'The same'} as above on this page.`
          : `${isFence(block) ? 'The same file' : 'The same'} as on the page "${first}" above.`
      );
      continue;
    }
    if (!seen.has(block)) seen.set(block, page.title);
    out.push(block);
  }
  return out.join('\n\n');
}

/** What a file says first: its heading and what it holds. */
function head(
  group: PartGroup,
  index: number,
  count: number,
  words: PartWords
): string {
  const of = count > 1 ? ` (${index} of ${count})` : '';
  const tables = group.pages.some(p => p.tablesApart)
    ? " Each table of parameters and fields is left in the page's own Markdown, linked under its title, and a line says how many rows it has."
    : '';
  return [
    `# ${words.name}: ${group.title}${of}`,
    `Every page of ${group.title}${count > 1 ? `, split into ${count} files between pages` : ''}. Each page starts after a line of three dashes, with its title as a heading of the first level and then its address and the address of its Markdown, which holds the page whole.`,
    `A block that an earlier page of this file already shows whole, such as an example's file, is written once, and later pages name the page that has it. A page longer than ${Math.round(LLMS_PAGE_MAX_BYTES / 1000)} KB stops at a heading, and a line names what is left in its own Markdown.${tables}`,
    `The index of every page and of every file like this one: ${words.index}.`,
  ].join('\n\n');
}

/**
 * The files of a group: one when its pages fit within
 * `LLMS_PART_MAX_BYTES`, else as many as it needs, split between pages,
 * each repeating nothing within itself. A page larger than the limit on
 * its own is a file alone.
 */
export function partFiles(group: PartGroup, words: PartWords): PartFile[] {
  // Pages are taken in order while the file, written as it will be with
  // what earlier pages hold written once, stays within the limit less
  // room for its heading; then the next file starts.
  const room = LLMS_PART_MAX_BYTES - 2_000;
  const chunks: PartPage[][] = [[]];
  let seen = new Map<string, string>();
  let size = 0;
  for (const page of group.pages) {
    const last = chunks[chunks.length - 1] as PartPage[];
    const tried = new Map(seen);
    const grown = bytes(pageText(page, tried)) + PAGE_BREAK.length;
    if (last.length && size + grown > room) {
      seen = new Map();
      size = bytes(pageText(page, seen)) + PAGE_BREAK.length;
      chunks.push([page]);
    } else {
      seen = tried;
      size += grown;
      last.push(page);
    }
  }
  return chunks.map((pages, i) => {
    const seen = new Map<string, string>();
    const text = [
      head(group, i + 1, chunks.length, words),
      ...pages.map(p => pageText(p, seen)),
    ].join(PAGE_BREAK);
    return {
      name: i === 0 ? group.slug : `${group.slug}-${i + 1}`,
      title: group.title,
      index: i + 1,
      count: chunks.length,
      pages: pages.map(p => p.title),
      text: `${text.trim()}\n`,
    };
  });
}

/** The one file of every page, as written. */
export interface WholeFile {
  /** The titles of the pages it holds, in order. */
  pages: string[];
  text: string;
}

/** The bytes a size is said in: `1.2 MB`, `840 KB`. */
export function sizeWords(n: number): string {
  return n >= 1_000_000
    ? `${(n / 1_000_000).toFixed(1)} MB`
    : `${Math.ceil(n / 1000)} KB`;
}

/**
 * Every group's pages in one file, in the order given: a heading, what
 * the file holds and its size, a list of every page by group, then the
 * pages, each after a page break. Each page is whole: none stops at a
 * heading for its length. A block an earlier page already holds whole is
 * written once, as in the files of one part, and the reference's tables
 * stay in each page's own Markdown when its pages say so.
 */
export function wholeFile(
  groups: readonly PartGroup[],
  words: PartWords
): WholeFile {
  const seen = new Map<string, string>();
  const pages = groups.flatMap(g => g.pages);
  const texts = pages.map(p => pageText(p, seen, Number.POSITIVE_INFINITY));
  const contents = groups
    .filter(g => g.pages.length)
    .map(
      g =>
        `### ${g.title}\n\n${g.pages.map(p => `- ${p.title}: ${p.address}`).join('\n')}`
    )
    .join('\n\n');
  const tables = pages.some(p => p.tablesApart)
    ? " In the reference, each table of parameters and fields is left in the page's own Markdown, linked under its title, and a line says how many rows it has."
    : '';
  const make = (size: string) =>
    `${[
      [
        `# ${words.name}: every page`,
        `Every page of the docs in one file, in the order of the sidebar, with each page whole. ${pages.length} pages, ${size}.`,
        `Each page starts after a line of three dashes, with its title as a heading of the first level and then its address and the address of its Markdown. A block that an earlier page of this file already shows whole, such as an example's file, is written once, and later pages name the page that has it.${tables}`,
        `The index of every page, and of smaller files that each hold one part of the docs: ${words.index}.`,
        `## Contents\n\n${contents}`,
      ].join('\n\n'),
      ...texts,
    ]
      .join(PAGE_BREAK)
      .trim()}\n`;
  // The size the file states is its own, with the statement in it.
  let size = sizeWords(bytes(make('0 KB')));
  for (let i = 0; i < 3; i++) {
    const again = sizeWords(bytes(make(size)));
    if (again === size) break;
    size = again;
  }
  return { pages: pages.map(p => p.title), text: make(size) };
}

/** A group's title as a file's name: `Build an editor` is
 *  `build-an-editor`, `@drawsmith/react/edit` is `react-edit`. */
export function slugOf(title: string): string {
  return title
    .replace(/^@drawsmith\//, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
