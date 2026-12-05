import { describe, expect, it } from 'vitest';
import { readMember, readRows, rowName, writeMember, writeRows } from './rows';
import { corpusBoxDocs } from './test-rows';

/* How tables were cut before rows were read one way: every row at the
   character offsets where any row starts a column, a tab read as two
   spaces, and a cell whose words cross a column start kept whole and
   marked in `spans`. Kept here to hold that a table that lines up is read
   exactly as it was. */
function splitColumns(rows: readonly string[]): {
  cells: string[][];
  spans: boolean[][];
} {
  const plain = rows.map(r => r.replace(/\t/g, '  ').trimEnd());
  const starts = new Set<number>([0]);
  for (const r of plain)
    for (const m of r.matchAll(/ {2,}(?=\S)/g))
      starts.add((m.index ?? 0) + m[0].length);
  const cuts = [...starts].sort((a, b) => a - b);
  const cells: string[][] = [];
  const spans: boolean[][] = [];
  for (const r of plain) {
    const row: string[] = [];
    const span: boolean[] = [];
    let open = -1;
    cuts.forEach((at, i) => {
      const end = cuts[i + 1] ?? r.length;
      const part = r.slice(at, Math.max(at, end));
      const joins = at > 0 && at < r.length && r[at - 1] !== ' ';
      if (joins && open >= 0) {
        row[open] = `${row[open]}${part}`;
        span[open] = true;
        row.push('');
        span.push(false);
      } else {
        open = i;
        row.push(part);
        span.push(false);
      }
    });
    cells.push(row.map(c => c.trim()));
    spans.push(span);
  }
  return { cells, spans };
}

function isTabular(rows: readonly string[]): boolean {
  return rows.some(r => /\S( {2,}|\t)\S|^( {2,}|\t)\S/.test(r));
}

/** Rows in tab form padded as the readers wrote them before: each column
 *  as wide as its widest cell and two spaces from the next, a column no
 *  row uses left out. */
function padTabs(rows: readonly string[]): string[] {
  const cells = rows.map(r => r.split('\t'));
  const n = Math.max(...cells.map(r => r.length));
  const used = [...Array(n).keys()].filter(i => cells.some(r => r[i]));
  const width = used.map(i => Math.max(...cells.map(r => (r[i] ?? '').length)));
  return cells.map(r =>
    used
      .map((i, k) => (r[i] ?? '').padEnd((width[k] ?? 0) + 2))
      .join('')
      .trimEnd()
  );
}

/** Each row without the empty cells at its end. */
function trimmed(cells: readonly (readonly string[])[]): string[][] {
  return cells.map(r => {
    const row = [...r];
    while (row.length > 0 && row[row.length - 1] === '') row.pop();
    return row;
  });
}

