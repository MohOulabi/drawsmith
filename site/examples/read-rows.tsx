import { coerceDoc } from '@drawsmith/core';
import { readRows, writeRows } from '@drawsmith/core/document';
import { StaticDiagram } from '@drawsmith/react/server';

// An entity's rows as a document stores them: a tab between cells, and a
// row with no key starting with a tab.
const stored = ['PK\tid\tbigint', '\temail\ttext'];

// readRows gives each row's cells by column. writeRows writes cells as
// rows in tab form, here a new row with a key, and the box is drawn with
// the rows written.
export function ReadRows() {
  const rows = readRows(stored, 'er');
  const written = writeRows([...rows.cells, ['FK', 'team_id', 'bigint']]);
  const { doc } = coerceDoc({
    version: 1,
    kind: 'er',
    nodes: [{ id: 'users', label: 'Users', compartments: [written] }],
    edges: [],
  });
  return (
    <div>
      <StaticDiagram doc={doc} title='Users' />
      <h3 className='example-subhead'>
        {rows.form}, with the columns {rows.columns.join(', ')}
      </h3>
      <ul className='example-list'>
        {rows.cells.map((cells, i) => (
          <li key={stored[i]}>
            {cells.map((cell, c) => (
              <code key={rows.columns[c]}>{cell || '(empty)'}</code>
            ))}
          </li>
        ))}
      </ul>
      <h3 className='example-subhead'>Written back</h3>
      <ul className='example-list'>
        {written.map(row => (
          <li key={row}>
            <code>{JSON.stringify(row)}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}
