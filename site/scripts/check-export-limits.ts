// Holds the export limits page (`reference/export-limits.mdx`) to the
// code, so it cannot drift from what the outputs do:
//
// - its table of what each output keeps is the row each output has in
//   `scene-words.losses.ts`, the one list of what each output leaves out,
//   and its list of Mermaid types that write a link is `MERMAID_LOSSES`;
// - every code of the Mermaid and draw.io writers but `internal-error` is
//   in its table, and every code its tables name is one the writer gives;
// - every code a PNG or a PDF warning can carry is named;
// - each sizing code it links on the warnings page is a layout code;
// - the PNG size limits and the PDF's page limit are the code's numbers.
//
// Part of `bun run check` (`check.ts`), before the build.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DRAWIO_WRITE_WARNING_CODES } from '@drawsmith/core/drawio/write';
import { LAYOUT_CODES } from '@drawsmith/core/layout';
import { MERMAID_WRITE_WARNING_CODES } from '@drawsmith/core/mermaid/write';
import { DEFAULT_MAX_PIXELS, MAX_SIDE } from '@drawsmith/export/browser';
import {
  MERMAID_LOSSES,
  RICH_TEXT_LOSSES,
  SCENE_WORD_LOSSES,
  type SceneWord,
} from '../../packages/core/src/svg/scene-words.losses.ts';

const HERE = join(import.meta.dir, '..');
const ROOT = join(HERE, '..');

/** The page, from the site's folder. */
export const EXPORT_LIMITS_PAGE = 'content/docs/reference/export-limits.mdx';

/** The rows of the page's table of what each output keeps, by the name
 *  each row starts with, and the output of the losses list it stands
 *  for. */
const KEPT_ROWS: Record<string, keyof typeof SCENE_WORD_LOSSES> = {
  SVG: 'svg',
  Markdown: 'markdown',
  PNG: 'png',
  PDF: 'pdf',
};

/** The table's columns after the output, in order. */
const KEPT_COLUMNS: readonly SceneWord[] = [
  'href',
  'opacity',
  'shadow',
  'rotation',
];

/** A number as the page writes it, with commas between thousands. */
function written(n: number): string {
  return n.toLocaleString('en-US');
}

/** The rows of the Markdown table under the heading `heading`, as
 *  lists of cells. */
function tableUnder(page: string, heading: string): string[][] {
  const at = page.indexOf(`\n## ${heading}\n`);
  if (at < 0) return [];
  const rest = page.slice(at + heading.length + 5);
  const end = rest.search(/\n## /);
  return (end < 0 ? rest : rest.slice(0, end))
    .split('\n')
    .filter(l => l.startsWith('| ') && !/^\|\s*-/.test(l))
    .slice(1)
    .map(l =>
      l
        .slice(2, -2)
        .split(' | ')
        .map(c => c.trim())
    );
}

/** The codes a union of string literals in a source file declares, for
 *  `code:` in the interface named. */
function unionCodes(file: string, name: string): string[] {
  const text = readFileSync(join(ROOT, file), 'utf8');
  const start = text.indexOf(`export interface ${name}`);
  if (start < 0) throw new Error(`${file} declares no ${name}`);
  const line = /\n\s*code:([^;]+);/.exec(text.slice(start))?.[1] ?? '';
  return [...line.matchAll(/'([a-z-]+)'/g)].map(m => m[1] ?? '');
}

/** The codes the first cell of each row names after `with`. */
function codesOf(rows: string[][]): Set<string> {
  return new Set(
    rows.flatMap(r =>
      [...(r[0] ?? '').matchAll(/, with `([a-z-]+)`$/g)].map(m => m[1] ?? '')
    )
  );
}

/** What on the export limits page disagrees with the code. */
export function exportLimitsProblems(): string[] {
  const page = readFileSync(join(HERE, EXPORT_LIMITS_PAGE), 'utf8');
  const found: string[] = [];

  // What each output keeps.
  const kept = tableUnder(page, 'What each output keeps');
  for (const [row, output] of Object.entries(KEPT_ROWS)) {
    const cells = kept.find(r => r[0] === row);
    if (!cells) {
      found.push(`the table of what each output keeps has no ${row} row`);
      continue;
    }
    const loses = SCENE_WORD_LOSSES[output].loses;
    KEPT_COLUMNS.forEach((word, i) => {
      const want = loses.includes(word) ? 'Lost' : 'Kept';
      if (cells[i + 1] !== want)
        found.push(`${row} says ${cells[i + 1]} for ${word}, not ${want}`);
    });
    const linkInLabel = RICH_TEXT_LOSSES[output].loses.includes('link');
    if (linkInLabel !== loses.includes('href'))
      found.push(
        `${row} keeps a link in a label otherwise than a node's link, which the page says is the same`
      );
  }
  const mermaid = kept.find(r => r[0] === 'Mermaid');
  if (mermaid?.slice(2).join() !== 'Lost,Lost,Lost')
    found.push(
      'the Mermaid row does not say opacity, shadow and turn are lost'
    );
  const linking = Object.entries(MERMAID_LOSSES)
    .filter(([, l]) => l.link)
    .map(([type]) => `\`${type}\``)
    .join(', ');
  if (!page.includes(`a node's link only in these types: ${linking}.`))
    found.push(`the Mermaid types that write a link are not ${linking}`);

  // The writers' codes.
  for (const [heading, codes] of [
    ['Mermaid text', MERMAID_WRITE_WARNING_CODES],
    ['draw.io files', DRAWIO_WRITE_WARNING_CODES],
  ] as const) {
    const named = codesOf(tableUnder(page, heading));
    const all: readonly string[] = codes;
    for (const code of all)
      if (code !== 'internal-error' && !named.has(code))
        found.push(`${heading} does not name \`${code}\``);
    for (const code of named)
      if (!all.includes(code))
        found.push(
          `${heading} names \`${code}\`, which its writer never gives`
        );
  }

  // The PNG and PDF warnings.
  for (const code of [
    ...unionCodes('packages/export/src/png/fonts.ts', 'PngWarning'),
    ...unionCodes('packages/export/src/pdf/index.ts', 'PdfWarning'),
  ])
    if (!page.includes(`\`${code}\``))
      found.push(`the page never names \`${code}\``);

  // Sizing codes linked on the warnings page.
  const layout: readonly string[] = LAYOUT_CODES;
  for (const m of page.matchAll(/warnings#code-layout-([a-z-]+)\)/g))
    if (!layout.includes(m[1] ?? ''))
      found.push(`the page links ${m[1]}, which is no layout code`);

  // The numbers.
  for (const n of [DEFAULT_MAX_PIXELS, MAX_SIDE])
    if (!page.includes(written(n)))
      found.push(`the page does not give the limit ${written(n)}`);
  const pdfPage = readFileSync(
    join(ROOT, 'packages/export/src/pdf/page.ts'),
    'utf8'
  );
  const points = Number(
    /export const MAX_PAGE_SIDE = ([\d_]+)/
      .exec(pdfPage)?.[1]
      ?.replace(/_/g, '')
  );
  if (!page.includes(`${points / 72} inches`))
    found.push(`the PDF's page limit is ${points / 72} inches`);
  return found;
}
