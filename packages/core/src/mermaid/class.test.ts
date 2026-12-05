import { describe, expect, it } from 'vitest';

import type { DiagramNode } from '../model/types';
import type { MermaidImported } from './from-mermaid';
import { fromMermaid } from './from-mermaid';
import { expectValidDoc } from './test-helpers';

function read(body: string, streaming = false): MermaidImported {
  const r = fromMermaid(`classDiagram\n${body}`, { streaming });
  expectValidDoc(r);
  return r as MermaidImported;
}

function node(r: MermaidImported, id: string): DiagramNode | undefined {
  return r.doc.nodes.find(n => n.id === id);
}

const codes = (r: MermaidImported): string[] => r.warnings.map(w => w.code);

describe('class diagrams', () => {
  it('turns a class body into fields then methods', () => {
    const r = read(
      [
        '  class Animal {',
        '    +String name',
        '    -int age',
        '    +eat() void',
        '    +sleep()',
        '  }',
      ].join('\n')
    );
    expect(r.type).toBe('class');
    expect(r.doc).toEqual({
      version: 1,
      notation: { name: 'mermaid', type: 'class' },
      kind: 'class',
      nodes: [
        {
          id: 'Animal',
          label: 'Animal',
          compartments: [
            ['+String name', '-int age'],
            ['+eat() void', '+sleep()'],
          ],
        },
      ],
      edges: [],
    });
    expect(r.warnings).toEqual([]);
  });

  it('reads the colon member form too', () => {
    const r = read('  Animal : +int age\n  Animal : +run()');
    expect(node(r, 'Animal')?.compartments).toEqual([['+int age'], ['+run()']]);
  });

  it('makes the runs of blanks in a member one space, as Mermaid draws them', () => {
    const r = read(
      '  class Pet {\n    -String  name$\n    +feed(  Food\tf)\n  }'
    );
    expect(node(r, 'Pet')?.compartments).toEqual([
      ['-String name$'],
      ['+feed( Food f)'],
    ]);
  });

  it('leaves out an empty compartment, and a class with no members is a plain box', () => {
    const r = read('  class Shape {\n    +draw()\n  }\n  class Duck');
    expect(node(r, 'Shape')?.compartments).toEqual([['+draw()']]);
    expect(node(r, 'Duck')).toEqual({ id: 'Duck', label: 'Duck' });
  });

  it('reads an annotation in the body, on its own line, or after the name', () => {
    const r = read(
      [
        '  class Shape {',
        '    <<interface>>',
        '    +draw()',
        '  }',
        '  <<enumeration>> Colour',
        '  class Port <<service>>',
      ].join('\n')
    );
    expect(node(r, 'Shape')?.stereotype).toBe('interface');
    expect(node(r, 'Colour')?.stereotype).toBe('enumeration');
    expect(node(r, 'Port')?.stereotype).toBe('service');
  });

  it('keeps the first of several annotations, with a warning', () => {
    const r = read('  class A {\n    <<interface>>\n    <<abstract>>\n  }');
    expect(node(r, 'A')?.stereotype).toBe('interface');
    expect(codes(r)).toEqual(['unsupported-feature']);
  });

  it.each([
    ['<|--', 'triangle', 'none', false],
    ['<|..', 'triangle', 'none', true],
    ['--|>', undefined, 'triangle', false],
    ['..|>', undefined, 'triangle', true],
    ['*--', 'diamondFilled', 'none', false],
    ['--*', undefined, 'diamondFilled', false],
    ['o--', 'diamond', 'none', false],
    ['--o', undefined, 'diamond', false],
    ['<--', 'open', 'none', false],
    ['-->', undefined, 'open', false],
    ['<..', 'open', 'none', true],
    ['..>', undefined, 'open', true],
    ['--', undefined, 'none', false],
    ['..', undefined, 'none', true],
    ['<|--|>', 'triangle', 'triangle', false],
    ['*--o', 'diamondFilled', 'diamond', false],
  ])('%s gives from head %s and to head %s', (arrow, from, to, dash) => {
    const r = read(`  Animal ${arrow} Duck`);
    expect(r.doc.edges).toEqual([
      {
        id: 'link:0',
        from: 'Animal',
        to: 'Duck',
        ...(from ? { fromHead: from } : {}),
        toHead: to,
        ...(dash ? { dash: true } : {}),
      },
    ]);
    expect(r.warnings).toEqual([]);
  });

  it('puts cardinalities at the ends and the label in the middle', () => {
    const r = read('  Customer "1" --> "0..*" Ticket : owns');
    expect(r.doc.edges[0]).toEqual({
      id: 'link:0',
      from: 'Customer',
      to: 'Ticket',
      label: 'owns',
      fromLabel: '1',
      toLabel: '0..*',
      toHead: 'open',
    });
  });

  it('keeps a self-relation, with a ".." inside a cardinality', () => {
    const r = read('  Employee "0..1" --> "*" Employee : manages');
    expect(r.doc.nodes.map(n => n.id)).toEqual(['Employee']);
    expect(r.doc.edges[0]).toMatchObject({
      from: 'Employee',
      to: 'Employee',
      fromLabel: '0..1',
    });
  });

  it('does not mistake an o inside a name for an aggregation', () => {
    const r = read('  Zoo--Bar\n  Foo -- other');
    expect(r.doc.nodes.map(n => n.id)).toEqual(['Zoo', 'Bar', 'Foo', 'other']);
    expect(r.doc.edges.map(e => [e.fromHead, e.toHead])).toEqual([
      [undefined, 'none'],
      [undefined, 'none'],
    ]);
  });

  it('keeps generics out of the id and writes them as Mermaid draws them', () => {
    const r = read(
      [
        '  class Square~Shape~ {',
        '    -List~int~ ids',
        '    +nested() List~List~int~~',
        '    ~int packagePrivate',
        '  }',
        '  Square~Shape~ <|-- Cube',
      ].join('\n')
    );
    expect(node(r, 'Square')).toEqual({
      id: 'Square',
      label: 'Square<Shape>',
      compartments: [
        ['-List<int> ids', '~int packagePrivate'],
        ['+nested() List<List<int>>'],
      ],
    });
    expect(r.doc.edges[0]).toMatchObject({ from: 'Square', to: 'Cube' });
  });

  it('reads a custom label and a backtick name', () => {
    const r = read('  class Duck["The Duck Class"]\n  class `Order Line`');
    expect(node(r, 'Duck')?.label).toBe('The Duck Class');
    expect(node(r, 'Order Line')?.label).toBe('Order Line');
  });

  it('wraps a name that holds a colon in quotes, so it cannot meet a made-up id', () => {
    const r = read('  class `link:0`\n  `link:0` --> B');
    expect(r.doc.nodes.map(n => n.id)).toEqual(['"link:0"', 'B']);
    expect(r.doc.edges[0]).toMatchObject({ id: 'link:0', from: '"link:0"' });
  });

  it('keeps the static and abstract marks, with a note', () => {
    const r = read('  class A {\n    +count$ int\n    +run()* void\n  }');
    expect(node(r, 'A')?.compartments).toEqual([
      ['+count$ int'],
      ['+run()* void'],
    ]);
    expect(codes(r)).toEqual(['unsupported-feature']);
  });

  it('honours direction, and leaves it out when none is given', () => {
    expect(read('  direction LR\n  A <|-- B').doc.direction).toBe('LR');
    expect(read('  A <|-- B').doc.direction).toBeUndefined();
  });

  it('turns namespaces into groups, nested as written', () => {
    const r = read(
      [
        '  namespace Shop {',
        '    class Cart',
        '    namespace Pay {',
        '      class Card',
        '    }',
        '  }',
        '  Cart --> Card',
      ].join('\n')
    );
    expect(r.doc.groups).toEqual([
      { id: 'Shop', label: 'Shop' },
      { id: 'Pay', label: 'Pay', group: 'Shop' },
    ]);
    expect(node(r, 'Cart')?.group).toBe('Shop');
    expect(node(r, 'Card')?.group).toBe('Pay');
  });

  it('turns notes into note nodes, tied to their class', () => {
    const r = read(
      [
        '  note "A whole-diagram note"',
        '  class Duck',
        '  note for Duck "can fly\\ncan swim"',
        '  note for Goose "nobody"',
      ].join('\n')
    );
    expect(r.doc.nodes.slice(1)).toEqual([
      { id: 'note:0', label: 'A whole-diagram note', shape: 'note' },
      { id: 'note:1', label: 'can fly\ncan swim', shape: 'note' },
      { id: 'note:2', label: 'nobody', shape: 'note' },
    ]);
    expect(r.doc.edges).toEqual([
      {
        id: 'note-link:1',
        from: 'note:1',
        to: 'Duck',
        toHead: 'none',
        dash: true,
      },
    ]);
    expect(codes(r)).toEqual(['unknown-target']);
  });

  it('draws the interface end of a lollipop as the lollipop, or as a head on a class', () => {
    const alone = read('  Comparable ()-- Money');
    expect(node(alone, 'Comparable')).toEqual({
      id: 'Comparable',
      label: 'Comparable',
      shape: 'lollipop',
    });
    expect(alone.doc.edges[0]).toEqual({
      id: 'link:0',
      from: 'Comparable',
      to: 'Money',
      toHead: 'none',
    });
    const declared = read('  class Auditable\n  Auditable ()-- Employee');
    expect(node(declared, 'Auditable')?.shape).toBeUndefined();
    expect(declared.doc.edges[0]).toMatchObject({ fromHead: 'lollipop' });
    const right = read('  Money --() Comparable');
    expect(node(right, 'Comparable')?.shape).toBe('lollipop');
  });

  it('applies classDef through cssClass, ::: and style', () => {
    const r = read(
      [
        '  classDef hot fill:#f96,stroke:#333',
        '  class A:::hot',
        '  class B',
        '  cssClass "B" hot',
        '  style B color:#fff',
        '  style Nope fill:#000',
      ].join('\n')
    );
    expect(node(r, 'A')?.style).toEqual({ fill: '#f96', color: '#333' });
    expect(node(r, 'B')?.style).toEqual({
      fill: '#f96',
      color: '#333',
      textColor: '#fff',
    });
    expect(codes(r)).toEqual(['unknown-target']);
  });

  it('keeps links from click and link, and reports callbacks', () => {
    const r = read(
      [
        '  class A',
        '  class B',
        '  class C',
        '  link A "https://example.com/a" "Open A"',
        '  click B href "https://example.com/b"',
        '  callback C "show"',
        '  click A href "javascript:alert(1)"',
      ].join('\n')
    );
    expect(node(r, 'A')?.link).toBe('https://example.com/a');
    expect(node(r, 'B')?.link).toBe('https://example.com/b');
    expect(node(r, 'C')?.link).toBeUndefined();
    expect(codes(r)).toEqual([
      'unsupported-feature',
      'unsupported-feature',
      'unsafe-link',
    ]);
  });

  it('closes a body never closed before the next class', () => {
    const r = read(
      [
        '  class Invoice {',
        '    +String number',
        '  class LineItem {',
        '    +int quantity',
        '  }',
      ].join('\n')
    );
    expect(node(r, 'Invoice')?.compartments).toEqual([['+String number']]);
    expect(node(r, 'LineItem')?.compartments).toEqual([['+int quantity']]);
    expect(r.warnings.map(w => [w.code, w.line])).toEqual([
      ['unclosed-block', 2],
    ]);
  });

  it('holds back a body still open while streaming, and says nothing', () => {
    const r = read('  B <|-- A\n  class A {\n    +int x\n', true);
    // A is known from the relation, but its members wait for the "}".
    expect(node(r, 'A')?.compartments).toBeUndefined();
    expect(r.warnings).toEqual([]);
    const whole = read(
      '  B <|-- A\n  class A {\n    +int x\n    +f()\n  }\n',
      true
    );
    expect(node(whole, 'A')?.compartments).toEqual([['+int x'], ['+f()']]);
    expect(codes(read('  class A {\n    +int x\n'))).toEqual([
      'unclosed-block',
    ]);
  });

  it('turns prose and other diagram types into warnings, not classes', () => {
    const r = read(
      [
        '  Here is the class diagram you asked for:',
        '  Note that the arrows show inheritance.',
        '  CUSTOMER ||--o{ ORDER : places',
        '  [*] --> Idle',
        '  Alice->>Bob: Hello',
        '  A[Start] --> B{Ok?}',
        '  }',
      ].join('\n')
    );
    expect(r.doc.nodes).toEqual([]);
    expect(codes(r)).toEqual([
      'invalid-line',
      'invalid-line',
      'foreign-syntax',
      'foreign-syntax',
      'foreign-syntax',
      'foreign-syntax',
      'unexpected-end',
    ]);
  });

  it('notes front matter, directives and accessibility text', () => {
    const r = fromMermaid(
      '---\ntitle: Shop\n---\n%%{init: {}}%%\nclassDiagram-v2\n  accTitle: Shop model\n  class A'
    ) as MermaidImported;
    expect(codes(r)).toEqual([
      'ignored-config',
      'ignored-config',
      'unsupported-feature',
    ]);
    expect(r.tree.keyword).toBe('classDiagram-v2');
  });
});