describe('readRows', () => {
  describe('tab form', () => {
    it('cuts each row at its own tabs', () => {
      const r = readRows(['PK\tid\tbigint', '\temail\ttext\tthe  mail']);
      expect(r.form).toBe('table');
      expect(r.cells).toEqual([
        ['PK', 'id', 'bigint', ''],
        ['', 'email', 'text', 'the  mail'],
      ]);
    });

    it('reads a row with no tab as its first cell', () => {
      const r = readRows(['PK\tid', 'note']);
      expect(r.cells).toEqual([
        ['PK', 'id'],
        ['note', ''],
      ]);
    });

    it('reads a key alone as a table row', () => {
      expect(readRows(['PK\t'])).toMatchObject({
        form: 'table',
        cells: [['PK', '']],
      });
    });

    it('keeps an empty middle cell', () => {
      expect(readRows(['PK\t\tint']).cells).toEqual([['PK', '', 'int']]);
    });

    it('wins over spaces', () => {
      expect(readRows(['a  b\tc']).cells).toEqual([['a  b', 'c']]);
    });
  });

  describe('space form', () => {
    it('cuts rows that line up where their columns start', () => {
      const r = readRows(['PK  id    uuid', '    name  text']);
      expect(r.form).toBe('table');
      expect(r.cells).toEqual([
        ['PK', 'id', 'uuid'],
        ['', 'name', 'text'],
      ]);
    });

    it('cuts a cell padded by one space where the other rows say', () => {
      const r = readRows(['organization_id uuid', 'id              uuid']);
      expect(r.cells).toEqual([
        ['organization_id', 'uuid'],
        ['id', 'uuid'],
      ]);
    });

    it('cuts rows that do not line up one by one', () => {
      const r = readRows(['PK  id  bigint', 'FK  product_id  bigint']);
      expect(r.cells).toEqual([
        ['PK', 'id', 'bigint'],
        ['FK', 'product_id', 'bigint'],
      ]);
    });

    it('gives a row that starts with spaces an empty first cell', () => {
      const r = readRows(['PK  id  bigint', '  quantity_in_stock  int']);
      expect(r.cells).toEqual([
        ['PK', 'id', 'bigint'],
        ['', 'quantity_in_stock', 'int'],
      ]);
    });

    it('lines a row with no key up under the names of rows with keys', () => {
      const r = readRows(['PK  id  bigint', 'quantity_in_stock  int']);
      expect(r.cells).toEqual([
        ['PK', 'id', 'bigint'],
        ['', 'quantity_in_stock', 'int'],
      ]);
    });

    it('keeps one space as part of a word', () => {
      expect(readRows(['name  varchar (255)']).cells).toEqual([
        ['name', 'varchar (255)'],
      ]);
    });
  });

  describe('list form', () => {
    it('reads rows with no tab and no run of spaces one cell each', () => {
      expect(readRows(['+id: int', '+run() void'])).toEqual({
        form: 'list',
        columns: ['text'],
        cells: [['+id: int'], ['+run() void']],
      });
    });

    it('reads one word alone as a list', () => {
      expect(readRows(['PK']).form).toBe('list');
    });

    it('reads no rows as an empty list', () => {
      expect(readRows([])).toEqual({
        form: 'list',
        columns: ['text'],
        cells: [],
      });
    });
  });

  describe('the roles of the columns', () => {
    it('reads an entity table in tab form by place', () => {
      const r = readRows(['ID\tid\tint'], 'er');
      expect(r.columns).toEqual(['key', 'name', 'type', 'comment']);
      expect(r.cells).toEqual([['ID', 'id', 'int', '']]);
    });

    it('gives a padded entity table with no keys an empty key column', () => {
      const r = readRows(['id    int', 'name  text'], 'er');
      expect(r.columns).toEqual(['key', 'name', 'type', 'comment']);
      expect(r.cells).toEqual([
        ['', 'id', 'int', ''],
        ['', 'name', 'text', ''],
      ]);
    });

    it('reads a padded entity table whose first column is empty as keys', () => {
      const r = readRows(['    name  text'], 'er');
      expect(r.cells).toEqual([['', 'name', 'text', '']]);
    });

    it('names further cells of an entity row as text', () => {
      expect(readRows(['PK\tid\tint\tsays\tmore'], 'er').columns).toEqual([
        'key',
        'name',
        'type',
        'comment',
        'text',
      ]);
    });

    it('offers an entity list key, name, type and comment', () => {
      expect(readRows(['id', 'name'], 'er')).toEqual({
        form: 'list',
        columns: ['key', 'name', 'type', 'comment'],
        cells: [
          ['', 'id', '', ''],
          ['', 'name', '', ''],
        ],
      });
    });

    it('takes a first column of PK, FK and UK as keys anywhere', () => {
      const r = readRows(['PK, FK  id  int', '        a   b', 'UK      c   d']);
      expect(r.columns).toEqual(['key', 'text', 'text']);
    });

    it('takes only PK, FK and UK as keys', () => {
      const r = readRows(['ID   int', 'URL  text']);
      expect(r.columns).toEqual(['text', 'text']);
    });

    it('takes no key column when every first cell is empty', () => {
      expect(readRows(['\ta\tb']).columns).toEqual(['text', 'text', 'text']);
    });
  });

  describe('the corpus', () => {
    const docs = corpusBoxDocs();
    const tables = docs.flatMap(({ name, doc }) =>
      doc.nodes.flatMap(n =>
        (n.compartments ?? []).map(rows => ({ name, kind: doc.kind, rows }))
      )
    );

    it('has tables to read', () => {
      expect(tables.filter(t => isTabular(t.rows)).length).toBeGreaterThan(100);
    });

    it('reads every table that lines up as it was read before', () => {
      let lined = 0;
      for (const table of tables) {
        const rows = table.rows.some(r => r.includes('\t'))
          ? padTabs(table.rows)
          : table.rows;
        if (!isTabular(rows)) continue;
        const before = splitColumns(rows);
        if (before.spans.some(r => r.some(Boolean))) continue;
        lined++;
        expect(readRows(rows).cells).toEqual(before.cells);
      }
      expect(lined).toBeGreaterThan(50);
    });

    it('reads an entity table in tab form as the same rows padded', () => {
      let tabbed = 0;
      for (const { kind, rows } of tables) {
        if (kind !== 'er' || !rows.some(r => r.includes('\t'))) continue;
        tabbed++;
        expect(readRows(rows, kind)).toEqual(readRows(padTabs(rows), kind));
      }
      expect(tabbed).toBeGreaterThan(20);
    });

    it('reads every table that does not line up row by row', () => {
      let crossing = 0;
      for (const { rows } of tables) {
        if (!isTabular(rows)) continue;
        if (!splitColumns(rows).spans.some(r => r.some(Boolean))) continue;
        crossing++;
        const read = readRows(rows);
        for (const [i, row] of read.cells.entries())
          expect(row.filter(Boolean).join(' ')).toBe(
            (rows[i] ?? '').trim().split(/\s+/).join(' ')
          );
      }
      expect(crossing).toBeGreaterThan(0);
    });

    it('gives back the same cells after writing them', () => {
      for (const { name, kind, rows } of tables) {
        const read = readRows(rows, kind);
        const again = readRows(writeRows(read.cells, read.form), kind);
        expect({ name, ...again }).toEqual({ name, ...read });
      }
    });
  });
});

