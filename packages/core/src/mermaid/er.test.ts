import { describe, expect, it } from 'vitest';

import type { DiagramNode } from '../model/types';
import type { MermaidImported } from './from-mermaid';
import { fromMermaid } from './from-mermaid';
import { expectValidDoc } from './test-helpers';

function read(body: string, streaming = false): MermaidImported {
  const r = fromMermaid(`erDiagram\n${body}`, { streaming });
  expectValidDoc(r);
  return r as MermaidImported;
}

function node(r: MermaidImported, id: string): DiagramNode | undefined {
  return r.doc.nodes.find(n => n.id === id);
}

const codes = (r: MermaidImported): string[] => r.warnings.map(w => w.code);

describe('ER diagrams', () => {
  it('turns entities into nodes with one compartment of aligned rows', () => {
    const r = read(
      [
        '  CUSTOMER ||--o{ ORDER : places',
        '  CUSTOMER {',
        '    string name',
        '    string custNumber PK "the number on the card"',
        '    int sector FK, UK',
        '  }',
      ].join('\n')
    );
    expect(r.type).toBe('er');
    expect(r.doc).toEqual({
      version: 1,
      notation: { name: 'mermaid', type: 'er' },
      kind: 'er',
      nodes: [
        {
          id: 'CUSTOMER',
          label: 'CUSTOMER',
          compartments: [
            [
              '        name        string',
              'PK      custNumber  string  the number on the card',
              'FK, UK  sector      int',
            ],
          ],
        },
        { id: 'ORDER', label: 'ORDER' },
      ],
      edges: [
        {
          id: 'link:0',
          from: 'CUSTOMER',
          to: 'ORDER',
          fromHead: 'one',
          toHead: 'zeroOrMany',
          label: 'places',
        },
      ],
    });
    expect(r.warnings).toEqual([]);
  });

  it('leaves out the key and comment columns when no row has one', () => {
    const r = read('  A {\n    int id\n    varchar(255) name\n  }');
    expect(node(r, 'A')?.compartments).toEqual([
      ['id    int', 'name  varchar(255)'],
    ]);
  });

  it.each([
    ['||--||', 'one', 'one', false],
    ['|o--o|', 'zeroOrOne', 'zeroOrOne', false],
    ['}|--|{', 'oneOrMany', 'oneOrMany', false],
    ['}o--o{', 'zeroOrMany', 'zeroOrMany', false],
    ['||..o{', 'one', 'zeroOrMany', true],
    ['||.-o{', 'one', 'zeroOrMany', true],
    ['||-.o{', 'one', 'zeroOrMany', true],
    ['only one to zero or more', 'one', 'zeroOrMany', false],
    ['1 optionally to one or many', 'one', 'oneOrMany', true],
    ['zero or one to many(1)', 'zeroOrOne', 'oneOrMany', false],
    ['one or zero to 0+', 'zeroOrOne', 'zeroOrMany', false],
    ['1+ to many(0)', 'oneOrMany', 'zeroOrMany', false],
  ])('%s gives %s and %s', (arrow, from, to, dash) => {
    const r = read(`  A ${arrow} B : has`);
    expect(r.doc.edges).toEqual([
      {
        id: 'link:0',
        from: 'A',
        to: 'B',
        fromHead: from,
        toHead: to,
        label: 'has',
        ...(dash ? { dash: true } : {}),
      },
    ]);
  });

  it('reads aliases, quoted labels, quoted names and a missing or empty label', () => {
    const r = read(
      [
        '  p["Person"] {',
        '    int id PK',
        '  }',
        '  c[Car]',
        '  "Line item" ||--|{ c : ""',
        '  p ||--o{ c',
      ].join('\n')
    );
    expect(r.doc.nodes.map(n => [n.id, n.label])).toEqual([
      ['p', 'Person'],
      ['c', 'Car'],
      ['Line item', 'Line item'],
    ]);
    expect(r.doc.edges.map(e => e.label)).toEqual([undefined, undefined]);
  });

  it('wraps a quoted name that holds a colon, so it cannot meet a made-up id', () => {
    const r = read('  "link:0" ||--o{ B : x');
    expect(r.doc.nodes.map(n => n.id)).toEqual(['"link:0"', 'B']);
  });

  it('merges the attributes of an entity declared twice', () => {
    const r = read('  A {\n    int id PK\n  }\n  A {\n    text name\n  }');
    expect(r.doc.nodes).toHaveLength(1);
    expect(node(r, 'A')?.compartments?.[0]).toHaveLength(2);
  });

  it('reads one-line blocks and a closing brace after the last attribute', () => {
    const r = read('  A { int id PK }\n  B {\n    int id }\n  C {}');
    expect(r.doc.nodes.map(n => n.compartments?.[0]?.length)).toEqual([
      1,
      1,
      undefined,
    ]);
    expect(r.warnings).toEqual([]);
  });

  it('closes a block never closed before a relationship, with a warning', () => {
    const r = read(
      ['  A {', '    int id PK', '  A ||--o{ B : has', '  B {', '  }'].join(
        '\n'
      )
    );
    expect(r.doc.nodes.map(n => n.id)).toEqual(['A', 'B']);
    expect(r.doc.edges).toHaveLength(1);
    expect(r.warnings.map(w => [w.code, w.line])).toEqual([
      ['unclosed-block', 2],
    ]);
  });

  it('holds back a block still open while streaming, and says nothing', () => {
    const r = read('  A ||--o{ B : has\n  A {\n    int id PK\n', true);
    // A is known from the relationship, but its rows wait for the "}".
    expect(node(r, 'A')?.compartments).toBeUndefined();
    expect(r.warnings).toEqual([]);
    expect(node(read('  A {\n    int id PK\n', true), 'A')).toBeUndefined();
    const whole = read('  A {\n    int id PK\n    string name\n  }\n', true);
    expect(node(whole, 'A')?.compartments).toEqual([
      ['PK  id    int', '    name  string'],
    ]);
    expect(codes(read('  A {\n    int id PK\n'))).toEqual(['unclosed-block']);
  });

  it('styles entities through classDef, class, ::: and style', () => {
    const r = read(
      [
        '  classDef hub fill:#f96',
        '  A:::hub ||--o{ B : has',
        '  C:::hub',
        '  class B hub',
        '  style C stroke:#333',
      ].join('\n')
    );
    expect(r.doc.nodes.map(n => n.style)).toEqual([
      { fill: '#f96' },
      { fill: '#f96' },
      { fill: '#f96', color: '#333' },
    ]);
  });

  it('turns prose, bad attributes and other diagram types into warnings', () => {
    const r = read(
      [
        '  Here is the schema you asked for:',
        '  A {',
        '    this is not an attribute at all',
        '  }',
        '  }',
        '  A[Start] --> B{Ok?}',
        '  Animal <|-- Dog',
        '  direction LR',
      ].join('\n')
    );
    expect(r.doc.nodes.map(n => n.id)).toEqual(['A']);
    expect(r.doc.direction).toBe('LR');
    expect(codes(r)).toEqual([
      'invalid-line',
      'invalid-line',
      'unexpected-end',
      'foreign-syntax',
      'foreign-syntax',
    ]);
  });

  it('notes a front matter title', () => {
    const r = fromMermaid(
      '---\ntitle: Billing\n---\nerDiagram\n  A ||--|| B : x'
    ) as MermaidImported;
    expect(codes(r)).toEqual(['ignored-config']);
    expect(r.warnings[0]?.message).toContain('Billing');
  });
});
