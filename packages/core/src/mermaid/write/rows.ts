/* The reading of a box's rows, for the writer alone. It is a copy of
   `readRows` in `model/rows.ts`, since `toMermaid` may not load a file the
   readers load; `rows.test.ts` beside it holds the two equal. Change both
   together. */

import type { BuiltinKind } from '../../model/types';

/** What a column of a table holds. `text` is a column with no known role. */
export type ColumnRole = 'key' | 'name' | 'type' | 'comment' | 'text';

/** One compartment's rows, read as cells. */
export interface Rows {
  /** How the rows are drawn: as columns, or one line each. */
  form: 'table' | 'list';
  /** One per column the rows have, or may be given. */
  columns: readonly ColumnRole[];
  /** One list per row, one string per column, each trimmed. */
  cells: readonly (readonly string[])[];
}

/** The key marks of a table: `PK`, `FK` and `UK`, alone or with commas. */
export const KEY_CELL = /^(PK|FK|UK)(\s*,\s*(PK|FK|UK))*$/;

/** Two or more spaces between words or at the start: a column in the
 *  older, padded form. */
const SPACED = /\S {2,}\S|^ {2,}\S/;

/** The columns of an entity table, by place. */
const ENTITY: readonly ColumnRole[] = ['key', 'name', 'type', 'comment'];

function keyOrEmpty(cell: string | undefined): boolean {
  return !cell || KEY_CELL.test(cell);
}

function cutAligned(rows: readonly string[]): string[][] | null {
  const plain = rows.map(r => r.trimEnd());
  const starts = new Set<number>([0]);
  for (const r of plain)
    for (const m of r.matchAll(/ {2,}(?=\S)/g))
      starts.add((m.index ?? 0) + m[0].length);
  const cuts = [...starts].sort((a, b) => a - b);
  const out: string[][] = [];
  for (const r of plain) {
    const row: string[] = [];
    for (let i = 0; i < cuts.length; i++) {
      const at = cuts[i] ?? 0;
      if (at > 0 && at < r.length && r[at - 1] !== ' ') return null;
      row.push(r.slice(at, Math.max(at, cuts[i + 1] ?? r.length)).trim());
    }
    out.push(row);
  }
  return out;
}

function cutEach(rows: readonly string[]): string[][] {
  const out = rows.map(r => {
    const words = r.trim();
    const cells = words === '' ? [] : words.split(/ {2,}/);
    return /^ {2,}\S/.test(r) ? ['', ...cells] : cells;
  });
  if (out.some(r => r[0] !== undefined && KEY_CELL.test(r[0])))
    for (const r of out) if (!keyOrEmpty(r[0])) r.unshift('');
  return out;
}

function padded(cells: string[][], n: number): string[][] {
  for (const r of cells) while (r.length < n) r.push('');
  return cells;
}

/** Reads one compartment's rows as cells, as `readRows` does. */
export function readRows(rows: readonly string[], kind?: BuiltinKind): Rows {
  const entity = kind === 'er';
  const tabbed = rows.some(r => r.includes('\t'));
  if (!tabbed && !rows.some(r => SPACED.test(r))) {
    const words = rows.map(r => r.trim());
    return entity
      ? {
          form: 'list',
          columns: ENTITY,
          cells: words.map(w => ['', w, '', '']),
        }
      : { form: 'list', columns: ['text'], cells: words.map(w => [w]) };
  }
  const cells = tabbed
    ? rows.map(r => r.split('\t').map(c => c.trim()))
    : (cutAligned(rows) ?? cutEach(rows));
  const keyed = cells.every(r => keyOrEmpty(r[0]));
  if (entity) {
    if (!tabbed && !keyed) for (const r of cells) r.unshift('');
    const n = Math.max(ENTITY.length, ...cells.map(r => r.length));
    const columns = [...ENTITY];
    while (columns.length < n) columns.push('text');
    return { form: 'table', columns, cells: padded(cells, n) };
  }
  const n = Math.max(2, ...cells.map(r => r.length));
  const columns: ColumnRole[] = [];
  while (columns.length < n) columns.push('text');
  if (keyed && cells.some(r => r[0])) columns[0] = 'key';
  return { form: 'table', columns, cells: padded(cells, n) };
}
