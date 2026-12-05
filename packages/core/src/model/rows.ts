/* The rows of a class or entity box, read as cells and written back. The
   measurer, the scene and every writer of rows ask here, so a row has one
   reading everywhere.

   A compartment is read in the first form that fits:

   - Tab form: some row holds a tab. Each row is cut at its own tabs, and a
     row with no tab is one cell, the first.
   - Space form: some row has two or more spaces between words or at its
     start. When the rows line up (no row's words cross the place where
     another row's column starts) they are cut at those places, as a table
     padded for a fixed-width font reads. Otherwise each row is cut at its
     own runs of two or more spaces.
   - List form: anything else, one cell per row.

   Rows are written in tab form: cells joined by one tab, with a tab after a
   row's only cell, so a table row always holds one. */

import type { Id, KindName } from './types';

/** What a column of a table holds. `text` is a column with no known role. */
export type ColumnRole = 'key' | 'name' | 'type' | 'comment' | 'text';

/** One compartment's rows, read as cells. */
export interface Rows {
  /** How the rows are drawn: as columns, or one line each. */
  form: 'table' | 'list';
  /** One per column the rows have, or may be given. In an entity document
   *  (`kind: 'er'`) a table's columns are key, name, type and comment, in
   *  that order, and so are the cells a list's rows may be given. */
  columns: readonly ColumnRole[];
  /** One list per row, one string per column, each trimmed. A list row's
   *  words are its one cell, or its name cell in an entity document. */
  cells: readonly (readonly string[])[];
}

/** A row of a node, or one cell of it. A place, never written into a
 *  document. */
export interface RowRef {
  /** The node. */
  id: Id;
  /** Which compartment, from 0. */
  compartment: number;
  /** Which row of it, from 0. */
  row: number;
  /** Which column, from 0. Absent: the row as a whole. */
  column?: number;
}

/** A class member, cut only where it is safe to cut. */
export interface Member {
  /** `+` public, `-` private, `#` protected, `~` package, or none. */
  visibility: '+' | '-' | '#' | '~' | '';
  /** The rest, as written. */
  text: string;
  /** True when the rest holds a `(`, which is how Mermaid tells a method. */
  method: boolean;
}

/** The key marks of a table: `PK`, `FK` and `UK`, alone or with commas. */
const KEY_CELL = /^(PK|FK|UK)(\s*,\s*(PK|FK|UK))*$/;

/** Two or more spaces between words or at the start: a column in the
 *  older, padded form. */
const SPACED = /\S {2,}\S|^ {2,}\S/;

/** The columns of an entity table, by place. */
const ENTITY: readonly ColumnRole[] = ['key', 'name', 'type', 'comment'];

/** Whether a first cell is a key mark, or empty. */
function keyOrEmpty(cell: string | undefined): boolean {
  return !cell || KEY_CELL.test(cell);
}

/** Rows padded for a fixed-width font, cut where any row starts a column
 *  after two or more spaces; null when some row's words cross one of
 *  those places, which is a table that does not line up. */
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

/** Each row cut at its own runs of two or more spaces. Where some rows
 *  start with a key mark, the rows that start with other words get an
 *  empty first cell, so their words line up with the names. */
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

/** Every row given `n` cells, empty ones added at the end. */
function padded(cells: string[][], n: number): string[][] {
  for (const r of cells) while (r.length < n) r.push('');
  return cells;
}

/**
 * Reads one compartment's rows as cells. `kind` is the kind of the
 * document the box is drawn in.
 *
 * In an entity document a table's cells are key, name, type and comment by
 * place: a padded table whose first column is not keys is given an empty
 * key column first. In any other document the first column is the keys
 * when every first cell is empty or a key mark (`PK`, `FK`, `UK`, alone or
 * with commas) and one is not empty, and the other columns have no role.
 */
export function readRows(rows: readonly string[], kind?: KindName): Rows {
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

/** A cell as it is written: a tab or a line break becomes a space, and
 *  the ends are trimmed. Spaces inside are kept. */
function tidyCell(cell: string): string {
  return cell.replace(/\r\n|[\t\r\n]/g, ' ').trim();
}

/**
 * Writes cells as rows. A table row is its cells joined by one tab, empty
 * cells at its end left off, and holds at least one tab: a row with only a
 * first cell is written with a tab after it, and an empty row as one tab.
 * A list row is its cells' words joined by a space, with runs of spaces
 * and tabs made one space. Absent `form`: a table when some row has words
 * after its first cell.
 */
export function writeRows(
  cells: readonly (readonly string[])[],
  form?: 'table' | 'list'
): string[] {
  const table = form
    ? form === 'table'
    : cells.some(r => r.slice(1).some(c => tidyCell(c) !== ''));
  if (!table)
    return cells.map(r =>
      r
        .map(c => c.replace(/[ \t]*\t[ \t]*| {2,}/g, ' ').trim())
        .filter(c => c !== '')
        .join(' ')
    );
  return cells.map(r => {
    const row = r.map(tidyCell);
    while (row.length > 0 && row[row.length - 1] === '') row.pop();
    return row.length > 1 ? row.join('\t') : `${row[0] ?? ''}\t`;
  });
}

/** The name of a row: its name cell. Empty when the rows have no name
 *  column, as outside an entity document. */
export function rowName(rows: Rows, row: number): string {
  const at = rows.columns.indexOf('name');
  return at < 0 ? '' : (rows.cells[row]?.[at] ?? '');
}

const VISIBILITY = new Set(['+', '-', '#', '~']);

/** Reads a class member: its visibility mark, if it starts with one, and
 *  the rest as written. */
export function readMember(text: string): Member {
  const first = text.charAt(0);
  const mark = VISIBILITY.has(first) ? (first as Member['visibility']) : '';
  const rest = mark ? text.slice(1) : text;
  return { visibility: mark, text: rest, method: rest.includes('(') };
}

/** Writes a class member back: its visibility mark, then the rest. */
export function writeMember(
  member: Pick<Member, 'visibility' | 'text'>
): string {
  return `${member.visibility}${member.text}`;
}
