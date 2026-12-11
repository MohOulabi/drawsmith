/* Files of pages on the command line: telling a file from a document,
   picking the page `--page` names, the names of what is written for each
   page, and problems that carry the page they are about. */

import type { DiagramFile, DiagramPage } from '@drawsmith/core/file';
import type { Problem } from './report';

/** Reads `value` as a file of pages when it is one (or when `asFile`
 *  says every input is), through coerceFile, with what it repaired as
 *  problems placed by `locate`. Undefined for a document. */
export async function readPages(
  value: unknown,
  asFile: boolean,
  locate:
    | ((path: string) => { line: number; column: number } | undefined)
    | undefined
): Promise<{ file: DiagramFile; problems: Problem[] } | undefined> {
  const { coerceFile, isDiagramFile } = await import('@drawsmith/core/file');
  if (!asFile && !isDiagramFile(value)) return undefined;
  const { file, notes } = coerceFile(value);
  const problems = notes.map(n => {
    const where = n.path !== '' && locate ? locate(n.path) : undefined;
    return {
      severity: n.code === 'invalid-input' ? 'error' : 'warning',
      code: n.code,
      message: n.message,
      ...(where ? { line: where.line, column: where.column } : {}),
      ...(n.path !== '' ? { path: n.path } : {}),
      ...(n.page !== undefined ? { page: n.page } : {}),
    } satisfies Problem;
  });
  return { file, problems };
}

/**
 * The page `wanted` names: a page's id, else a page's name, else its
 * place counted from 1. Undefined when none does.
 */
export function pickPage(
  pages: readonly { id: string; name?: string }[],
  wanted: string
): number | undefined {
  const byId = pages.findIndex(p => p.id === wanted);
  if (byId >= 0) return byId;
  const byName = pages.findIndex(p => p.name === wanted);
  if (byName >= 0) return byName;
  if (/^[1-9][0-9]*$/.test(wanted)) {
    const n = Number(wanted);
    if (n <= pages.length) return n - 1;
  }
  return undefined;
}

/** The problem for a `--page` no page answers to. */
export function noPage(
  wanted: string,
  pages: readonly { id: string; name?: string }[]
): Problem {
  const named = pages
    .map((p, i) =>
      p.name !== undefined && p.name !== '' && p.name !== p.id
        ? `${i + 1} ${JSON.stringify(p.id)} (${JSON.stringify(p.name)})`
        : `${i + 1} ${JSON.stringify(p.id)}`
    )
    .join(', ');
  return {
    severity: 'error',
    code: 'no-page',
    message: `No page is ${JSON.stringify(wanted)}. The pages are ${named}.`,
  };
}

/** The problem for several pages bound for standard output. */
export function onePageToStdout(): Problem {
  return {
    severity: 'error',
    code: 'page-needed',
    message:
      'This file has several pages and standard output holds one: pick a page with --page, or write files.',
  };
}

/**
 * The part of an output's name each page is written under: its name, or
 * its id when it has none, kept to letters, digits, `.`, `_` and `-`
 * (any other run of characters one `-`), and made unique among the pages
 * without regard to case by `-2`, `-3` and on, in page order. The same
 * pages always give the same names.
 */
export function pageFileNames(
  pages: readonly Pick<DiagramPage, 'id' | 'name'>[]
): string[] {
  const taken = new Set<string>();
  return pages.map((page, i) => {
    const safe =
      (page.name ?? page.id)
        .normalize('NFC')
        .replace(/[^\p{L}\p{N}._-]+/gu, '-')
        .replace(/^[-.]+|[-.]+$/g, '') || `page-${i + 1}`;
    let name = safe;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${safe}-${n}`;
    taken.add(name.toLowerCase());
    return name;
  });
}

/** `problem` about the page `page`, when there is one. */
export function onPage(problem: Problem, page: string | undefined): Problem {
  return page === undefined ? problem : { ...problem, page };
}
