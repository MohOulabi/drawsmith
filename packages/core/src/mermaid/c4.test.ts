import { describe, expect, it } from 'vitest';
import type { C4Diagram } from '../mermaid-parser';
import { parseMermaid } from '../mermaid-parser';
import type { DiagramEdge, DiagramNode } from '../model/types';
import type { MermaidImported } from './from-mermaid';
import { fromMermaid } from './from-mermaid';
import { expectValidDoc } from './test-helpers';

function read(
  body: string,
  header = 'C4Context',
  streaming = false
): MermaidImported {
  const r = fromMermaid(`${header}\n${body}`, { streaming });
  expectValidDoc(r);
  return r as MermaidImported;
}

function node(r: MermaidImported, id: string): DiagramNode | undefined {
  return r.doc.nodes.find(n => n.id === id);
}

function edge(r: MermaidImported, id: string): DiagramEdge | undefined {
  return r.doc.edges.find(e => e.id === id);
}

const codes = (r: { warnings: { code: string }[] }): string[] =>
  r.warnings.map(w => w.code);

describe('the C4 parser', () => {
  const parse = (text: string): C4Diagram => {
    const r = parseMermaid(text);
    if (r.type !== 'c4') throw new Error(r.type);
    return r;
  };

  it('reads calls, quoted and named arguments, and blocks', () => {
    const d = parse(
      [
        'C4Container',
        'System_Boundary(b, "Shop, online") {',
        '  Container(web, "Web", $techn="Go (1.22)", $descr="Says hi")',
        '}',
      ].join('\n')
    );
    expect(d.keyword).toBe('C4Container');
    const block = d.body[0];
    if (block?.kind !== 'block') throw new Error('no block');
    expect(block.call.name).toBe('System_Boundary');
    expect(block.call.args.map(a => [a.value, a.quoted])).toEqual([
      ['b', false],
      ['Shop, online', true],
    ]);
    const inner = block.body[0];
    if (inner?.kind !== 'call') throw new Error('no call');
    expect(inner.args.map(a => [a.name, a.value])).toEqual([
      [undefined, 'web'],
      [undefined, 'Web'],
      ['techn', 'Go (1.22)'],
      ['descr', 'Says hi'],
    ]);
  });

  it('reads a call with no closing bracket to the end of its line', () => {
    const r = parseMermaid('C4Context\nPerson(a, "A"\nBoundary(b, "B" {\n}');
    expect(codes(r)).toEqual(['unclosed-bracket', 'unclosed-bracket']);
    const d = r as C4Diagram;
    expect(d.body.map(s => s.kind)).toEqual(['call', 'block']);
  });

  it('opens a block with a "{" on the next line', () => {
    const d = parse('C4Context\nBoundary(b, "B")\n{\nPerson(a, "A")\n}');
    expect(d.body.map(s => s.kind)).toEqual(['block']);
  });

  it('holds back a block still open while streaming', () => {
    const r = parseMermaid(
      'C4Context\nPerson(a, "A")\nBoundary(b, "B") {\nPerson(c, "C")\n',
      { streaming: true }
    ) as C4Diagram;
    expect(r.body.map(s => s.kind)).toEqual(['call']);
    expect(codes(r)).toEqual([]);
  });

  it('warns about a block never closed, and a stray "}"', () => {
    const r = parseMermaid('C4Context\n}\nBoundary(b, "B") {\nPerson(c, "C")');
    expect(codes(r)).toEqual(['unexpected-end', 'unclosed-block']);
  });
});

