import { describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../../model/types';
import type { MermaidImported } from '../from-mermaid';
import { fromMermaid } from '../from-mermaid';
import { toMermaid } from './to-mermaid';

function doc(d: Partial<DiagramDoc>): DiagramDoc {
  return { version: 1, nodes: [], edges: [], ...d };
}

const codes = (w: { warnings: { code: string }[] }): string[] =>
  w.warnings.map(x => x.code);

describe('the type written', () => {
  it.each([
    [{ kind: 'sequence' }, 'sequence'],
    [{ kind: 'class' }, 'class'],
    [{ kind: 'er' }, 'er'],
    [{ kind: 'state' }, 'state'],
    [{ kind: 'mindmap' }, 'mindmap'],
    [{ kind: 'flowchart' }, 'flowchart'],
    [{}, 'flowchart'],
    [{ nodes: [{ id: 'a', shape: 'lifeline' as const }] }, 'sequence'],
  ])('%j is written as %s', (d, type) => {
    expect(toMermaid(doc(d as Partial<DiagramDoc>)).type).toBe(type);
  });

  it('writes an org chart as a flowchart, and says so', () => {
    const w = toMermaid(
      doc({ kind: 'org', nodes: [{ id: 'ceo', label: 'CEO' }] })
    );
    expect(w.type).toBe('flowchart');
    expect(codes(w)).toEqual(['written-as']);
  });

  it('writes a network as architecture only when every edge names its sides', () => {
    const nodes = [
      { id: 'a', shape: 'icon' as const, icon: 'server', label: 'A' },
      { id: 'b', label: 'B' },
    ];
    const sided = toMermaid(
      doc({
        kind: 'network',
        nodes,
        edges: [
          {
            id: 'link:0',
            from: 'a',
            to: 'b',
            fromPort: 'right',
            toPort: 'left',
          },
        ],
      })
    );
    expect(sided.type).toBe('architecture');
    expect(sided.text).toBe(
      'architecture-beta\n  service a(server)[A]\n  service b[B]\n  a:R --> L:b\n'
    );
    const loose = toMermaid(
      doc({ kind: 'network', nodes, edges: [{ id: 'e', from: 'a', to: 'b' }] })
    );
    expect(loose.type).toBe('flowchart');
    expect(codes(loose)[0]).toBe('written-as');
    // Sides are kept as architecture writes them; places on them are not.
    const placed = toMermaid(
      doc({
        kind: 'network',
        nodes,
        edges: [
          {
            id: 'link:0',
            from: 'a',
            to: 'b',
            fromPort: 'right',
            fromAt: 0.25,
            toPort: 'left',
            labelAt: 0.5,
          },
        ],
      })
    );
    expect(placed.text).toBe(sided.text);
    expect(placed.warnings.map(x => x.message)).toEqual([
      expect.stringContaining('A place on a side'),
      expect.stringContaining("A label's place"),
    ]);
  });

  it('warns of places on sides and of label places in a flowchart', () => {
    const w = toMermaid(
      doc({
        nodes: [{ id: 'a' }, { id: 'b' }],
        edges: [
          {
            id: 'e',
            from: 'a',
            to: 'b',
            fromPort: 'bottom',
            fromAt: 0.2,
            toPort: 'top',
            toAt: 0.8,
            labelAt: 0.3,
            labelOffset: 6,
          },
        ],
      })
    );
    expect(w.warnings.map(x => x.message)).toEqual([
      expect.stringContaining('A port'),
      expect.stringContaining('A place on a side'),
      expect.stringContaining("A label's place"),
    ]);
  });

  it('writes the type asked for', () => {
    const w = toMermaid(doc({ kind: 'class' }), { type: 'flowchart' });
    expect(w.type).toBe('flowchart');
    expect(codes(w)).toEqual(['written-as']);
  });
});

describe('what Mermaid cannot carry', () => {
  it('drops positions, sizes, palette colours and meta, each kind once', () => {
    const w = toMermaid(
      doc({
        meta: { app: 1 },
        nodes: [
          {
            id: 'a',
            label: 'a',
            x: 1,
            y: 2,
            w: 100,
            h: 40,
            style: { color: 'teal' },
          },
          {
            id: 'b',
            label: 'b',
            x: 5,
            y: 6,
            style: { fill: 'rose', color: '#336699' },
          },
        ],
      })
    );
    expect(w.text).toBe('flowchart\n  a\n  b\n  style b stroke:#336699\n');
    expect(w.warnings.map(x => [x.code, x.id])).toEqual([
      ['dropped', undefined],
      ['dropped', 'a'],
      ['dropped', 'a'],
      ['dropped', 'a'],
    ]);
  });

  it('replaces ids Mermaid cannot hold, and never writes a made-up id', () => {
    const w = toMermaid(
      doc({
        nodes: [
          { id: 'end', label: 'Done' },
          { id: 'two words', label: 'Two' },
          { id: 'end_1', label: 'end_1' },
        ],
        edges: [{ id: 'link:7', from: 'end', to: 'two words' }],
      })
    );
    expect(w.text).toBe(
      'flowchart\n  end_2[Done]\n  two_words[Two]\n  end_1\n  end_2 --> two_words\n'
    );
    expect(codes(w)).toEqual(['renamed-id', 'renamed-id', 'not-reimported']);
    expect(w.names).toEqual({ end: 'end_2', 'two words': 'two_words' });
  });

  it('gives the name each renamed id is read back under', () => {
    const nodes = [
      { id: 'node:3', label: 'Three' },
      { id: 'a b', label: 'Two' },
      { id: 'ok', label: 'Ok' },
    ];
    const w = toMermaid(
      doc({ nodes, edges: [{ id: 'e1', from: 'node:3', to: 'ok' }] })
    );
    expect(w.names).toEqual({ 'node:3': 'node_3', 'a b': 'a_b' });
    const back = (fromMermaid(w.text) as MermaidImported).doc;
    for (const [id, name] of Object.entries(w.names ?? {}))
      expect(back.nodes.find(n => n.id === name)?.label).toBe(
        nodes.find(n => n.id === id)?.label
      );
    // A class with a colon keeps its name in backticks and is read back
    // in double quotes; an entity with one is read back the same way.
    const cls = toMermaid(doc({ kind: 'class', nodes: [{ id: 'a:b' }] }));
    expect(cls.names).toEqual({ 'a:b': '"a:b"' });
    expect((fromMermaid(cls.text) as MermaidImported).doc.nodes[0]?.id).toBe(
      '"a:b"'
    );
    const er = toMermaid(doc({ kind: 'er', nodes: [{ id: 'a:b' }] }));
    expect((fromMermaid(er.text) as MermaidImported).doc.nodes[0]?.id).toBe(
      er.names?.['a:b']
    );
  });

  it('gives no names when every id is written as it is', () => {
    const w = toMermaid(doc({ nodes: [{ id: 'a' }, { id: 'b' }] }));
    expect(w).not.toHaveProperty('names');
  });

  it('escapes what would end a label or read as markup', () => {
    const label = 'a "quoted" <b>bold</b> #35; x;y | [z]\nnext';
    const w = toMermaid(doc({ nodes: [{ id: 'a', label }] }));
    const back = fromMermaid(w.text) as MermaidImported;
    expect(back.doc.nodes[0]?.label).toBe(label);
    expect(back.warnings).toEqual([]);
  });

  it('never throws, whatever it is given', () => {
    const w = toMermaid({ nodes: 'no' } as unknown as DiagramDoc);
    expect(codes(w)).toEqual(['internal-error']);
    expect(w.text).toBe('flowchart\n');
  });
});

describe('each type, written by hand', () => {
  it('writes a sequence with bars, a fragment and a note in Mermaid order', () => {
    const text = [
      'sequenceDiagram',
      '  actor U as User',
      '  participant S',
      '  U->>S: login',
      '  activate S',
      '  alt ok',
      '    S-->>U: token',
      '    deactivate S',
      '  else no',
      '    Note over S: logs it',
      '    S--xU: denied',
      '  end',
      '',
    ].join('\n');
    const d = (fromMermaid(text) as MermaidImported).doc;
    expect(toMermaid(d).text).toBe(text);
  });

  it('writes ER rows back as Mermaid attributes', () => {
    const w = toMermaid(
      doc({
        kind: 'er',
        nodes: [
          {
            id: 'users',
            label: 'users',
            compartments: [['PK  id     bigint', '    email  text    login']],
          },
        ],
      })
    );
    expect(w.text).toBe(
      'erDiagram\n  users {\n    bigint id PK\n    text email "login"\n  }\n'
    );
  });
});

describe('a state diagram’s start and end', () => {
  it('reads [*] as initial and final and writes them back as [*]', () => {
    const text = 'stateDiagram-v2\n  [*] --> Idle\n  Idle --> [*]\n';
    const read = fromMermaid(text) as MermaidImported;
    expect(read.status).toBe('ok');
    if (read.status !== 'ok') return;
    expect(read.doc.nodes.map(n => n.shape)).toEqual([
      'initial',
      'round',
      'final',
    ]);
    const w = toMermaid(read.doc);
    expect(w.text).toContain('[*] --> Idle');
    expect(w.text).toContain('Idle --> [*]');
    expect(w.warnings).toEqual([]);
  });

  it('still writes the filled circle an older reader gave as [*]', () => {
    const w = toMermaid(
      doc({
        kind: 'state',
        nodes: [
          {
            id: 'start:',
            shape: 'circle',
            w: 20,
            h: 20,
            style: { color: 'slate', fill: 'slate' },
          },
          { id: 'A', label: 'A', shape: 'round' },
        ],
        edges: [{ id: 'link:0', from: 'start:', to: 'A' }],
      })
    );
    expect(w.text).toContain('[*] --> A');
    expect(w.warnings).toEqual([]);
  });
});
