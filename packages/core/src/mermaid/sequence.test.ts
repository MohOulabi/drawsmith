import { describe, expect, it } from 'vitest';

import type { DiagramDoc, DiagramNode } from '../model/types';
import type { MermaidImported } from './from-mermaid';
import { fromMermaid } from './from-mermaid';
import { expectValidDoc, noteOrderProblem } from './test-helpers';

function read(body: string, streaming = false): MermaidImported {
  const r = fromMermaid(`sequenceDiagram\n${body}`, { streaming });
  expectValidDoc(r);
  expect((r as MermaidImported).type).toBe('sequence');
  return r as MermaidImported;
}

function doc(body: string): DiagramDoc {
  return read(body).doc;
}

function codes(body: string): string[] {
  return fromMermaid(`sequenceDiagram\n${body}`).warnings.map(w => w.code);
}

function shaped(d: DiagramDoc, shape: string): DiagramNode[] {
  return d.nodes.filter(n => n.shape === shape);
}

/** Activation bars as `lifeline from-to`. */
function bars(d: DiagramDoc): string[] {
  return d.nodes
    .filter(n => n.shape === 'rect' && n.lifeline)
    .map(n => `${n.lifeline} ${n.messageRange?.from}-${n.messageRange?.to}`);
}

describe('messages', () => {
  it.each([
    ['->>', { messageType: 'sync' }],
    ['->', { messageType: 'sync', toHead: 'none' }],
    ['-x', { messageType: 'sync', toHead: 'cross' }],
    ['-)', { messageType: 'async' }],
    ['-->>', { messageType: 'return', toHead: 'solid' }],
    ['-->', { messageType: 'return', toHead: 'none' }],
    ['--x', { messageType: 'return', toHead: 'cross' }],
    ['--)', { messageType: 'return' }],
    ['<<->>', { messageType: 'sync', fromHead: 'solid' }],
    ['<<-->>', { messageType: 'return', toHead: 'solid', fromHead: 'solid' }],
  ])('%s', (arrow, fields) => {
    expect(doc(`  A${arrow}B: hi`).edges).toEqual([
      {
        id: 'message:0',
        from: 'A',
        to: 'B',
        label: 'hi',
        variant: 'message',
        ...fields,
      },
    ]);
  });

  it('reads ids with spaces and dashes, and an empty text', () => {
    const d = doc(
      '  chat-service ->> Push Gateway:\n  Push Gateway-->>chat-service: ok'
    );
    expect(d.nodes.map(n => n.id)).toEqual(['chat-service', 'Push Gateway']);
    expect(d.edges[0]?.label).toBeUndefined();
  });

  it('keeps self-messages', () => {
    expect(doc('  A->>A: think').edges[0]).toMatchObject({
      from: 'A',
      to: 'A',
    });
  });

  it('needs ": text", so prose with an arrow stays prose', () => {
    const r = read(
      '  A->>B: hi\n  Then the app -> creates a cookie\n  B-->>A: ok'
    );
    expect(r.doc.edges).toHaveLength(2);
    expect(r.warnings.map(w => [w.code, w.line])).toEqual([
      ['invalid-line', 3],
    ]);
  });

  it('splits on semicolons, but not inside entity codes', () => {
    const d = doc('  A->>B: one; B->>A: say #quot;two#quot;');
    expect(d.edges.map(e => e.label)).toEqual(['one', 'say "two"']);
  });

  it('turns <br/> into line breaks', () => {
    expect(doc('  A->>B: one<br/>two').edges[0]?.label).toBe('one\ntwo');
  });
});

