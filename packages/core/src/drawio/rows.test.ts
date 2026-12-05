import { describe, expect, it } from 'vitest';
import { readRows, writeRows } from '../model/rows';
import { type DrawioImported, fromDrawio } from '.';
import { joinCells } from './read';
import { fixture } from './test-helpers';
import { toDrawio } from './write';

async function read(text: string): Promise<DrawioImported> {
  const r = await fromDrawio(text);
  if (r.status !== 'ok') throw new Error(r.status);
  return r;
}

/** A page holding one draw.io table, a row per list of cells. */
function table(rows: readonly (readonly string[])[]): string {
  const cells = rows.flatMap((row, i) => [
    `<mxCell id="r${i}" value="" style="shape=tableRow;html=1;" vertex="1" parent="t"><mxGeometry y="${30 + i * 30}" width="180" height="30" as="geometry"/></mxCell>`,
    ...row.map(
      (c, j) =>
        `<mxCell id="r${i}-${j}" value="${c}" style="shape=partialRectangle;html=1;" vertex="1" parent="r${i}"><mxGeometry x="${j * 60}" width="60" height="30" as="geometry"/></mxCell>`
    ),
  ]);
  return [
    '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>',
    '<mxCell id="t" value="T" style="shape=table;startSize=30;container=1;childLayout=tableLayout;html=1;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="180" height="120" as="geometry"/></mxCell>',
    ...cells,
    '</root></mxGraphModel>',
  ].join('');
}

describe('the rows of a draw.io table', () => {
  it('parts the cells by a tab and keeps the empty ones', async () => {
    const r = await read(
      table([
        ['PK', 'id', 'int'],
        ['', 'name', 'text'],
        ['FK', 'owner', ''],
      ])
    );
    const rows = r.doc.nodes[0]?.compartments?.[0] ?? [];
    expect(rows).toEqual(['PK\tid\tint', '\tname\ttext', 'FK\towner']);
    expect(readRows(rows).cells).toEqual([
      ['PK', 'id', 'int'],
      ['', 'name', 'text'],
      ['FK', 'owner', ''],
    ]);
  });

  it('reads a table of one column as a list', async () => {
    const r = await read(table([['id'], ['name']]));
    expect(r.doc.nodes[0]?.compartments).toEqual([['id', 'name']]);
  });

  it('comes back with an empty key cell after being written', async () => {
    const first = await read(fixture('shapes.drawio'));
    const node = first.doc.nodes.find(n => n.id === 'table');
    expect(node?.compartments).toEqual([['PK\tid', '\tname']]);
    const again = await read((await toDrawio(first.doc)).text);
    expect(again.doc.nodes.find(n => n.id === 'table')?.compartments).toEqual(
      node?.compartments
    );
  });

  it('keeps the tabs at the ends of a row written as a stack row', async () => {
    const rows = ['PK\t', '\temail\ttext', 'PK\tid\tbigint'];
    const written = await toDrawio({
      version: 1,
      kind: 'er',
      nodes: [{ id: 'T', label: 'T', compartments: [rows] }],
      edges: [],
    });
    const back = await read(written.text);
    expect(back.doc.nodes[0]?.compartments).toEqual([rows]);
  });

  it('joins cells as writeRows writes a table row', () => {
    const cases = [
      ['PK', 'id', 'int'],
      ['', 'name', 'text'],
      ['PK', '', ''],
      ['', ''],
      [' a ', 'b\tc', 'd\ne', ''],
      ['x'],
      [],
    ];
    for (const cells of cases)
      expect(joinCells(cells)).toBe(writeRows([cells], 'table')[0]);
  });
});