describe('writeRows', () => {
  it('parts the cells of a table by one tab', () => {
    expect(writeRows([['PK', 'id', 'bigint']])).toEqual(['PK\tid\tbigint']);
  });

  it('starts a row with no key with a tab', () => {
    expect(writeRows([['', 'email', 'text']])).toEqual(['\temail\ttext']);
  });

  it('leaves off empty cells at the end', () => {
    expect(writeRows([['', 'email', '', '']], 'table')).toEqual(['\temail']);
  });

  it('writes a row with only a first cell with a tab after it', () => {
    expect(writeRows([['PK', '', '']], 'table')).toEqual(['PK\t']);
    expect(writeRows([['', '']], 'table')).toEqual(['\t']);
  });

  it('tidies each cell and keeps the spaces inside it', () => {
    expect(writeRows([[' PK ', 'first  name', 'a\tb\nc']])).toEqual([
      'PK\tfirst  name\ta b c',
    ]);
  });

  it('writes a list row as its words', () => {
    expect(writeRows([['a  b'], [' c\td ']])).toEqual(['a b', 'c d']);
    expect(writeRows([['', 'id', '', '']], 'list')).toEqual(['id']);
  });

  it('gives back made-up cells with an empty cell in every place', () => {
    const words = [
      'id',
      'user name',
      'first  name',
      'varchar (255)',
      'PK',
      'FK, UK',
      '"the  quoted"',
      'اسم',
    ];
    let n = 0;
    for (const columns of [2, 3, 4, 5])
      for (let empty = 0; empty < columns; empty++)
        for (const kind of [undefined, 'er'] as const) {
          const cells = [0, 1, 2].map(r =>
            Array.from({ length: columns }, (_, c) =>
              c === (empty + r) % columns
                ? ''
                : (words[(r * 3 + c + n) % words.length] ?? '')
            )
          );
          n++;
          const back = readRows(writeRows(cells, 'table'), kind);
          expect(back.form).toBe('table');
          expect(trimmed(back.cells)).toEqual(trimmed(cells));
        }
  });
});

describe('rowName', () => {
  it('is the name cell of an entity row', () => {
    const rows = readRows(['PK\tid\tint', '\t\ttext'], 'er');
    expect(rowName(rows, 0)).toBe('id');
    expect(rowName(rows, 1)).toBe('');
  });

  it('is the words of an entity list row', () => {
    expect(rowName(readRows(['id'], 'er'), 0)).toBe('id');
  });

  it('is empty outside an entity document', () => {
    expect(rowName(readRows(['PK\tid\tint']), 0)).toBe('');
  });
});

describe('readMember and writeMember', () => {
  it('reads the visibility and keeps the rest as written', () => {
    expect(readMember('+ name: String')).toEqual({
      visibility: '+',
      text: ' name: String',
      method: false,
    });
    expect(readMember('-String name$')).toMatchObject({ visibility: '-' });
    expect(readMember('run(int x) bool*')).toEqual({
      visibility: '',
      text: 'run(int x) bool*',
      method: true,
    });
  });

  it('writes back what it read', () => {
    for (const s of ['+id', '#Map<String, List<Int>> map', '~go()', 'x', ''])
      expect(writeMember(readMember(s))).toBe(s);
  });

  it('changes only the first character for another visibility', () => {
    const m = readMember('-name: String');
    expect(writeMember({ ...m, visibility: '#' })).toBe('#name: String');
  });
});