describe('participants', () => {
  it('keeps declaration order ahead of first use, and aliases as labels', () => {
    const d = doc('  participant Z as Zed<br/>service\n  A->>Z: hi');
    expect(shaped(d, 'lifeline')).toEqual([
      { id: 'Z', label: 'Zed\nservice', shape: 'lifeline' },
      { id: 'A', label: 'A', shape: 'lifeline' },
    ]);
  });

  it('notes a participant only named by a message when others are declared', () => {
    expect(codes('  participant A\n  A->>Bob: hi')).toEqual([
      'undeclared-participant',
    ]);
    expect(codes('  A->>Bob: hi')).toEqual([]);
  });

  it('makes an actor a lifeline with the user icon, and notes other types', () => {
    const r = read(
      '  actor U as User\n  participant DB@{ "type": "database" }'
    );
    expect(r.doc.nodes).toEqual([
      { id: 'U', label: 'User', shape: 'lifeline', icon: 'user' },
      { id: 'DB', label: 'DB', shape: 'lifeline' },
    ]);
    // The actor is drawn as one; only the database type is approximated.
    expect(r.warnings.map(w => [w.code, w.line])).toEqual([
      ['approximate-shape', 3],
    ]);
  });

  it('puts the participants of a box in a group', () => {
    const d = doc(
      [
        '  box Aqua Backend',
        '    participant A',
        '    participant B',
        '  end',
        '  box rgb(1, 2, 3) Edge',
        '    participant C',
        '  end',
        '  box Plain title',
        '    participant D',
        '  end',
        '  A->>E: hi',
      ].join('\n')
    );
    expect(d.groups).toEqual([
      { id: 'box:0', label: 'Backend', style: { fill: '#00ffff' } },
      { id: 'box:1', label: 'Edge', style: { fill: '#010203' } },
      { id: 'box:2', label: 'Plain title' },
    ]);
    expect(d.nodes.map(n => n.group)).toEqual([
      'box:0',
      'box:0',
      'box:1',
      'box:2',
      undefined,
    ]);
  });

  it('puts create and destroy on the lifeline, at the messages that do them', () => {
    const r = read(
      [
        '  participant A',
        '  A->>A: boot',
        '  create participant B as Worker',
        '  A->>B: start',
        '  activate B',
        '  B-->>A: done',
        '  destroy B',
        '  A-xB: stop',
      ].join('\n')
    );
    expect(r.doc.nodes[1]).toEqual({
      id: 'B',
      label: 'Worker',
      shape: 'lifeline',
      createAt: 1,
      destroyAt: 3,
    });
    // A bar still open on a destroyed lifeline ends with it.
    expect(bars(r.doc)).toEqual(['B 1-3']);
  });

  it('turns a participant link into its link, noting what is lost', () => {
    const r = read(
      [
        '  participant A',
        '  link A: Dashboard @ https://example.com/a',
        '  link A: Wiki @ https://example.com/w',
        '  links B: {"Repo": "https://example.com/r", "Docs": "/docs"}',
        '  link A: Bad @ javascript:alert(1)',
      ].join('\n')
    );
    expect(r.doc.nodes.map(n => n.link)).toEqual([
      'https://example.com/a',
      'https://example.com/r',
    ]);
    expect(r.warnings.map(w => w.code)).toEqual([
      'unsupported-feature',
      'unsupported-feature',
      'unsupported-feature',
      'undeclared-participant',
      'unsafe-link',
    ]);
  });
});

describe('activations', () => {
  it('starts an explicit bar at the message before it, as + does', () => {
    const d = doc('  A->>B: one\n  activate B\n  B-->>A: two\n  deactivate B');
    expect(shaped(d, 'rect')).toEqual([
      {
        id: 'activation:0',
        label: '',
        shape: 'rect',
        lifeline: 'B',
        messageRange: { from: 0, to: 1 },
      },
    ]);
    // The same bar written with the shorthand.
    expect(bars(doc('  A->>+B: one\n  B-->>-A: two'))).toEqual(['B 0-1']);
    // With no message before it, a bar starts at the first message.
    expect(bars(doc('  activate B\n  A->>B: one\n  deactivate B'))).toEqual([
      'B 0-0',
    ]);
  });

  it('reads + on the receiver and - on the sender', () => {
    const d = doc(
      '  C->>+LB: a\n  LB->>+Api: b\n  Api-->>-LB: c\n  LB-->>-C: d'
    );
    expect(bars(d)).toEqual(['LB 0-3', 'Api 1-2']);
  });

  it('nests bars on one lifeline, the later one inside', () => {
    const d = doc('  A->>+B: a\n  B->>+B: b\n  B-->>-B: c\n  B-->>-A: d');
    expect(bars(d)).toEqual(['B 0-3', 'B 1-2']);
  });

  it('runs a bar left open to the last message, with a note', () => {
    const r = read('  A->>+B: a\n  B->>A: b');
    expect(bars(r.doc)).toEqual(['B 0-1']);
    expect(r.warnings.map(w => w.code)).toEqual(['unclosed-block']);
  });

  it('reports a deactivate with nothing open, and a bar with no messages', () => {
    expect(codes('  deactivate A\n  A->>B: hi')).toEqual([
      'unmatched-activation',
    ]);
    const r = read('  activate B\n  deactivate B\n  A->>B: hi');
    expect(bars(r.doc)).toEqual([]);
    expect(r.warnings.map(w => w.code)).toEqual(['empty-block']);
  });
});

