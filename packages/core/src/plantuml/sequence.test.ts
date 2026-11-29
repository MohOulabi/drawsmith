import { describe, expect, it } from 'vitest';

import { codes, readDoc, uml } from './test-helpers';

describe('PlantUML sequence diagrams', () => {
  it('reads participants of every kind, with names, aliases and colours', () => {
    const { doc, r } = readDoc(
      uml(
        [
          'actor Customer',
          'participant "Order API" as API #LightBlue',
          'participant Billing as "Billing Service"',
          'database Ledger',
          'queue Events',
          'Customer -> API : order',
        ].join('\n')
      )
    );
    expect(
      doc.nodes.map(n => [n.id, n.label, n.shape, n.icon ?? null])
    ).toEqual([
      ['Customer', 'Customer', 'lifeline', 'user'],
      ['API', 'Order API', 'lifeline', null],
      ['Billing', 'Billing Service', 'lifeline', null],
      ['Ledger', 'Ledger', 'lifeline', null],
      ['Events', 'Events', 'lifeline', null],
    ]);
    expect(doc.nodes[1]?.style).toEqual({ fill: '#add8e6' });
    expect(codes(r).filter(c => c === 'approximate-shape')).toHaveLength(2);
  });

  it('reads arrows as calls, replies, async messages and lost ones', () => {
    const { doc } = readDoc(
      uml(
        [
          'A -> B : call',
          'B --> A : reply',
          'A ->> B : async',
          'A ->x B : lost',
          'B <- A : written backwards',
          'A <-> B : both ways',
          'A->B:tight',
        ].join('\n')
      )
    );
    expect(
      doc.edges.map(e => [
        e.from,
        e.to,
        e.label,
        e.messageType,
        e.toHead ?? null,
        e.fromHead ?? null,
      ])
    ).toEqual([
      ['A', 'B', 'call', 'sync', null, null],
      ['B', 'A', 'reply', 'return', 'solid', null],
      ['A', 'B', 'async', 'async', null, null],
      ['A', 'B', 'lost', 'sync', 'cross', null],
      ['A', 'B', 'written backwards', 'sync', null, null],
      ['A', 'B', 'both ways', 'sync', null, 'solid'],
      ['A', 'B', 'tight', 'sync', null, null],
    ]);
  });

  it('reads activation from ++, --, activate, deactivate and return', () => {
    const { doc, r } = readDoc(
      uml(
        [
          'A -> B ++ : start',
          'B -> C : ask',
          'activate C',
          'C --> B : answer',
          'deactivate C',
          'return done',
        ].join('\n')
      )
    );
    expect(doc.edges.map(e => [e.from, e.to, e.label])).toEqual([
      ['A', 'B', 'start'],
      ['B', 'C', 'ask'],
      ['C', 'B', 'answer'],
      ['B', 'A', 'done'],
    ]);
    expect(
      doc.nodes
        .filter(n => n.id.startsWith('activation:'))
        .map(n => [n.lifeline, n.messageRange])
    ).toEqual([
      ['B', { from: 0, to: 3 }],
      ['C', { from: 1, to: 2 }],
    ]);
    expect(r.warnings.filter(w => w.severity === 'warning')).toEqual([]);
  });

  it('warns about a return with no call open', () => {
    const { r } = readDoc(uml('A -> B : hi\nreturn nothing'));
    expect(codes(r)).toContain('unmatched-activation');
  });

  it('reads groups with their sections, and a group frame by its words', () => {
    const { doc } = readDoc(
      uml(
        [
          'alt paid',
          '  A -> B : ship',
          'else refused',
          '  A -> B : cancel',
          'end',
          'loop three times',
          '  A -> B : retry',
          'end',
          'group Audit [kept seven years]',
          '  A -> B : log',
          'end',
        ].join('\n')
      )
    );
    const frags = doc.nodes.filter(n => n.shape === 'fragment');
    expect(frags.map(n => [n.label, n.guard ?? null, n.messageRange])).toEqual([
      ['alt', 'paid', { from: 0, to: 1 }],
      ['loop', 'three times', { from: 2, to: 2 }],
      ['Audit', 'kept seven years', { from: 3, to: 3 }],
    ]);
    expect(frags[0]?.branches).toEqual([{ at: 1, label: 'else refused' }]);
  });

  it('reads notes beside, over and after a message', () => {
    const { doc } = readDoc(
      uml(
        [
          'A -> B : hi',
          'note left of A : one',
          'note over A, B : two',
          'note right',
          '  three',
          '  lines',
          'end note',
        ].join('\n')
      )
    );
    expect(
      doc.nodes
        .filter(n => n.shape === 'note')
        .map(n => [
          n.label,
          n.lifeline,
          n.lifelineTo ?? null,
          n.noteSide ?? null,
        ])
    ).toEqual([
      ['one', 'A', null, 'left'],
      ['two', 'A', 'B', null],
      ['three\nlines', 'B', null, 'right'],
    ]);
  });

  it('reads boxes, and creating and ending lifelines', () => {
    const { doc } = readDoc(
      uml(
        [
          'box "Front" #LightYellow',
          '  participant Web',
          'end box',
          'participant Api',
          'Web -> Api : start',
          'Api -> Job ** : spawn',
          'Api -> Job !! : stop',
          'Web -> Api : again',
          'create Report',
          'Api -> Report : write',
          'destroy Report',
        ].join('\n')
      )
    );
    expect(doc.groups).toEqual([
      { id: 'box:0', label: 'Front', style: { fill: '#ffffe0' } },
    ]);
    const job = doc.nodes.find(n => n.id === 'Job');
    expect([job?.createAt, job?.destroyAt]).toEqual([1, 2]);
    const report = doc.nodes.find(n => n.id === 'Report');
    expect([report?.createAt, report?.destroyAt]).toEqual([4, 4]);
  });

  it('says once what it does not draw', () => {
    const { r } = readDoc(
      uml(
        [
          'autonumber',
          'A -> B : one',
          '== Phase ==',
          '== Phase two ==',
          '...',
          '... later ...',
          '|||',
          '[-> A : from outside',
          'A -[#red]> B : red',
        ].join('\n')
      )
    );
    const c = codes(r);
    expect(c.filter(x => x === 'unsupported-feature').length).toBe(5);
    expect(c).toContain('unsupported-style');
    expect(r.doc.edges).toHaveLength(2);
  });

  it('takes formatting out of labels', () => {
    const { doc, r } = readDoc(
      uml(
        'A -> B : **bold** and //italic// and <color:red>red</color>\\nsecond line'
      )
    );
    expect(doc.edges[0]?.label).toBe('bold and italic and red\nsecond line');
    expect(codes(r)).toContain('formatting-dropped');
  });

  it('reads skinparam colours for participants and notes', () => {
    const { doc } = readDoc(
      uml(
        [
          'skinparam participant {',
          '  BackgroundColor #FFF6E0',
          '  BorderColor #C77700',
          '}',
          'skinparam noteBackgroundColor LightYellow',
          'participant A',
          'participant B #pink',
          'A -> B : hi',
          'note over A : n',
        ].join('\n')
      )
    );
    expect(doc.nodes.map(n => n.style ?? null)).toEqual([
      { fill: '#fff6e0', color: '#c77700' },
      { fill: '#ffc0cb', color: '#c77700' },
      { fill: '#ffffe0' },
    ]);
  });

  it('skips a line it does not understand, with its line number', () => {
    const { doc, r } = readDoc(
      uml('A -> B : hi\nthis is just a sentence\nB -> A : bye')
    );
    expect(doc.edges).toHaveLength(2);
    const bad = r.warnings.find(w => w.code === 'invalid-line');
    expect(bad?.line).toBe(3);
    expect(bad?.message).toContain('Line 3');
  });
});
