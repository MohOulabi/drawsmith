import { describe, expect, it } from 'vitest';

import { codes, readDoc, uml } from './test-helpers';

describe('PlantUML class diagrams', () => {
  it('reads each kind of class with its stereotype and members', () => {
    const { doc, r } = readDoc(
      uml(
        [
          'abstract class Shape {',
          '  #origin : Point',
          '  {abstract} +area() : double',
          '}',
          'interface Drawable',
          'enum Colour {',
          '  RED',
          '  GREEN',
          '}',
          'class Circle <<value>> {',
          '  -radius : double',
          '  +area() : double',
          '}',
          'Circle : +diameter() : double',
        ].join('\n')
      )
    );
    expect(
      doc.nodes.map(n => [n.id, n.stereotype ?? null, n.compartments ?? null])
    ).toEqual([
      ['Shape', 'abstract', [['#origin : Point'], ['+area() : double']]],
      ['Drawable', 'interface', null],
      ['Colour', 'enumeration', [['RED', 'GREEN']]],
      [
        'Circle',
        'value',
        [['-radius : double'], ['+area() : double', '+diameter() : double']],
      ],
    ]);
    expect(codes(r)).toContain('unsupported-feature');
    expect(doc.kind).toBe('class');
  });

  it('reads names, aliases and generics', () => {
    const { doc } = readDoc(
      uml(
        'class "Order line" as Line\nclass Repository<T>\nLine --> Repository'
      )
    );
    expect(doc.nodes.map(n => [n.id, n.label])).toEqual([
      ['Line', 'Order line'],
      ['Repository', 'Repository<T>'],
    ]);
  });

  it('reads every relation with its ends, cardinalities and label', () => {
    const { doc } = readDoc(
      uml(
        [
          'A <|-- B',
          'A <|.. C',
          'A "1" *-- "many" D : has >',
          'A o-- E',
          'A --> F',
          'A ..> G : uses',
          'A -- H',
          'A x-- I',
          'A -[#red]-> J',
          'A -[hidden]- K',
          'A -up-> L',
        ].join('\n')
      )
    );
    expect(
      doc.edges.map(e => [
        e.to,
        e.fromHead ?? null,
        e.toHead ?? null,
        e.dash ?? false,
      ])
    ).toEqual([
      ['B', 'triangle', 'none', false],
      ['C', 'triangle', 'none', true],
      ['D', 'diamondFilled', 'none', false],
      ['E', 'diamond', 'none', false],
      ['F', null, 'open', false],
      ['G', null, 'open', true],
      ['H', null, 'none', false],
      ['I', 'cross', 'none', false],
      ['J', null, 'open', false],
      ['K', null, 'none', false],
      ['L', null, 'open', false],
    ]);
    const d = doc.edges[2];
    expect([d?.fromLabel, d?.toLabel, d?.label]).toEqual(['1', 'many', 'has']);
    expect(doc.edges[8]?.style).toEqual({ color: '#ff0000' });
    expect(doc.edges[9]?.hidden).toBe(true);
  });

  it('reads extends and implements as relations', () => {
    const { doc } = readDoc(
      uml('class Admin extends User implements Auditable, Exportable')
    );
    expect(
      doc.edges.map(e => [e.from, e.to, e.toHead, e.dash ?? false])
    ).toEqual([
      ['Admin', 'User', 'triangle', false],
      ['Admin', 'Auditable', 'triangle', true],
      ['Admin', 'Exportable', 'triangle', true],
    ]);
  });

  it('reads packages as groups, nested, with their names and colours', () => {
    const { doc } = readDoc(
      uml(
        [
          'package "Billing" as billing #EEF {',
          '  class Invoice',
          '  namespace tax {',
          '    class Rate',
          '  }',
          '}',
          'together {',
          '  class Loose',
          '}',
        ].join('\n')
      )
    );
    expect(doc.groups).toEqual([
      { id: 'billing', label: 'Billing', style: { fill: '#eef' } },
      { id: 'tax', label: 'tax', group: 'billing' },
    ]);
    expect(doc.nodes.map(n => [n.id, n.group ?? null])).toEqual([
      ['Invoice', 'billing'],
      ['Rate', 'tax'],
      ['Loose', null],
    ]);
  });

  it('reads notes on a class and named notes tied by a line', () => {
    const { doc } = readDoc(
      uml(
        [
          'class Order',
          'class Customer',
          'note left of Order : paid in full',
          'note top of Customer',
          '  two',
          '  lines',
          'end note',
          'note "standalone" as N1',
          'note "tied" as N2',
          'N2 .. Order',
        ].join('\n')
      )
    );
    expect(doc.nodes.filter(n => n.shape === 'note').map(n => n.label)).toEqual(
      ['paid in full', 'two\nlines', 'standalone', 'tied']
    );
    expect(doc.edges.map(e => [e.from, e.to])).toEqual([
      ['note:0', 'Order'],
      ['note:1', 'Customer'],
      ['note:3', 'Order'],
    ]);
  });

  it('reads colours from the class line and from skinparam', () => {
    const { doc } = readDoc(
      uml(
        [
          'skinparam class {',
          '  BackgroundColor White',
          '  FontColor #333333',
          '}',
          'class A #LightGreen',
          'class B #back:pink;line:red',
        ].join('\n')
      )
    );
    expect(doc.nodes.map(n => n.style)).toEqual([
      { fill: '#90ee90', textColor: '#333333' },
      { fill: '#ffc0cb', textColor: '#333333', color: '#ff0000' },
    ]);
  });

  it('skips a line it does not understand and an extra brace', () => {
    const { doc, r } = readDoc(uml('class A\nthis is prose\n}\nA --> B'));
    expect(doc.nodes.map(n => n.id)).toEqual(['A', 'B']);
    expect(
      r.warnings
        .filter(w => w.severity === 'warning')
        .map(w => [w.code, w.line])
    ).toEqual([
      ['invalid-line', 3],
      ['unexpected-end', 4],
    ]);
  });
});