describe('fragments', () => {
  it('maps alt, else, loop and opt onto fragment nodes', () => {
    const d = doc(
      [
        '  A->>B: one',
        '  alt success',
        '    B->>A: ok',
        '  else failure',
        '    B->>A: err',
        '  end',
        '  loop every minute',
        '    A->>B: tick',
        '  end',
        '  opt cached',
        '    B-->>A: hit',
        '  end',
      ].join('\n')
    );
    expect(shaped(d, 'fragment')).toEqual([
      {
        id: 'fragment:0',
        label: 'alt',
        shape: 'fragment',
        messageRange: { from: 1, to: 2 },
        guard: 'success',
        branches: [{ at: 2, label: 'else failure' }],
      },
      {
        id: 'fragment:1',
        label: 'loop',
        shape: 'fragment',
        messageRange: { from: 3, to: 3 },
        guard: 'every minute',
      },
      {
        id: 'fragment:2',
        label: 'opt',
        shape: 'fragment',
        messageRange: { from: 4, to: 4 },
        guard: 'cached',
      },
    ]);
  });

  it('reads par, critical and break with their sections', () => {
    const d = doc(
      [
        '  par one',
        '    A->>B: a',
        '  and two',
        '    A->>C: b',
        '  and',
        '    A->>D: c',
        '  end',
        '  critical lock',
        '    A->>B: d',
        '  option timeout',
        '    A->>A: e',
        '  end',
        '  break stop',
        '    A--xB: f',
        '  end',
      ].join('\n')
    );
    expect(
      shaped(d, 'fragment').map(f => [
        f.label,
        f.guard,
        f.branches,
        f.messageRange,
      ])
    ).toEqual([
      [
        'par',
        'one',
        [
          { at: 1, label: 'and two' },
          { at: 2, label: 'and' },
        ],
        { from: 0, to: 2 },
      ],
      [
        'critical',
        'lock',
        [{ at: 4, label: 'option timeout' }],
        { from: 3, to: 4 },
      ],
      ['break', 'stop', undefined, { from: 5, to: 5 }],
    ]);
  });

  it('nests fragments, the enclosing one first', () => {
    const d = doc(
      '  loop outer\n    alt inner\n      A->>B: a\n    end\n    A->>B: b\n  end'
    );
    expect(shaped(d, 'fragment').map(f => [f.label, f.messageRange])).toEqual([
      ['loop', { from: 0, to: 1 }],
      ['alt', { from: 0, to: 0 }],
    ]);
  });

  it('gives an empty section the start of the next one', () => {
    const d = doc(
      '  alt first\n  else second\n    A->>B: a\n  else third\n  end\n  A->>B: b'
    );
    expect(shaped(d, 'fragment')[0]).toMatchObject({
      messageRange: { from: 0, to: 0 },
      branches: [
        { at: 0, label: 'else second' },
        { at: 1, label: 'else third' },
      ],
    });
  });

  it('keeps an empty fragment without a place, with a warning', () => {
    const r = read('  A->>B: a\n  opt nothing\n  end');
    expect(shaped(r.doc, 'fragment')).toEqual([
      { id: 'fragment:0', label: 'opt', shape: 'fragment', guard: 'nothing' },
    ]);
    expect(r.warnings.map(w => w.code)).toEqual(['empty-block']);
  });

  it('turns rect into an unlabelled, filled fragment', () => {
    const d = doc('  rect rgba(0, 0, 255, 0.1)\n    A->>B: a\n  end');
    expect(shaped(d, 'fragment')).toEqual([
      {
        id: 'fragment:0',
        label: '',
        shape: 'fragment',
        messageRange: { from: 0, to: 0 },
        style: { fill: '#0000ff1a', strokeWidth: 0 },
      },
    ]);
  });

  it('reports what people get wrong about blocks', () => {
    expect(codes('  A->>B: a\n  end')).toEqual(['unexpected-end']);
    expect(codes('  else stray\n  A->>B: a')).toEqual(['misplaced-section']);
    expect(
      codes('  loop x\n    A->>B: a\n  else y\n    A->>B: b\n  end')
    ).toEqual(['misplaced-section']);
    expect(codes('  alt open\n    A->>B: a')).toEqual(['unclosed-block']);
  });
});

