import { describe, expect, it } from 'vitest';

import { codes, readDoc, uml } from './test-helpers';

describe('PlantUML state diagrams', () => {
  it('reads states, [*] and transitions with their events', () => {
    const { doc } = readDoc(
      uml(
        '[*] --> Idle\nIdle --> Running : start\nRunning -> Idle : stop\nRunning --> [*]'
      )
    );
    expect(doc.kind).toBe('state');
    expect(doc.nodes.map(n => [n.id, n.shape])).toEqual([
      ['start:', 'initial'],
      ['Idle', 'round'],
      ['Running', 'round'],
      ['end:', 'final'],
    ]);
    expect(doc.edges.map(e => [e.from, e.to, e.label ?? null])).toEqual([
      ['start:', 'Idle', null],
      ['Idle', 'Running', 'start'],
      ['Running', 'Idle', 'stop'],
      ['Running', 'end:', null],
    ]);
  });

  it('draws a state name as its title and its descriptions under it', () => {
    const { doc } = readDoc(
      uml(
        'state "Waiting for payment" as Wait\nWait : entry / start timer\nPaid : receipt sent\nPaid : exit / log\nWait --> Paid'
      )
    );
    expect(doc.nodes.map(n => [n.id, n.label, n.compartments ?? null])).toEqual(
      [
        ['Wait', 'Waiting for payment', [['entry / start timer']]],
        ['Paid', 'Paid', [['receipt sent', 'exit / log']]],
      ]
    );
  });

  it('reads composite states, regions and pseudo-states', () => {
    const { doc, r } = readDoc(
      uml(
        [
          'state Active {',
          '  [*] --> Left',
          '  --',
          '  [*] --> Right',
          '  Right --> [H*]',
          '}',
          'state c <<choice>>',
          'state f <<fork>>',
          'state In <<start>>',
          'state Out <<end>>',
          'In --> c',
          'c --> f',
          'f --> Active',
          'Active --> Out',
        ].join('\n')
      )
    );
    expect(doc.groups).toEqual([{ id: 'Active', label: 'Active' }]);
    expect(doc.nodes.map(n => [n.id, n.shape, n.group ?? null])).toEqual([
      ['start:Active', 'initial', 'Active'],
      ['Left', 'round', 'Active'],
      ['start:Active:1', 'initial', 'Active'],
      ['Right', 'round', 'Active'],
      ['deep-history:Active:1', 'circle', 'Active'],
      ['c', 'diamond', null],
      ['f', 'bar', null],
      ['start:', 'initial', null],
      ['end:', 'final', null],
    ]);
    expect(codes(r)).toContain('approximate-shape');
  });

  it('reads notes on a state, and colours', () => {
    const { doc } = readDoc(
      uml(
        [
          'skinparam stateBackgroundColor #EEF6FF',
          'state Off #LightGray',
          'state On',
          'Off --> On',
          'note right of On : glows green',
          'note left of Off',
          '  two',
          '  lines',
          'end note',
        ].join('\n')
      )
    );
    expect(doc.nodes.map(n => [n.id, n.label, n.style ?? null])).toEqual([
      ['Off', 'Off', { fill: '#d3d3d3' }],
      ['On', 'On', { fill: '#eef6ff' }],
      ['note:0', 'glows green', null],
      ['note:1', 'two\nlines', null],
    ]);
  });

  it('skips what it cannot read with a warning on its line', () => {
    const { doc, r } = readDoc(
      uml('[*] --> A\nthis is just prose here\n}\n--\nA --> [*]')
    );
    expect(doc.edges).toHaveLength(2);
    expect(
      r.warnings
        .filter(w => w.severity === 'warning')
        .map(w => [w.code, w.line])
    ).toEqual([
      ['invalid-line', 3],
      ['unexpected-end', 4],
      ['invalid-line', 5],
    ]);
  });
});
