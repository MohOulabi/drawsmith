import { describe, expect, it } from 'vitest';

import { parseMermaid } from './parse';
import type {
  ArchitectureDiagram,
  FlowChain,
  FlowchartDiagram,
  FlowSubgraph,
  ParseResult,
  SeqFragment,
  SeqMessage,
  SequenceDiagram,
  Span,
} from './types';

function flowchart(text: string, streaming = false): FlowchartDiagram {
  const r = parseMermaid(text, { streaming });
  expect(r.type).toBe('flowchart');
  return r as FlowchartDiagram;
}

/** The source text a span covers. */
function at(text: string, s: Span): string {
  return text.slice(s.start, s.end);
}

describe('headers', () => {
  it.each([
    ['flowchart TD', 'flowchart'],
    ['graph', 'flowchart'],
    ['flowchart-elk LR', 'flowchart'],
    ['architecture-beta', 'architecture'],
    ['sequenceDiagram', 'sequence'],
    ['classDiagram', 'class'],
    ['classDiagram-v2', 'class'],
    ['erDiagram', 'er'],
    ['stateDiagram', 'state'],
    ['stateDiagram-v2', 'state'],
    ['mindmap', 'mindmap'],
    ['requirementDiagram', 'requirement'],
    ['kanban', 'kanban'],
    ['timeline', 'timeline'],
    ['C4Context', 'c4'],
    ['C4Container', 'c4'],
    ['C4Component', 'c4'],
    ['C4Dynamic', 'c4'],
    ['C4Deployment', 'c4'],
    ['journey', 'journey'],
  ])('%s is read', (header, type) => {
    expect(parseMermaid(`${header}\n`).type).toBe(type);
  });

  it.each([
    ['quadrantChart', 'quadrant'],
    ['sankey-beta', 'sankey'],
    ['block-beta', 'block'],
    ['packet-beta', 'packet'],
    ['radar-beta', 'radar'],
    ['treemap-beta', 'treemap'],
    ['zenuml', 'zenuml'],
    ['swimlane-beta', 'swimlane'],
    ['usecase-beta', 'usecase'],
    ['eventmodeling', 'eventmodeling'],
    ['venn-beta', 'venn'],
    ['ishikawa', 'ishikawa'],
    ['ishikawa-beta', 'ishikawa'],
    ['wardley-beta', 'wardley'],
    ['cynefin-beta', 'cynefin'],
    ['treeView-beta', 'treeView'],
    ['xychart', 'xychart'],
    ['xychart-beta', 'xychart'],
    ['block', 'block'],
    ['packet', 'packet'],
    ['sankey', 'sankey'],
    ['gitGraph', 'gitGraph'],
    ['gantt', 'gantt'],
    ['pie', 'pie'],
    ['info', 'info'],
  ])('%s is recognised as %s', (header, mermaidType) => {
    expect(parseMermaid(`${header}\n  x`)).toMatchObject({
      type: 'unsupported',
      mermaidType,
      keyword: header,
      source: `${header}\n  x`,
    });
  });

  it('does not take a sentence that starts with a keyword for a header', () => {
    for (const text of [
      'Graph of the system',
      'Timeline of events',
      'info: none',
    ])
      expect(parseMermaid(text), text).toMatchObject({
        type: 'none',
        reason: 'not-mermaid',
      });
  });

  it('reads a header in another case, with a note', () => {
    const r = parseMermaid('FlowChart LR\n  A');
    expect(r.type).toBe('flowchart');
    expect(r.warnings.map(w => w.code)).toEqual(['non-standard-case']);
  });
});

describe('spans', () => {
  const text = 'flowchart LR\n  a[Alpha] -->|go| b("Beta")\n';

  it('places every node, label and link in the source', () => {
    const d = flowchart(text);
    const chain = d.body[0] as FlowChain;
    const [a, b] = chain.groups.map(g => g[0]);
    const link = chain.links[0];
    expect(at(text, chain.span)).toBe('a[Alpha] -->|go| b("Beta")');
    expect(at(text, a?.span as Span)).toBe('a[Alpha]');
    expect(at(text, a?.idSpan as Span)).toBe('a');
    expect(at(text, a?.label?.span as Span)).toBe('Alpha');
    expect(at(text, b?.label?.span as Span)).toBe('Beta');
    expect(at(text, link?.span as Span)).toBe('-->|go|');
    expect(at(text, link?.label?.span as Span)).toBe('go');
    expect(a?.span).toMatchObject({
      line: 2,
      column: 3,
      endLine: 2,
      endColumn: 11,
    });
  });

  it('counts columns in UTF-16 units and lines across \\r\\n', () => {
    const t = 'graph TD\r\n  x["😀 hi"] --> y\r\n';
    const chain = flowchart(t).body[0] as FlowChain;
    const y = chain.groups[1]?.[0];
    expect(at(t, y?.span as Span)).toBe('y');
    expect(y?.span).toMatchObject({ line: 2, column: 18 });
  });

  it('spans a subgraph from its header to its end', () => {
    const t = 'flowchart TB\n  subgraph s [Zone]\n    a\n  end\n';
    const sg = flowchart(t).body[0] as FlowSubgraph;
    expect(at(t, sg.span)).toBe('subgraph s [Zone]\n    a\n  end');
    expect(at(t, sg.title?.span as Span)).toBe('Zone');
    expect(sg.closed).toBe(true);
  });
});

