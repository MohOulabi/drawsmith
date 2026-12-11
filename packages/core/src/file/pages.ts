/**
 * Plain changes to a file's pages. Each returns a new file and leaves the
 * one given as it was; a change that would do nothing returns the file
 * given. A file never has fewer than one page. No op and no store acts on
 * the envelope: an editor keeps one store per page and writes each page's
 * document back with `setPageDoc`.
 */
import type { DiagramDoc } from '../model/types';
import { FILE_LIMITS, isPageId, pageIds } from './limits';
import type { DiagramFile, DiagramPage } from './types';

/** What `addPage` and `duplicatePage` are given for the new page. */
export interface NewPage {
  /** Its id. Absent, not a page id, or one another page has: the first
   *  free `page:<n>`, which `newPageId` gives beforehand. */
  id?: string;
  /** Its name. Absent: none, and the interface names it by its place. */
  name?: string;
  /** Its document. Absent: an empty document for `addPage`, a copy of the
   *  page's own for `duplicatePage`. */
  doc?: DiagramDoc;
}

/** The id `addPage` gives a page that asks for none: the first `page:<n>`,
 *  counting from 1, that no page of the file has. */
export function newPageId(file: DiagramFile): string {
  return pageIds([...file.pages.map(p => p.id), undefined]).at(-1) as string;
}

/** The id for a new page: the one asked for when it is free. */
function idFor(file: DiagramFile, asked: string | undefined): string {
  return isPageId(asked) && !file.pages.some(p => p.id === asked)
    ? asked
    : newPageId(file);
}

/** A name cut to the limit, or none for an empty one. */
function nameOf(name: string | undefined): string | undefined {
  if (name === undefined || name === '') return undefined;
  return name.slice(0, FILE_LIMITS.pageName);
}

/** `file` with `pages` in place of its own. */
function withPages(file: DiagramFile, pages: DiagramPage[]): DiagramFile {
  return { ...file, pages };
}

/** The page's place in the file, or -1. */
function placeOf(file: DiagramFile, id: string): number {
  return file.pages.findIndex(p => p.id === id);
}

/** A whole copy of a document, which is plain JSON. */
function copyDoc(doc: DiagramDoc): DiagramDoc {
  return JSON.parse(JSON.stringify(doc)) as DiagramDoc;
}

/**
 * Adds a page at `at` (its place among the pages, from 0; absent or past
 * the end: last). A file already holding `FILE_LIMITS.pages` pages is
 * returned as it is.
 */
export function addPage(
  file: DiagramFile,
  page: NewPage = {},
  at: number = file.pages.length
): DiagramFile {
  if (file.pages.length >= FILE_LIMITS.pages) return file;
  const name = nameOf(page.name);
  const added: DiagramPage = {
    id: idFor(file, page.id),
    ...(name === undefined ? {} : { name }),
    doc: page.doc ?? { version: 1, nodes: [], edges: [] },
  };
  const pages = [...file.pages];
  const place = Math.max(0, Math.min(pages.length, Math.trunc(at) || 0));
  pages.splice(place, 0, added);
  return withPages(file, pages);
}

/** Names a page; an empty name or none takes its name away. A page the
 *  file does not have changes nothing. */
export function renamePage(
  file: DiagramFile,
  id: string,
  name: string | undefined
): DiagramFile {
  const i = placeOf(file, id);
  const page = file.pages[i];
  if (!page) return file;
  const next = nameOf(name);
  if (next === page.name) return file;
  const { name: _old, ...rest } = page;
  const renamed: DiagramPage =
    next === undefined ? rest : { id: page.id, name: next, doc: page.doc };
  return withPages(
    file,
    file.pages.map((p, k) => (k === i ? renamed : p))
  );
}

/** Moves a page to `to`, its new place among the pages from 0, kept
 *  within the list. */
export function movePage(
  file: DiagramFile,
  id: string,
  to: number
): DiagramFile {
  const from = placeOf(file, id);
  if (from < 0) return file;
  const place = Math.max(
    0,
    Math.min(file.pages.length - 1, Math.trunc(to) || 0)
  );
  if (place === from) return file;
  const pages = [...file.pages];
  const [page] = pages.splice(from, 1);
  pages.splice(place, 0, page as DiagramPage);
  return withPages(file, pages);
}

/** Takes a page out. The last page of a file stays, and a page the file
 *  does not have changes nothing. */
export function removePage(file: DiagramFile, id: string): DiagramFile {
  const i = placeOf(file, id);
  if (i < 0 || file.pages.length <= 1) return file;
  return withPages(
    file,
    file.pages.filter((_, k) => k !== i)
  );
}

/**
 * Adds a copy of a page right after it: a whole copy of its document,
 * under a new id and, unless `page` gives another, the same name. A page
 * the file does not have, or a full file, changes nothing.
 */
export function duplicatePage(
  file: DiagramFile,
  id: string,
  page: NewPage = {}
): DiagramFile {
  const i = placeOf(file, id);
  const source = file.pages[i];
  if (!source) return file;
  return addPage(
    file,
    {
      ...(page.id === undefined ? {} : { id: page.id }),
      name: page.name ?? source.name,
      doc: page.doc ?? copyDoc(source.doc),
    },
    i + 1
  );
}

/** Puts `doc` in a page's place, as an editor writes back the document
 *  of the page it edits. A page the file does not have changes nothing. */
export function setPageDoc(
  file: DiagramFile,
  id: string,
  doc: DiagramDoc
): DiagramFile {
  const i = placeOf(file, id);
  const page = file.pages[i];
  if (!page || page.doc === doc) return file;
  return withPages(
    file,
    file.pages.map((p, k) => (k === i ? { ...p, doc } : p))
  );
}
