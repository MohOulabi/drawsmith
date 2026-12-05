import { describe, expect, it } from 'vitest';
import { corpusBoxDocs } from '../../model/test-rows';
import type { DiagramDoc } from '../../model/types';
import { DEFAULT_THEME } from '../../theme/theme';
import { round2 } from '../format';
import { drawDoc } from '../test-setup';
import { rowAtPoint, rowBoxes } from './rows';
import type { SceneElement, SceneText } from './types';

/** Every text record among some elements, groups opened. */
function texts(elements: readonly SceneElement[]): SceneText[] {
  return elements.flatMap(e =>
    e.type === 'text' ? [e] : e.type === 'g' ? texts(e.children) : []
  );
}

/** For each node with rows, where the scene drew each cell's first line
 *  and where `rowBoxes` says the cell starts, both as `x y text`. */
function places(doc: DiagramDoc): { drawn: string[]; boxed: string[] } {
  const { measured, geometry, scene } = drawDoc(doc);
  const drawn: string[] = [];
  const boxed: string[] = [];
  for (const node of doc.nodes) {
    if (!node.compartments) continue;
    const text = measured.nodes.find(t => t.id === node.id);
    const box = geometry.nodes.find(b => b.id === node.id);
    const item = scene.items.find(i => i.id === node.id && i.part === 'node');
    if (!text?.compartments || !box || !item) continue;
    const words = new Set<string>();
    for (const row of text.compartments.flatMap(c => c.rows))
      for (const cell of row) for (const line of cell.lines) words.add(line);
    for (const t of texts(item.elements))
      if (words.has(t.text) && t.fill !== undefined)
        drawn.push(`${node.id} ${t.x} ${t.y} ${t.text}`);
    for (const r of rowBoxes(text, box, DEFAULT_THEME, node.style?.padding)) {
      const row = text.compartments[r.compartment]?.rows[r.row] ?? [];
      row.forEach((cell, i) => {
        const at = r.cells[i];
        const line = cell.lines[0];
        if (!at || !line) return;
        const x = cell.rtl && row.length === 1 ? at.x + at.w : at.x;
        boxed.push(
          `${node.id} ${round2(x)} ${round2(at.y + cell.baseline)} ${line}`
        );
      });
    }
  }
  return { drawn, boxed };
}

describe('rowBoxes', () => {
  it('starts each cell where the scene draws its words, over the corpus', () => {
    let cells = 0;
    for (const { name, doc } of corpusBoxDocs()) {
      const { drawn, boxed } = places(doc);
      const seen = new Set(drawn);
      for (const b of boxed) expect(seen.has(b), `${name}: ${b}`).toBe(true);
      cells += boxed.length;
    }
    expect(cells).toBeGreaterThan(1000);
  });

  it('leaves out rows a fixed height hides', () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        {
          id: 't',
          label: 'T',
          h: 60,
          compartments: [['PK\tid\tint', '\tname\ttext', '\ta\tb', '\tc\td']],
        },
      ],
      edges: [],
    };
    const { measured, geometry } = drawDoc(doc);
    const text = measured.nodes[0];
    const box = geometry.nodes[0];
    if (!text || !box) throw new Error('not drawn');
    const rows = rowBoxes(text, box, DEFAULT_THEME);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(4);
    for (const r of rows) expect(r.box.y).toBeLessThan(box.y + box.h);
  });

  it('gives an empty column no room', () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'er',
      nodes: [{ id: 't', label: 'T', compartments: [['PK\t\tint']] }],
      edges: [],
    };
    const { measured, geometry } = drawDoc(doc);
    const text = measured.nodes[0];
    const box = geometry.nodes[0];
    if (!text || !box) throw new Error('not drawn');
    const [row] = rowBoxes(text, box, DEFAULT_THEME);
    expect(row?.cells.slice(0, 3).map(c => c.w > 0)).toEqual([
      true,
      false,
      true,
    ]);
  });
});

describe('rowAtPoint', () => {
  const doc: DiagramDoc = {
    version: 1,
    kind: 'er',
    nodes: [
      {
        id: 't',
        label: 'Orders',
        compartments: [['PK\tid\tbigint', '\tproduct_id\tbigint']],
      },
    ],
    edges: [],
  };
  const { measured, geometry } = drawDoc(doc);
  const text = measured.nodes[0];
  const box = geometry.nodes[0];
  if (!text || !box) throw new Error('not drawn');
  const boxes = rowBoxes(text, box, DEFAULT_THEME);

  it('finds the row and the cell under a point', () => {
    const name = boxes[1]?.cells[1];
    if (!name) throw new Error('no cell');
    expect(
      rowAtPoint(boxes, { x: name.x + 1, y: name.y + name.h / 2 })
    ).toEqual({ compartment: 0, row: 1, column: 1 });
  });

  it('gives the row alone between its cells', () => {
    const key = boxes[0]?.cells[0];
    if (!key) throw new Error('no cell');
    expect(rowAtPoint(boxes, { x: key.x + key.w + 1, y: key.y + 1 })).toEqual({
      compartment: 0,
      row: 0,
    });
  });

  it('finds nothing on the title or outside', () => {
    expect(rowAtPoint(boxes, { x: box.x + 4, y: box.y + 2 })).toBeNull();
    expect(rowAtPoint(boxes, { x: box.x - 4, y: box.y + box.h / 2 })).toBe(
      null
    );
  });
});