describe('statements', () => {
  it('keeps the tree of subgraphs', () => {
    const d = flowchart(
      'flowchart TB\n  subgraph a\n    subgraph b\n      x\n    end\n  end\n'
    );
    const a = d.body[0] as FlowSubgraph;
    const b = a.body[0] as FlowSubgraph;
    expect([a.id, b.id, (b.body[0] as FlowChain).groups[0]?.[0]?.id]).toEqual([
      'a',
      'b',
      'x',
    ]);
  });

  it('reads every keyword statement', () => {
    const d = flowchart(
      [
        'flowchart LR',
        '  A e1@--> B',
        '  e1@{ animate: true }',
        '  classDef hot,warm fill:#f00,stroke:rgb(1, 2, 3)',
        '  class A,B hot',
        '  style A color:#fff',
        '  linkStyle 0,1 interpolate basis stroke:#000',
        '  click A href "https://example.com" "Tip" _blank',
        '  click B call go(1) "Tip"',
        '  accTitle: Title',
        '  %% comment',
      ].join('\n')
    );
    expect(d.body.map(s => s.kind)).toEqual([
      'chain',
      'edgeProps',
      'classDef',
      'class',
      'style',
      'linkStyle',
      'click',
      'click',
      'accTitle',
      'comment',
    ]);
    expect(d.body[2]).toMatchObject({
      names: ['hot', 'warm'],
      styles: ['fill:#f00', 'stroke:rgb(1, 2, 3)'],
    });
    expect(d.body[5]).toMatchObject({ targets: [0, 1], interpolate: 'basis' });
    expect(d.body[6]).toMatchObject({
      url: 'https://example.com',
      tooltip: 'Tip',
      target: '_blank',
    });
    expect(d.body[7]).toMatchObject({ callback: 'go', tooltip: 'Tip' });
    expect(d.warnings).toEqual([]);
  });

  it('takes a statement whole or not at all', () => {
    const d = flowchart('flowchart LR\n  A --> B C --> D\n');
    expect(d.body).toEqual([]);
    expect(d.warnings.map(w => w.code)).toEqual(['invalid-line']);
  });

  it('joins lines only for a quote that opens a label', () => {
    const d = flowchart(
      'flowchart LR\n  A["two\n  lines"] --> B\n  He said "hi\n  C --> D\n'
    );
    expect(d.body.map(s => s.kind)).toEqual(['chain', 'chain']);
    expect(d.warnings.map(w => [w.code, w.line])).toEqual([
      ['invalid-line', 4],
    ]);
  });

  it('skips an unclosed label quote and reads on from the next line', () => {
    const d = flowchart('flowchart LR\n  A["never closed\n  B --> C\n');
    expect((d.body[0] as FlowChain).groups.flat().map(n => n.id)).toEqual([
      'B',
      'C',
    ]);
    expect(d.warnings.map(w => [w.code, w.line])).toEqual([
      ['unterminated-string', 2],
    ]);
  });
});

describe('streaming', () => {
  it('holds back an unfinished last line', () => {
    const t = 'flowchart LR\n  A --> B\n  B --> Ca';
    const d = flowchart(t, true);
    expect(d.body).toHaveLength(1);
    expect(at(t, d.pending as Span)).toBe('  B --> Ca');
    expect(flowchart(t).body).toHaveLength(2);
  });

  it('reports nothing that may still close', () => {
    const t = 'flowchart LR\n  subgraph s\n    A["still\n    arriving';
    const d = flowchart(t, true);
    expect(d.warnings).toEqual([]);
    expect(flowchart(`${t}\n`).warnings.map(w => w.code)).toEqual([
      'unclosed-block',
      'unterminated-string',
    ]);
  });

  it('reads nothing of a header that is still arriving', () => {
    expect(parseMermaid('flowch', { streaming: true })).toMatchObject({
      type: 'none',
      reason: 'empty',
    });
  });

  it('stops holding once a fence closes the diagram', () => {
    const d = flowchart('```mermaid\ngraph LR\n  A --> B\n```\nThanks', true);
    expect(d.pending).toBeUndefined();
    expect(d.body).toHaveLength(1);
  });
});

