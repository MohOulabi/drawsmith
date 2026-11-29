import { describe, expect, it } from 'vitest';

import { codes, readDoc, uml } from './test-helpers';

describe('PlantUML entity relationship diagrams', () => {
  it('reads entities with their rows and keys', () => {
    const { doc } = readDoc(
      uml(
        [
          'entity "Customer" as cust {',
          '  *id : int <<PK>>',
          '  --',
          '  *email : text <<UK>>',
          '  referrer : int <<FK>>',
          '  created : timestamp <<generated>>',
          '}',
          'entity Order',
          'cust ||--o{ Order',
        ].join('\n')
      )
    );
    expect(doc.kind).toBe('er');
    expect(doc.nodes.map(n => [n.id, n.label, n.compartments ?? null])).toEqual(
      [
        [
          'cust',
          'Customer',
          [
            [
              'PK  *id       int',
              'UK  *email    text',
              'FK  referrer  int',
              '    created   timestamp  generated',
            ],
          ],
        ],
        ['Order', 'Order', null],
      ]
    );
  });

  it("reads every crow's foot and both kinds of line", () => {
    const { doc } = readDoc(
      uml('A ||--|| B\nA |o--o| C\nA }o--o{ D\nA }|..|{ E : label')
    );
    expect(
      doc.edges.map(e => [
        e.to,
        e.fromHead,
        e.toHead,
        e.dash ?? false,
        e.label ?? null,
      ])
    ).toEqual([
      ['B', 'one', 'one', false, null],
      ['C', 'zeroOrOne', 'zeroOrOne', false, null],
      ['D', 'zeroOrMany', 'zeroOrMany', false, null],
      ['E', 'oneOrMany', 'oneOrMany', true, 'label'],
    ]);
  });

  it("draws an end that is not a crow's foot as a plain one, with a warning", () => {
    const { doc, r } = readDoc(uml('entity A {\n}\nA ||--o{ B\nA --> C'));
    expect(doc.edges[1]).toEqual({
      id: 'link:1',
      from: 'A',
      to: 'C',
      toHead: 'solid',
    });
    expect(codes(r)).toContain('approximate-head');
  });

  it('reads notes and colours', () => {
    const { doc } = readDoc(
      uml(
        'skinparam entityBorderColor #445566\nentity A #F0F0F0\nA ||--o{ B\nnote left of A : kept a year\nnote right of Z : nothing'
      )
    );
    expect(doc.nodes).toEqual([
      { id: 'A', label: 'A', style: { color: '#445566', fill: '#f0f0f0' } },
      { id: 'B', label: 'B', style: { color: '#445566' } },
      { id: 'note:0', label: 'kept a year', shape: 'note' },
      { id: 'note:1', label: 'nothing', shape: 'note' },
    ]);
    expect(doc.edges.slice(1)).toEqual([
      {
        id: 'note-link:0',
        from: 'note:0',
        to: 'A',
        toHead: 'none',
        dash: true,
      },
    ]);
  });
});