describe('C4 diagrams', () => {
  it('reads a correct diagram with no warning', () => {
    const r = read(
      [
        'Person(customer, "Customer", "Buys bread")',
        'Enterprise_Boundary(shop, "Shop") {',
        '  System(web, "Web shop", "Takes orders")',
        '}',
        'Rel(customer, web, "Orders from", "HTTPS")',
      ].join('\n')
    );
    expect(r.warnings).toEqual([]);
  });

  it('reads elements as nodes with their type, name, technology and description', () => {
    const r = read(
      [
        'Person(user, "Customer", "Buys things")',
        'System_Ext(mail, "Mail", "Sends mail")',
        'ContainerDb(db, "Store", "PostgreSQL", "Orders")',
        'ComponentQueue_Ext(q, "Jobs", "SQS")',
      ].join('\n'),
      'C4Container'
    );
    expect(r.type).toBe('c4');
    expect(r.doc).toEqual({
      version: 1,
      notation: { name: 'mermaid', type: 'c4', variant: 'C4Container' },
      nodes: [
        {
          id: 'user',
          label: 'Customer\nBuys things',
          icon: 'user',
          stereotype: 'person',
        },
        {
          id: 'mail',
          label: 'Mail\nSends mail',
          style: { color: 'slate' },
          stereotype: 'external_system',
        },
        {
          id: 'db',
          label: 'Store\n[PostgreSQL]\nOrders',
          shape: 'cylinder',
          stereotype: 'container_db',
        },
        {
          id: 'q',
          label: 'Jobs\n[SQS]',
          shape: 'queue',
          style: { color: 'slate' },
          stereotype: 'external_component_queue',
        },
      ],
      edges: [],
    });
  });

  it('reads boundaries and deployment nodes as frames that hold what is inside', () => {
    const r = read(
      [
        'Enterprise_Boundary(e, "Bank") {',
        '  Boundary(b, "Team", "squad") {',
        '    System(s, "Core")',
        '  }',
        '}',
        'Deployment_Node(n, "Server", "Ubuntu", "Two cores") {',
        '  Container(c, "App")',
        '}',
      ].join('\n')
    );
    expect(r.doc.groups).toEqual([
      { id: 'e', label: 'Bank\n[ENTERPRISE]' },
      { id: 'b', label: 'Team\n[squad]', group: 'e' },
      { id: 'n', label: 'Server\n[Ubuntu]\nTwo cores' },
    ]);
    expect(node(r, 's')?.group).toBe('b');
    expect(node(r, 'c')?.group).toBe('n');
  });

  it('reads the relation forms as heads and sides', () => {
    const r = read(
      [
        'System(a, "A")',
        'System(b, "B")',
        'Rel(a, b, "Uses", "HTTPS", "Every day")',
        'BiRel(a, b, "Syncs")',
        'Rel_Back(a, b, "Calls back")',
        'Rel_Up(a, b, "Up")',
        'Rel_L(a, b, "Left")',
      ].join('\n')
    );
    expect(r.doc.edges).toEqual([
      {
        id: 'link:0',
        from: 'a',
        to: 'b',
        label: 'Uses\n[HTTPS]\nEvery day',
      },
      { id: 'link:1', from: 'a', to: 'b', fromHead: 'solid', label: 'Syncs' },
      {
        id: 'link:2',
        from: 'a',
        to: 'b',
        fromHead: 'solid',
        toHead: 'none',
        label: 'Calls back',
      },
      {
        id: 'link:3',
        from: 'a',
        to: 'b',
        fromPort: 'top',
        toPort: 'bottom',
        label: 'Up',
      },
      {
        id: 'link:4',
        from: 'a',
        to: 'b',
        fromPort: 'left',
        toPort: 'right',
        label: 'Left',
      },
    ]);
  });

  it('numbers relations under C4Dynamic, and by their index with RelIndex', () => {
    const body = [
      'System(a, "A")',
      'System(b, "B")',
      'Rel(a, b, "First")',
      'RelIndex(5, b, a, "Fifth")',
      'Rel(a, b, "")',
    ].join('\n');
    const dynamic = read(body, 'C4Dynamic');
    expect(dynamic.doc.edges.map(e => e.label)).toEqual([
      '1: First',
      '5: Fifth',
      '3:',
    ]);
    const context = read(body);
    expect(context.doc.edges.map(e => e.label)).toEqual([
      'First',
      '5: Fifth',
      undefined,
    ]);
  });

  it('reads a relation to an element declared after it, and skips one to nothing', () => {
    const r = read(
      [
        'Rel(a, b, "Early")',
        'Rel(a, zz, "Lost")',
        'System(a, "A")',
        'System(b, "B")',
      ].join('\n')
    );
    expect(r.doc.edges.map(e => e.id)).toEqual(['link:0']);
    expect(codes(r)).toContain('unknown-target');
  });

  it('colours elements and relations, and keeps links', () => {
    const r = read(
      [
        'Person_Ext(p, "P", $link="https://example.com/p")',
        'System(s, "S", $link="javascript:alert(1)")',
        'Rel(p, s, "Uses")',
        'UpdateElementStyle(p, $bgColor="red", $fontColor="white", $borderColor="#00f")',
        'UpdateRelStyle(p, s, "blue", "green", "10", "-5")',
      ].join('\n')
    );
    expect(node(r, 'p')).toMatchObject({
      link: 'https://example.com/p',
      style: { color: '#00f', fill: '#ff0000', textColor: '#ffffff' },
    });
    expect(node(r, 's')?.link).toBeUndefined();
    expect(edge(r, 'link:0')?.style).toEqual({
      textColor: '#0000ff',
      color: '#008000',
    });
    expect(codes(r)).toContain('unsafe-link');
    expect(r.warnings.filter(w => w.message.includes('$offset'))).toHaveLength(
      2
    );
  });

  it('warns about everything the document cannot hold', () => {
    const r = read(
      [
        'title Overview',
        'Person(p, "P", "D", "sprite", "tag")',
        'Node_L(n, "N") {',
        '}',
        'UpdateLayoutConfig($c4ShapeInRow="2")',
        'AddElementTag("v1")',
        'Lay_R(p, n)',
        'Frobnicate(p)',
        'Person(p, "Again")',
        'Person()',
        'UpdateElementStyle(p, $shadowing="true", $nope="x")',
        'not a call at all',
      ].join('\n')
    );
    const c = codes(r);
    for (const code of [
      'unsupported-feature',
      'unsupported-style',
      'duplicate-id',
      'invalid-line',
      'invalid-value',
    ])
      expect(c).toContain(code);
    expect(r.doc.nodes.map(n => n.id)).toEqual(['p']);
    expect(r.warnings.every(w => w.line > 0)).toBe(true);
  });

  it('reads the elements inside a non-boundary block as beside it', () => {
    const r = read('System(s, "S") {\n  Person(p, "P")\n}');
    expect(r.doc.nodes.map(n => [n.id, n.group])).toEqual([
      ['s', undefined],
      ['p', undefined],
    ]);
    expect(codes(r)).toContain('unsupported-feature');
  });

  it('keeps every id it has shown while the text streams in', () => {
    const text = [
      'C4Context',
      'Person(p, "P")',
      'Boundary(b, "B") {',
      '  System(s, "S")',
      '}',
      'Rel(p, s, "Uses")',
      '',
    ].join('\n');
    const seen = new Map<string, string>();
    for (let k = 0; k <= text.length; k++) {
      const r = fromMermaid(text.slice(0, k), { streaming: true });
      if (r.status !== 'ok') continue;
      for (const n of r.doc.nodes) {
        expect(seen.get(n.id) ?? 'node').toBe('node');
        seen.set(n.id, 'node');
      }
      for (const g of r.doc.groups ?? []) {
        expect(seen.get(g.id) ?? 'group').toBe('group');
        seen.set(g.id, 'group');
      }
    }
    expect([...seen]).toEqual([
      ['p', 'node'],
      ['s', 'node'],
      ['b', 'group'],
    ]);
  });
});