describe('notes', () => {
  /** Each note as `placement lifelines from-to`. */
  const notes = (d: DiagramDoc): string[] =>
    shaped(d, 'note').map(
      n =>
        `${n.noteSide ?? 'over'} ${[n.lifeline, n.lifelineTo].filter(Boolean).join(',')} ${n.messageRange?.from}-${n.messageRange?.to}`
    );

  it('reads all three placements', () => {
    const d = doc(
      '  A->>B: a\n  Note over A,B: both\n  Note left of A: left\n  Note right of B: right\n  Note over A,A: one'
    );
    expect(notes(d)).toEqual([
      'over A,B 0-1',
      'left A 0-1',
      'right B 0-1',
      'over A 0-1',
    ]);
    expect(shaped(d, 'note').map(n => n.label)).toEqual([
      'both',
      'left',
      'right',
      'one',
    ]);
  });

  it('take a row before message `to`, in the fragments of message `from`', () => {
    const d = doc(
      [
        '  Note over A: before everything',
        '  A->>B: m0',
        '  alt yes',
        '    Note over A: first in the section',
        '    A->>B: m1',
        '    loop again',
        '      A->>B: m2',
        '    end',
        '    Note over A: after the loop, still in alt',
        '  else no',
        '    A->>B: m3',
        '    Note over B: last in else',
        '  end',
        '  Note over A: after everything',
      ].join('\n')
    );
    expect(notes(d)).toEqual([
      'over A 0-0',
      'over A 1-1',
      'over A 1-3',
      'over B 3-4',
      'over A 4-4',
    ]);
  });

  it('places a note with no messages at all', () => {
    expect(notes(doc('  participant A\n  Note over A: alone'))).toEqual([
      'over A 0-0',
    ]);
  });

  it('keep the notes of one row together in each fragment', () => {
    const r = read(
      [
        '  A->>B: m0',
        '  alt x',
        '    A->>B: m1',
        '    Note over A: a',
        '    opt y',
        '      Note over A: b, alone in opt',
        '    end',
        '    Note over A: c',
        '  end',
        '  A->>B: m2',
      ].join('\n')
    );
    // b joins alt, the nearest section around it with a message, so the
    // row never leaves alt and comes back.
    expect(notes(r.doc)).toEqual(['over A 1-2', 'over A 1-2', 'over A 1-2']);
    expect(noteOrderProblem(r.doc)).toBeNull();
    // The opt holds no message, so it has no place either.
    expect(r.warnings.map(w => w.code)).toEqual([
      'empty-block',
      'approximate-position',
    ]);
  });

  it('notes a note it can only place approximately', () => {
    const r = read(
      '  A->>B: a\n  opt x\n    Note over A: alone in opt\n  end\n  A->>B: b'
    );
    expect(r.warnings.map(w => w.code)).toContain('approximate-position');
  });
});

describe('everything else', () => {
  it('notes autonumber, the title and accessibility text', () => {
    expect(
      codes(
        '  title: Login\n  autonumber\n  accTitle: x\n  accDescr: y\n  A->>B: a'
      )
    ).toEqual([
      'unsupported-feature',
      'unsupported-feature',
      'unsupported-feature',
      'unsupported-feature',
    ]);
  });

  it('reads a sequence diagram inside a chat reply', () => {
    const r = fromMermaid(
      'Here you go:\n```mermaid\nsequenceDiagram\n  A->>B: hi\n```\nHope that helps.'
    );
    expect(r).toMatchObject({ status: 'ok', type: 'sequence' });
    expect(r.warnings.map(w => w.severity)).toEqual(['info', 'info']);
  });

  it('holds back an unfinished last line while streaming, and reports nothing open', () => {
    const r = read('  A->>B: a\n  alt x\n    A->>+B: b\n    B-->>A: c', true);
    expect(r.doc.edges).toHaveLength(2);
    expect(r.warnings).toEqual([]);
  });

  it('never throws on broken input', () => {
    for (const body of [
      '  ->>',
      '  A->>',
      '  A->>B',
      '  ->>B: x',
      '  Note',
      '  Note over',
      '  Note over : x',
      '  Note over A,B,C: x',
      '  participant',
      '  participant A as',
      '  create',
      '  box',
      '  end\n  end',
      '  alt\n  alt\n  alt',
      '  activate',
      '  link A: no url',
      '  links A: {not json}',
      '  autonumber banana',
      '  A-xx->>B: x',
    ])
      for (const streaming of [false, true]) {
        const r = fromMermaid(`sequenceDiagram\n${body}`, { streaming });
        if (r.status === 'ok') expectValidDoc(r);
        expect(Array.isArray(r.warnings)).toBe(true);
      }
  });
});