describe('sequence', () => {
  const sequence = (text: string): SequenceDiagram => {
    const r = parseMermaid(text);
    expect(r.type).toBe('sequence');
    return r as SequenceDiagram;
  };

  it('places messages, their ends and their text in the source', () => {
    const t = 'sequenceDiagram\n  Web App->>+Auth: POST /login\n';
    const m = sequence(t).body[0] as SeqMessage;
    expect(m).toMatchObject({
      from: 'Web App',
      to: 'Auth',
      arrow: '->>',
      line: 'solid',
      head: 'arrow',
      activation: '+',
    });
    expect(at(t, m.fromSpan)).toBe('Web App');
    expect(at(t, m.toSpan)).toBe('Auth');
    expect(at(t, m.text.span)).toBe('POST /login');
    expect(at(t, m.span)).toBe('Web App->>+Auth: POST /login');
  });

  it('reads the longest arrow, and an arrow inside an id', () => {
    const body = sequence(
      'sequenceDiagram\nA-->>B: a\nA<<-->>B: b\nchat-service--)B: c\nK8s-xRunner: d\n'
    ).body as SeqMessage[];
    expect(body.map(m => [m.from, m.arrow, m.to, m.both])).toEqual([
      ['A', '-->>', 'B', false],
      ['A', '<<-->>', 'B', true],
      ['chat-service', '--)', 'B', false],
      ['K8s', '-x', 'Runner', false],
    ]);
  });

  it('keeps the tree of fragments and their sections', () => {
    const d = sequence(
      'sequenceDiagram\nalt ok\n  A->>B: a\n  loop again\n    A->>B: b\n  end\nelse no\nend\n'
    );
    const alt = d.body[0] as SeqFragment;
    expect(
      alt.sections.map(s => [s.keyword, s.label?.text, s.body.length])
    ).toEqual([
      ['alt', 'ok', 2],
      ['else', 'no', 0],
    ]);
    expect(alt.closed).toBe(true);
    expect((alt.sections[0]?.body[1] as SeqFragment | undefined)?.op).toBe(
      'loop'
    );
  });

  it('reads participants, notes, boxes and the rest', () => {
    const d = sequence(
      [
        'sequenceDiagram',
        'box rgb(1, 2, 3) Back end',
        '  create actor DB@{ "type": "database" } as Main store',
        'end',
        'Note over A,B: both',
        'autonumber 10 5',
        'title: Login',
        'link A: Docs @ https://example.com',
        'destroy DB',
      ].join('\n')
    );
    expect(d.body).toMatchObject([
      {
        kind: 'box',
        color: 'rgb(1, 2, 3)',
        title: { text: 'Back end' },
        body: [
          {
            kind: 'participant',
            id: 'DB',
            actor: true,
            create: true,
            alias: { text: 'Main store' },
            props: [{ key: 'type', value: 'database' }],
          },
        ],
      },
      {
        kind: 'note',
        placement: 'over',
        ids: ['A', 'B'],
        text: { text: 'both' },
      },
      { kind: 'autonumber', start: 10, step: 5, off: false },
      { kind: 'title', text: { text: 'Login' } },
      { kind: 'link', id: 'A', label: 'Docs', url: 'https://example.com' },
      { kind: 'destroy', id: 'DB' },
    ]);
    expect(d.warnings).toEqual([]);
  });
});

describe('architecture', () => {
  it('reads groups, services, junctions and edges', () => {
    const t = [
      'architecture-beta',
      '  group api(cloud)[API]',
      '  service db(database)[Main DB] in api',
      '  junction j in api',
      '  db:L <-[reads]-> R:j',
      '  db{group}:B --> T:j',
    ].join('\n');
    const r = parseMermaid(t) as ArchitectureDiagram;
    expect(r.type).toBe('architecture');
    expect(r.body).toMatchObject([
      { kind: 'group', id: 'api', icon: 'cloud', title: { text: 'API' } },
      { kind: 'service', id: 'db', icon: 'database', parent: 'api' },
      { kind: 'junction', id: 'j', parent: 'api' },
      {
        kind: 'edge',
        from: { id: 'db', side: 'L', group: false },
        to: { id: 'j', side: 'R' },
        startArrow: true,
        endArrow: true,
        label: { text: 'reads' },
      },
      { kind: 'edge', from: { group: true, side: 'B' }, endArrow: true },
    ]);
    expect(at(t, (r.body[1] as { title: { span: Span } }).title.span)).toBe(
      'Main DB'
    );
  });
});

describe('robustness', () => {
  it('caps the warnings it keeps', () => {
    const r = parseMermaid(`flowchart LR\n${'this is prose\n'.repeat(500)}`);
    expect(r.warnings).toHaveLength(201);
    expect(r.warnings.at(-1)?.code).toBe('too-many-warnings');
  });

  it('keeps junk characters out of ids', () => {
    const r = parseMermaid('flowchart LR\n  a\u0000b --> c\n  � --> d\n');
    expect((r as FlowchartDiagram).body).toEqual([]);
  });

  it('never throws on input that is not a string', () => {
    for (const value of [null, undefined, 1, {}, Symbol('x')]) {
      const r: ParseResult = parseMermaid(value as unknown as string);
      expect(r.type).toBe('none');
    }
  });
});
