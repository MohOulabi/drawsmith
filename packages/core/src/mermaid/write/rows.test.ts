import { describe, expect, it } from 'vitest';
import { readRows as oneReading, writeRows } from '../../model/rows';
import { corpusBoxDocs } from '../../model/test-rows';
import { readRows } from './rows';

/* The writer keeps its own copy of the reading of rows. These hold it
   equal to the one the measurer and the readers use. */

const KINDS = [undefined, 'er', 'class'] as const;

/** Each row padded as a fixed-width table: every column as wide as its
 *  widest cell and two spaces from the next. */
function padded(cells: readonly (readonly string[])[]): string[] {
  const n = Math.max(...cells.map(r => r.length));
  const width = Array.from({ length: n }, (_, i) =>
    Math.max(...cells.map(r => (r[i] ?? '').length))
  );
  return cells.map(r =>
    r
      .map((c, i) => c.padEnd((width[i] ?? 0) + 2))
      .join('')
      .trimEnd()
  );
}

describe("the writer's reading of rows", () => {
  it('reads every compartment of the corpus as the one reading does', () => {
    let compartments = 0;
    for (const { doc } of corpusBoxDocs())
      for (const n of doc.nodes)
        for (const rows of n.compartments ?? [])
          for (const kind of KINDS) {
            compartments++;
            expect(readRows(rows, kind)).toEqual(oneReading(rows, kind));
          }
    expect(compartments).toBeGreaterThan(1000);
  });

  it('reads made-up rows as the one reading does', () => {
    const words = ['id', 'PK', 'FK, UK', 'first  name', 'int', 'اسم', 'x'];
    const cases: string[][] = [
      [],
      [''],
      ['id'],
      ['PK'],
      ['  name  text'],
      ['PK  id  bigint', 'FK  product_id  bigint', 'created_at  timestamptz'],
      ['ID  int', 'URL  text'],
    ];
    for (const columns of [1, 2, 3, 4, 5])
      for (let empty = 0; empty < columns; empty++) {
        const cells = [0, 1, 2].map(r =>
          Array.from({ length: columns }, (_, c) =>
            c === (empty + r) % columns
              ? ''
              : (words[(r * 2 + c + empty) % words.length] ?? '')
          )
        );
        cases.push(writeRows(cells, 'table'), writeRows(cells), padded(cells));
      }
    for (const rows of cases)
      for (const kind of KINDS)
        expect({ rows, ...readRows(rows, kind) }).toEqual({
          rows,
          ...oneReading(rows, kind),
        });
  });
});
