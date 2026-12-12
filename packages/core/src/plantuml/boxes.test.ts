import { describe, expect, it } from 'vitest';

import { codes, readDoc, uml } from './test-helpers';

describe('PlantUML component, deployment and use case diagrams', () => {
  it('reads components and interfaces in each way they are written', () => {
    const { doc, r } = readDoc(
      uml(
        [
          'component Api',
          '[Web shop] as web',
          'component [Search index] as search #LightYellow',
          'interface Payments',
          '() "Auth API" as auth',
          'web --> Api',
          'web ..> search : queries',
          'Api - auth',
          '[Reports] --> Api',
        ].join('\n')
      )
    );
    expect(r.type).toBe('component');
    expect(doc.nodes.map(n => [n.id, n.label, n.shape])).toEqual([
      ['Api', 'Api', 'component'],
      ['web', 'Web shop', 'component'],
      ['search', 'Search index', 'component'],
      ['Payments', 'Payments', 'lollipop'],
      ['auth', 'Auth API', 'lollipop'],
      ['Reports', 'Reports', 'component'],
    ]);
    expect(doc.nodes[2]?.style).toEqual({ fill: '#ffffe0' });
    expect(
      doc.edges.map(e => [
        e.from,
        e.to,
        e.toHead ?? null,
        e.dash ?? false,
        e.label ?? null,
      ])
    ).toEqual([
      ['web', 'Api', null, false, null],
      ['web', 'search', null, true, 'queries'],
      ['Api', 'auth', 'none', false, null],
      ['Reports', 'Api', null, false, null],
    ]);
  });

  it('reads deployment elements in their nearest shapes, and containers as frames', () => {
    const { doc, r } = readDoc(
      uml(
        [
          'node "App server" as app {',
          '  artifact "api.jar" as jar',
          '  database Postgres {',
          '    [orders schema] as orders',
          '  }',
          '}',
          'cloud CDN',
          'queue Jobs',
          'storage Media',
          'CDN --> app',
          'jar --> orders',
          'jar --> Jobs',
        ].join('\n')
      )
    );
    expect(r.type).toBe('deployment');
    expect(doc.groups).toEqual([
      { id: 'app', label: 'App server' },
      { id: 'Postgres', label: 'Postgres', group: 'app' },
    ]);
    expect(doc.nodes.map(n => [n.id, n.shape, n.group ?? null])).toEqual([
      ['jar', 'document', 'app'],
      ['orders', 'component', 'Postgres'],
      ['CDN', 'cloud', null],
      ['Jobs', 'queue', null],
      ['Media', 'stadium', null],
    ]);
    expect(doc.edges[0]).toMatchObject({ from: 'CDN', to: 'app' });
    expect(codes(r)).toContain('approximate-shape');
  });

  it('reads actors and use cases, with include and extend', () => {
    const { doc, r } = readDoc(
      uml(
        [
          'left to right direction',
          'actor Customer',
          'actor :Store manager: as Manager',
          'rectangle Shop {',
          '  usecase "Place an order" as Order',
          '  (Pay) as Pay',
          '}',
          'Customer --> Order',
          'Order .> Pay : <<include>>',
          'Manager --> (Refund)',
          'Customer <|-- :Member:',
        ].join('\n')
      )
    );
    expect(r.type).toBe('usecase');
    expect(doc.direction).toBe('LR');
    expect(
      doc.nodes.map(n => [n.id, n.label, n.shape, n.icon ?? null])
    ).toEqual([
      ['Customer', 'Customer', 'icon', 'actor'],
      ['Manager', 'Store manager', 'icon', 'actor'],
      ['Order', 'Place an order', 'ellipse', null],
      ['Pay', 'Pay', 'ellipse', null],
      ['Refund', 'Refund', 'ellipse', null],
      ['Member', 'Member', 'icon', 'actor'],
    ]);
    expect(doc.edges.map(e => [e.from, e.to, e.label ?? null])).toEqual([
      ['Customer', 'Order', null],
      ['Order', 'Pay', '«include»'],
      ['Manager', 'Refund', null],
      ['Customer', 'Member', null],
    ]);
    expect(doc.edges[3]).toMatchObject({
      fromHead: 'triangle',
      toHead: 'none',
    });
  });

  it('reads notes on an element and named notes', () => {
    const { doc } = readDoc(
      uml(
        '[Api]\nnote right of [Api] : rate limited\nnote "shared" as N\nN .. [Api]'
      )
    );
    expect(doc.nodes.map(n => [n.id, n.shape])).toEqual([
      ['Api', 'component'],
      ['note:0', 'note'],
      ['note:1', 'note'],
    ]);
    expect(doc.edges.map(e => [e.id, e.from, e.to])).toEqual([
      ['note-link:0', 'note:0', 'Api'],
      ['note-link:1', 'note:1', 'Api'],
    ]);
  });

  it('reads skinparam colours for each kind of element', () => {
    const { doc } = readDoc(
      uml(
        'skinparam databaseBackgroundColor #E3F2FD\nskinparam componentBorderColor Navy\ndatabase Db\n[Api] --> Db'
      )
    );
    expect(doc.nodes.map(n => n.style)).toEqual([
      { fill: '#e3f2fd' },
      { color: '#000080' },
    ]);
  });

  it('skips what it cannot read, with a warning on its line', () => {
    const { doc, r } = readDoc(uml('[A] --> [B]\nsome words here\n}'));
    expect(doc.nodes).toHaveLength(2);
    expect(
      r.warnings
        .filter(w => w.severity === 'warning')
        .map(w => [w.code, w.line])
    ).toEqual([
      ['invalid-line', 3],
      ['unexpected-end', 4],
    ]);
  });

  it('reads an element with an empty name as a line it cannot read', () => {
    for (const blank of [
      '[ ]',
      '( )',
      ': :',
      '[""]',
      '[ ] --> a',
      'a --> : :',
    ]) {
      const { doc, r } = readDoc(uml(['[x]', blank].join('\n')));
      expect(
        doc.nodes.map(n => n.id),
        blank
      ).toEqual(['x']);
      expect(codes(r), blank).toContain('invalid-line');
    }
    // A name given with `as` is still an element.
    const { doc } = readDoc(uml('[ ] as X'));
    expect(doc.nodes.map(n => [n.id, n.label])).toEqual([['X', '']]);
  });
});
