import { describe, expect, it } from 'vitest';

import type { DiagramNode } from '../model/types';
import type { MermaidImported } from './from-mermaid';
import { fromMermaid } from './from-mermaid';
import { expectValidDoc } from './test-helpers';

function read(body: string, streaming = false): MermaidImported {
  const r = fromMermaid(`stateDiagram-v2\n${body}`, { streaming });
  expectValidDoc(r);
  return r as MermaidImported;
}

function node(r: MermaidImported, id: string): DiagramNode | undefined {
  return r.doc.nodes.find(n => n.id === id);
}

const codes = (r: MermaidImported): string[] => r.warnings.map(w => w.code);

describe('state diagrams', () => {
  it('turns states, start, end and transitions into nodes and edges', () => {
    const r = read(
      [
        '  [*] --> Still',
        '  Still --> Moving : push',
        '  Moving --> Still',
        '  Moving --> [*]',
      ].join('\n')
    );
    expect(r.type).toBe('state');
    expect(r.doc).toEqual({
      version: 1,
      notation: { name: 'mermaid', type: 'state' },
      kind: 'state',
      nodes: [
        {
          id: 'start:',
          shape: 'circle',
          w: 20,
          h: 20,
          style: { color: 'slate', fill: 'slate' },
        },
        { id: 'Still', label: 'Still', shape: 'round' },
        { id: 'Moving', label: 'Moving', shape: 'round' },
        { id: 'end:', shape: 'final', w: 24, h: 24 },
      ],
      edges: [
        { id: 'link:0', from: 'start:', to: 'Still' },
        { id: 'link:1', from: 'Still', to: 'Moving', label: 'push' },
        { id: 'link:2', from: 'Moving', to: 'Still' },
        { id: 'link:3', from: 'Moving', to: 'end:' },
      ],
    });
    expect(r.warnings).toEqual([]);
  });

  it('gives each composite state its own start and end, inside its group', () => {
    const r = read(
      [
        '  [*] --> First',
        '  state First {',
        '    [*] --> fir',
        '    fir --> [*]',
        '    state Inner {',
        '      [*] --> deep',
        '    }',
        '  }',
        '  First --> [*]',
      ].join('\n')
    );
    expect(r.doc.groups).toEqual([
      { id: 'First', label: 'First' },
      { id: 'Inner', label: 'Inner', group: 'First' },
    ]);
    expect(r.doc.nodes.map(n => [n.id, n.group])).toEqual([
      ['start:', undefined],
      ['start:First', 'First'],
      ['fir', 'First'],
      ['end:First', 'First'],
      ['start:Inner', 'Inner'],
      ['deep', 'Inner'],
      ['end:', undefined],
    ]);
    expect(r.doc.edges.at(-1)).toMatchObject({ from: 'First', to: 'end:' });
  });

  it('reads descriptions in every form', () => {
    const r = read(
      [
        '  state "Waiting for input" as Wait',
        '  Busy : Working',
        '  state Done : All finished',
        '  Many : first line',
        '  Many : second line',
        '  Many : third line',
        '  Plain',
      ].join('\n')
    );
    expect(r.doc.nodes.map(n => [n.id, n.label, n.compartments])).toEqual([
      ['Wait', 'Waiting for input', undefined],
      ['Busy', 'Working', undefined],
      ['Done', 'All finished', undefined],
      ['Many', 'first line', [['second line', 'third line']]],
      ['Plain', 'Plain', undefined],
    ]);
  });

  it('draws choices as diamonds and forks and joins as bars across the flow', () => {
    const tb = read(
      '  state c <<choice>>\n  state f <<fork>>\n  state j <<join>>'
    );
    expect(tb.doc.nodes).toEqual([
      { id: 'c', shape: 'diamond', w: 28, h: 28 },
      { id: 'f', shape: 'bar', w: 72, h: 8 },
      { id: 'j', shape: 'bar', w: 72, h: 8 },
    ]);
    const lr = read('  direction LR\n  state f <<fork>>');
    expect(node(lr, 'f')).toMatchObject({ w: 8, h: 72 });
  });

  it('gives each concurrent region its own start, with one warning', () => {
    const r = read(
      [
        '  state Active {',
        '    [*] --> A',
        '    --',
        '    [*] --> B',
        '    --',
        '    [*] --> C',
        '  }',
      ].join('\n')
    );
    expect(
      r.doc.nodes.filter(n => n.shape === 'circle').map(n => n.id)
    ).toEqual(['start:Active', 'start:Active:1', 'start:Active:2']);
    expect(r.doc.groups).toHaveLength(1);
    expect(codes(r)).toEqual(['unsupported-feature']);
  });

  it('turns notes, one line or many, into note nodes tied to their state', () => {
    const r = read(
      [
        '  A --> B',
        '  note left of A : short',
        '  note right of B',
        '    first',
        '    second',
        '  end note',
      ].join('\n')
    );
    expect(r.doc.nodes.slice(2)).toEqual([
      { id: 'note:0', label: 'short', shape: 'note' },
      { id: 'note:1', label: 'first\nsecond', shape: 'note' },
    ]);
    expect(r.doc.edges.slice(1)).toEqual([
      {
        id: 'note-link:0',
        from: 'note:0',
        to: 'A',
        toHead: 'none',
        dash: true,
      },
      {
        id: 'note-link:1',
        from: 'note:1',
        to: 'B',
        toHead: 'none',
        dash: true,
      },
    ]);
    expect(codes(r)).toEqual(['unsupported-feature']);
  });

  it('holds back an open note while streaming, and warns about one never closed', () => {
    const r = read('  A --> B\n  note right of A\n    first\n', true);
    expect(node(r, 'note:0')).toBeUndefined();
    expect(codes(r)).toEqual([]);
    const whole = read(
      '  A --> B\n  note right of A\n    first\n    second\n  end note\n',
      true
    );
    expect(node(whole, 'note:0')?.label).toBe('first\nsecond');
    expect(codes(read('  note right of A\n    first\n'))).toContain(
      'unclosed-block'
    );
  });

  it('makes an id composite anywhere a group, and edges to it end on the group', () => {
    const r = read('  A --> Comp\n  state Comp {\n    x\n  }');
    expect(r.doc.nodes.map(n => n.id)).toEqual(['A', 'x']);
    expect(r.doc.edges[0]).toMatchObject({ from: 'A', to: 'Comp' });
  });

  it('styles states and composites through classDef, class, ::: and style', () => {
    const r = read(
      [
        '  classDef bad fill:#f00,color:white',
        '  A:::bad --> B',
        '  class B bad',
        '  state G {',
        '    x',
        '  }',
        '  class G bad',
        '  style A stroke:#000',
      ].join('\n')
    );
    expect(node(r, 'A')?.style).toEqual({
      fill: '#f00',
      textColor: '#ffffff',
      color: '#000',
    });
    expect(node(r, 'B')?.style).toEqual({ fill: '#f00', textColor: '#ffffff' });
    expect(r.doc.groups?.[0]?.style).toEqual({
      fill: '#f00',
      textColor: '#ffffff',
    });
  });

  it('reports settings, inner directions and stray closers', () => {
    const r = read(
      [
        '  hide empty description',
        '  scale 350 width',
        '  state S {',
        '    direction LR',
        '    a --> b',
        '  }',
        '  end',
        '  }',
        '  --',
      ].join('\n')
    );
    expect(codes(r)).toEqual([
      'unsupported-feature',
      'unsupported-feature',
      'unexpected-end',
      'unexpected-end',
      'invalid-line',
    ]);
    expect(r.doc.direction).toBeUndefined();
  });

  it('turns prose and other diagram types into warnings, not states', () => {
    const r = read(
      [
        '  Here is the state machine you asked for:',
        '  The user --> logs in and then --> leaves',
        '  CUSTOMER ||--o{ ORDER : places',
        '  Animal <|-- Dog',
        '  A[Start] --> B{Ok?}',
      ].join('\n')
    );
    expect(r.doc.nodes).toEqual([]);
    expect(codes(r)).toEqual([
      'invalid-line',
      'invalid-line',
      'foreign-syntax',
      'foreign-syntax',
      'foreign-syntax',
    ]);
  });

  it('reads the first version of the header the same way', () => {
    const r = fromMermaid('stateDiagram\n  [*] --> A') as MermaidImported;
    expect(r.tree.keyword).toBe('stateDiagram');
    expect(r.doc.nodes.map(n => n.id)).toEqual(['start:', 'A']);
  });
});
