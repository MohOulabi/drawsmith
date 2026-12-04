/* The reference pages written by hand hold two lists that are not drawn
   from the code when the site is built: the document format's limits and
   draw.io's keys. Each row is held here to the constant it restates, in
   order, so a change to either fails until the page says it too. */

import { readFileSync } from 'node:fs';
import { LIMITS } from '@drawsmith/core';
import { describe, expect, it } from 'vitest';
import { DRAWIO_BINDINGS } from '@/components/editor/drawio-bindings';

/** The rows of the table under a heading of a reference page, as cells. */
function rowsUnder(page: string, heading: string): string[][] {
  const text = readFileSync(
    new URL(`../site/content/docs/reference/${page}.mdx`, import.meta.url),
    'utf8'
  );
  const from = text.indexOf(`\n## ${heading}\n`);
  expect(from, `${page} has the heading ${heading}`).toBeGreaterThan(-1);
  const lines = text.slice(from).split('\n');
  const start = lines.findIndex(l => l.startsWith('| ---'));
  const rows: string[][] = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith('| ')) break;
    rows.push(
      line
        .split('|')
        .slice(1, -1)
        .map(cell => cell.trim())
    );
  }
  return rows;
}

describe('the document format page', () => {
  it('lists every limit with its value, in order', () => {
    const rows = rowsUnder('document-format', 'Limits');
    expect(rows.map(r => [r[0], r[1]])).toEqual(
      Object.entries(LIMITS).map(([key, value]) => [
        `\`${key}\``,
        value.toLocaleString('en-US'),
      ])
    );
  });
});

describe('the keys page', () => {
  it("lists draw.io's chords in order", () => {
    const rows = rowsUnder('keys', "draw.io's keys");
    expect(rows.map(r => r[0])).toEqual(DRAWIO_BINDINGS.map(b => b.keys));
    // A row that names a command names the one the binding runs.
    rows.forEach((row, i) => {
      const binding = DRAWIO_BINDINGS[i];
      const named = /^`(\w+)`/.exec(row[1] ?? '')?.[1];
      if (named)
        expect(binding && 'command' in binding && binding.command).toBe(named);
      else expect(binding && 'action' in binding).toBe(true);
    });
  });
});
