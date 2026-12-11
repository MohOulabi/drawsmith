import { describe, expect, it } from 'vitest';

import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
} from '../model/types';
import type { MermaidImported } from './from-mermaid';
import { fromMermaid } from './from-mermaid';
import { expectValidDoc } from './test-helpers';

function read(text: string): MermaidImported {
  const r = fromMermaid(text);
  expectValidDoc(r);
  return r as MermaidImported;
}

function doc(text: string): DiagramDoc {
  return read(text).doc;
}

function node(d: DiagramDoc, id: string): DiagramNode | undefined {
  return d.nodes.find(n => n.id === id);
}

function group(d: DiagramDoc, id: string): DiagramGroup | undefined {
  return d.groups?.find(g => g.id === id);
}

function codes(text: string): string[] {
  return fromMermaid(text).warnings.map(w => w.code);
}

const flow = (body: string): string => `flowchart TD\n  ${body}`;

describe('node shapes', () => {
  it.each([
    ['A[Box]', undefined, 'Box'],
    ['A(Round)', 'round', 'Round'],
    ['A([Stadium])', 'stadium', 'Stadium'],
    ['A{Decision}', 'diamond', 'Decision'],
    ['A[(Database)]', 'cylinder', 'Database'],
    ['A((Circle))', 'circle', 'Circle'],
    ['A[/Parallelogram/]', 'parallelogram', 'Parallelogram'],
    ['A{{Hexagon}}', 'hexagon', 'Hexagon'],
    ['A[[Subroutine]]', 'predefined', 'Subroutine'],
    ['A[/Trapezoid\\]', 'trapezoid', 'Trapezoid'],
    ['A[\\Trapezoid alt/]', 'manualOp', 'Trapezoid alt'],
    ['A>Flag]', 'receiveSignal', 'Flag'],
  ])('%s is a %s', (ref, shape, label) => {
    const r = read(flow(`${ref} --> B`));
    expect(node(r.doc, 'A')).toEqual({
      id: 'A',
      label,
      ...(shape ? { shape } : {}),
    });
    expect(r.warnings).toEqual([]);
  });

  it.each([
    ['A[\\Lean left\\]', 'parallelogram'],
    ['A(((Double)))', 'circle'],
  ])('%s is drawn as the nearest shape, with a note', (ref, shape) => {
    const r = read(flow(ref));
    expect(node(r.doc, 'A')?.shape).toBe(shape);
    expect(r.warnings.map(w => w.code)).toEqual(['approximate-shape']);
  });

  it('labels a bare id with the id and leaves the shape out', () => {
    expect(node(doc(flow('A --> B')), 'A')).toEqual({ id: 'A', label: 'A' });
  });

  it('unwraps quoted labels and keeps what they protect', () => {
    const d = doc(flow('A["Text with ] and --> inside"] --> B'));
    expect(node(d, 'A')?.label).toBe('Text with ] and --> inside');
    expect(d.nodes).toHaveLength(2);
    expect(d.edges).toHaveLength(1);
  });

  it('does not read a link inside a label', () => {
    const d = doc(flow('A[go --> home] --> B'));
    expect(d.nodes.map(n => n.id)).toEqual(['A', 'B']);
    expect(node(d, 'A')?.label).toBe('go --> home');
  });

  it('turns <br/> into a line break', () => {
    expect(node(doc(flow('A[one<br/>two<br>three] --> B')), 'A')?.label).toBe(
      'one\ntwo\nthree'
    );
  });

  it('keeps nested brackets inside a label', () => {
    expect(node(doc(flow('A(Text (nested) more) --> B')), 'A')?.label).toBe(
      'Text (nested) more'
    );
    expect(node(doc(flow('A[list [1] item]')), 'A')?.label).toBe(
      'list [1] item'
    );
  });

  it('lets a later declaration win and never blanks a label', () => {
    const d = doc(flow('A[Named] --> B\n  A --> C\n  A(Renamed)'));
    expect(node(d, 'A')).toEqual({ id: 'A', label: 'Renamed', shape: 'round' });
  });

  it('declares a standalone node', () => {
    const d = doc(flow('A[Lonely]'));
    expect(d.nodes).toHaveLength(1);
    expect(d.edges).toHaveLength(0);
  });

  it('reads id@{ shape, label } as one node', () => {
    const d = doc(
      flow(
        'store@{ shape: cyl, label: "Invoices DB" }\n  q@{ shape: das, label: "Review, then pay" }\n  store --> q'
      )
    );
    expect(d.nodes).toEqual([
      { id: 'store', label: 'Invoices DB', shape: 'cylinder' },
      { id: 'q', label: 'Review, then pay', shape: 'queue' },
    ]);
  });

  it.each([
    ['rect', undefined],
    ['rounded', 'round'],
    ['stadium', 'stadium'],
    ['subproc', 'predefined'],
    ['cyl', 'cylinder'],
    ['circle', 'circle'],
    ['diam', 'diamond'],
    ['hex', 'hexagon'],
    ['lean-r', 'parallelogram'],
    ['trap-b', 'trapezoid'],
    ['trap-t', 'manualOp'],
    ['doc', 'document'],
    ['docs', 'multiDoc'],
    ['das', 'queue'],
    ['delay', 'delay'],
    ['curv-trap', 'display'],
    ['sl-rect', 'manualInput'],
    ['tri', 'triangle'],
    ['flip-tri', 'merge'],
    ['notch-rect', 'card'],
    ['flag', 'tape'],
    ['bow-rect', 'storedData'],
    ['win-pane', 'internalStorage'],
    ['cross-circ', 'summing'],
    ['hourglass', 'hourglass'],
    ['fork', 'bar'],
    ['cloud', 'cloud'],
    ['odd', 'receiveSignal'],
    ['fr-circ', 'final'],
    ['DIAMOND', 'diamond'],
  ])('Mermaid 11 shape %s is %s', (name, shape) => {
    const r = read(flow(`A@{ shape: ${name} }`));
    expect(node(r.doc, 'A')).toEqual({
      id: 'A',
      label: 'A',
      ...(shape ? { shape } : {}),
    });
    expect(r.warnings).toEqual([]);
  });

  it.each([
    ['lean-l', 'parallelogram'],
    ['dbl-circ', 'circle'],
    ['lin-cyl', 'cylinder'],
    ['brace', 'note'],
    ['bolt', undefined],
  ])('Mermaid 11 shape %s is drawn as %s, with a note', (name, shape) => {
    const r = read(flow(`A@{ shape: ${name} }`));
    expect(node(r.doc, 'A')?.shape).toBe(shape);
    expect(r.warnings.map(w => w.code)).toEqual(['approximate-shape']);
  });

  it('reports a shape name Mermaid does not have', () => {
    const r = read(flow('A@{ shape: blob, label: "Zap" }'));
    expect(r.doc.nodes).toEqual([{ id: 'A', label: 'Zap' }]);
    expect(r.warnings.map(w => w.code)).toEqual(['unknown-shape']);
  });

  it('reads an icon node and its size', () => {
    const r = read(
      flow(
        'u@{ icon: "fa:user", form: "circle", label: "User", h: 60, pos: "b" }'
      )
    );
    expect(r.doc.nodes).toEqual([
      { id: 'u', label: 'User', shape: 'circle', icon: 'fa:user', h: 60 },
    ]);
    expect(r.warnings.map(w => w.code)).toEqual(['unsupported-feature']);
  });

  it('reads @{ } inside a chain, with :::class after it', () => {
    const d = doc(
      'flowchart LR\n  A@{ shape: diam, label: "Ok?" }:::warn --> B@{ label: "Done" }\n  classDef warn fill:#fee'
    );
    expect(d.nodes).toEqual([
      { id: 'A', label: 'Ok?', shape: 'diamond', style: { fill: '#fee' } },
      { id: 'B', label: 'Done' },
    ]);
  });
});

describe('links', () => {
  const edge = (link: string): DiagramEdge =>
    doc(flow(`A ${link} B`)).edges[0] as DiagramEdge;

  it.each([
    ['-->', {}],
    ['---', { toHead: 'none' }],
    ['-.->', { dash: true }],
    ['-.-', { toHead: 'none', dash: true }],
    ['==>', { style: { strokeWidth: 3 } }],
    ['===', { toHead: 'none', style: { strokeWidth: 3 } }],
    ['--x', { toHead: 'cross' }],
    ['--o', { toHead: 'dot' }],
    ['<-->', { fromHead: 'solid' }],
    ['x--x', { fromHead: 'cross', toHead: 'cross' }],
    ['o--o', { fromHead: 'dot', toHead: 'dot' }],
    ['<-.->', { fromHead: 'solid', dash: true }],
    ['<==>', { fromHead: 'solid', style: { strokeWidth: 3 } }],
    ['~~~', { toHead: 'none', hidden: true }],
  ])('%s', (link, fields) => {
    expect(edge(link)).toEqual({ id: 'link:0', from: 'A', to: 'B', ...fields });
  });

  it('accepts any link length, noting that it is not kept', () => {
    for (const link of [
      '-->',
      '--->',
      '----->',
      '---',
      '-----',
      '-..->',
      '===>',
    ]) {
      const r = read(flow(`A ${link} B`));
      expect(r.doc.edges, link).toHaveLength(1);
    }
    expect(codes(flow('A ---> B'))).toEqual(['unsupported-feature']);
  });

  it('reads the pipe label form', () => {
    expect(edge('-->|yes|').label).toBe('yes');
    expect(edge('---|open|').label).toBe('open');
    expect(edge('-.->|dotted|')).toMatchObject({ label: 'dotted', dash: true });
    expect(edge('-->|"quoted | pipe"|').label).toBe('quoted | pipe');
  });

  it('reads the inline label form', () => {
    expect(edge('-- text -->')).toMatchObject({ label: 'text' });
    expect(edge('-- text ---')).toMatchObject({
      label: 'text',
      toHead: 'none',
    });
    expect(edge('-. text .->')).toMatchObject({ label: 'text', dash: true });
    expect(edge('== text ==>')).toMatchObject({
      label: 'text',
      style: { strokeWidth: 3 },
    });
    expect(edge('-- "quoted" -->')).toMatchObject({ label: 'quoted' });
  });

  it('never lets an inline label swallow the next link of a chain', () => {
    const d = doc(flow('A -- x --> B --> C'));
    expect(d.nodes.map(n => n.id)).toEqual(['A', 'B', 'C']);
    expect(d.edges.map(e => e.label)).toEqual(['x', undefined]);
  });

  it('does not read ---> as --- and a stray node', () => {
    const d = doc(flow('A ---> B'));
    expect(d.nodes.map(n => n.id)).toEqual(['A', 'B']);
    expect(d.edges[0]?.toHead).toBeUndefined();
  });

  it('keeps nodes named x and o when they are not heads', () => {
    const d = doc(flow('A --> x --> o --> oops'));
    expect(d.nodes.map(n => n.id)).toEqual(['A', 'x', 'o', 'oops']);
    expect(d.edges).toHaveLength(3);
  });

  it('links every consecutive pair of a chain', () => {
    const d = doc(flow('A --> B --> C --> D'));
    expect(d.edges.map(e => `${e.from}${e.to}`)).toEqual(['AB', 'BC', 'CD']);
  });

  it('expands & on both sides, in Mermaid order', () => {
    const d = doc(flow('A & B --> C & D'));
    expect(d.edges.map(e => `${e.id} ${e.from}${e.to}`)).toEqual([
      'link:0 AC',
      'link:1 AD',
      'link:2 BC',
      'link:3 BD',
    ]);
  });

  it('does not split on an & inside a label', () => {
    const d = doc(flow('A[Tom & Jerry] --> B'));
    expect(node(d, 'A')?.label).toBe('Tom & Jerry');
  });

  it('keeps self-loops', () => {
    expect(doc(flow('A --> A')).edges).toEqual([
      { id: 'link:0', from: 'A', to: 'A' },
    ]);
  });

  it('reads links written without spaces', () => {
    const d = doc('graph LR\n  a-->b-.->c==>d---e');
    expect(d.edges.map(e => `${e.from}${e.to}`)).toEqual([
      'ab',
      'bc',
      'cd',
      'de',
    ]);
  });
});

describe('direction', () => {
  it.each([
    ['TD', 'TB'],
    ['TB', 'TB'],
    ['BT', 'BT'],
    ['LR', 'LR'],
    ['RL', 'RL'],
  ])('%s is %s', (mermaid, ours) => {
    expect(doc(`flowchart ${mermaid}\n  A --> B`).direction).toBe(ours);
    expect(doc(`graph ${mermaid}\n  A --> B`).direction).toBe(ours);
  });

  it('leaves the direction out when the header has none', () => {
    expect(doc('flowchart\n  A --> B').direction).toBeUndefined();
  });

  it('reads graph, flowchart and flowchart-elk', () => {
    for (const head of ['graph LR', 'flowchart LR', 'flowchart-elk LR'])
      expect(doc(`${head}\n  A --> B`).direction).toBe('LR');
  });

  it('takes a top-level direction statement when the header has none', () => {
    expect(doc('flowchart\n  direction RL\n  A --> B').direction).toBe('RL');
  });

  it('reads statements on the header line', () => {
    const d = doc('graph LR;A-->B;B-->C');
    expect(d.nodes.map(n => n.id)).toEqual(['A', 'B', 'C']);
    expect(d.direction).toBe('LR');
  });
});

describe('subgraphs', () => {
  it('turns a subgraph into a group with its members', () => {
    const d = doc(flow('subgraph one\n    A --> B\n  end\n  B --> C'));
    expect(d.groups).toEqual([{ id: 'one', label: 'one' }]);
    expect(d.nodes).toEqual([
      { id: 'A', label: 'A', group: 'one' },
      { id: 'B', label: 'B', group: 'one' },
      { id: 'C', label: 'C' },
    ]);
  });

  it('reads id [Title], id["Title"], a quoted title and a spaced title', () => {
    const d = doc(
      flow(
        'subgraph a [The A]\n  end\n  subgraph b["The B"]\n  end\n  subgraph "Quoted C"\n  end\n  subgraph Plain title here\n  end\n  subgraph\n  end'
      )
    );
    expect(d.groups).toEqual([
      { id: 'a', label: 'The A' },
      { id: 'b', label: 'The B' },
      { id: 'subgraph:2', label: 'Quoted C' },
      { id: 'subgraph:3', label: 'Plain title here' },
      { id: 'subgraph:4' },
    ]);
  });

  it('nests groups and puts each node in the subgraph that closes first', () => {
    const d = doc(
      flow(
        'subgraph outer\n    x\n    subgraph inner\n      x\n      y\n    end\n    z\n  end\n  subgraph side\n    z\n  end'
      )
    );
    expect(group(d, 'inner')?.group).toBe('outer');
    expect(node(d, 'x')?.group).toBe('inner');
    expect(node(d, 'y')?.group).toBe('inner');
    expect(node(d, 'z')?.group).toBe('outer');
  });

  it('lets edges end on a subgraph, which is never also a node', () => {
    const d = doc(
      flow('subgraph api\n    a1\n  end\n  user --> api\n  api --> db')
    );
    expect(d.nodes.map(n => n.id)).toEqual(['a1', 'user', 'db']);
    expect(d.edges.map(e => `${e.from}>${e.to}`)).toEqual([
      'user>api',
      'api>db',
    ]);
  });

  it('makes an id a group when a later subgraph opens it', () => {
    const d = doc(flow('A --> B\n  subgraph B\n    C\n  end'));
    expect(d.nodes.map(n => n.id)).toEqual(['A', 'C']);
    expect(d.groups).toEqual([{ id: 'B', label: 'B' }]);
    expect(d.edges[0]).toMatchObject({ from: 'A', to: 'B' });
  });

  it('merges a subgraph opened twice, with a note', () => {
    const r = read(
      flow('subgraph s\n    a\n  end\n  subgraph s [Second]\n    b\n  end')
    );
    expect(r.doc.groups).toEqual([{ id: 's', label: 'Second' }]);
    expect(r.doc.nodes.map(n => n.group)).toEqual(['s', 's']);
    expect(r.warnings.map(w => w.code)).toEqual(['duplicate-id']);
  });

  it('notes that a subgraph direction is not kept', () => {
    expect(codes(flow('subgraph s\n    direction LR\n    a\n  end'))).toEqual([
      'unsupported-feature',
    ]);
  });

  it('warns about an end with no subgraph', () => {
    expect(codes(flow('A --> B\n  end'))).toEqual(['unexpected-end']);
  });
});

describe('styles', () => {
  it('maps stroke to color, fill to fill and color to textColor', () => {
    const d = doc(
      flow('A\n  style A fill:#f9f,stroke:#333,stroke-width:4px,color:#fff')
    );
    expect(node(d, 'A')?.style).toEqual({
      fill: '#f9f',
      color: '#333',
      strokeWidth: 4,
      textColor: '#fff',
    });
  });

  it('reads named, rgb, hsl and four-digit colours as hex', () => {
    const d = doc(
      flow(
        'A\n  B\n  C\n  style A fill:lightblue,stroke:Teal\n  style B fill:rgb(255, 0, 0),stroke:rgba(0,0,255,0.5)\n  style C fill:hsl(120, 100%, 50%),stroke:#f00a'
      )
    );
    expect(node(d, 'A')?.style).toEqual({ fill: '#add8e6', color: '#008080' });
    expect(node(d, 'B')?.style).toEqual({
      fill: '#ff0000',
      color: '#0000ff80',
    });
    expect(node(d, 'C')?.style).toEqual({
      fill: '#00ff00',
      color: '#ff0000aa',
    });
  });

  it('reads fonts, weights and corner radius', () => {
    const d = doc(
      flow(
        "A\n  style A font-size:18px,font-weight:bold,font-family:'IBM Plex Sans',rx:10"
      )
    );
    expect(node(d, 'A')?.style).toEqual({
      fontSize: 18,
      fontWeight: 700,
      font: "'IBM Plex Sans'",
      radius: 10,
    });
  });

  it('draws no outline for stroke:none', () => {
    expect(node(doc(flow('A\n  style A stroke:none')), 'A')?.style).toEqual({
      strokeWidth: 0,
    });
  });

  it('applies classes in order, then style statements, with default first', () => {
    const d = doc(
      flow(
        'A:::hot --> B\n  classDef default fill:#eee,color:#111\n  classDef hot fill:#f00\n  classDef big font-size:20px\n  class A big\n  style A color:#fff'
      )
    );
    expect(node(d, 'A')?.style).toEqual({
      fill: '#f00',
      textColor: '#fff',
      fontSize: 20,
    });
    expect(node(d, 'B')?.style).toEqual({ fill: '#eee', textColor: '#111' });
  });

  it('styles subgraphs as groups, without the default class', () => {
    const d = doc(
      flow(
        'subgraph s\n    a\n  end\n  classDef default fill:#eee\n  classDef zone fill:#def\n  class s zone'
      )
    );
    expect(group(d, 's')?.style).toEqual({ fill: '#def' });
  });

  it('reports what it cannot keep, once per definition', () => {
    const r = read(
      flow(
        'A:::x\n  B:::x\n  classDef x fill:#fff,opacity:0.5,stroke-dasharray:4\n  style A stroke:var(--c),stroke-dasharray:0'
      )
    );
    expect(r.warnings.map(w => [w.code, w.line])).toEqual([
      ['unsupported-style', 4],
      ['invalid-value', 5],
    ]);
    expect(r.warnings[0]?.message).toContain('opacity');
    // A dashed outline is the node's own, and `0` draws it solid.
    expect(node(r.doc, 'B')?.style).toEqual({ fill: '#fff', dash: true });
    expect(node(r.doc, 'A')?.style).toEqual({ fill: '#fff', dash: false });
  });

  it('reports an undefined class and a style for a missing node', () => {
    expect(codes(flow('A:::ghost\n  style Z fill:#000'))).toEqual([
      'unknown-class',
      'unknown-target',
    ]);
  });

  it('styles links by index and by default', () => {
    const d = doc(
      flow(
        'A --> B --> C\n  linkStyle default stroke:#999\n  linkStyle 1 stroke:#f00,stroke-width:2px,color:blue,stroke-dasharray:3 3'
      )
    );
    expect(d.edges.map(e => [e.style, e.dash])).toEqual([
      [{ color: '#999' }, undefined],
      [{ color: '#f00', strokeWidth: 2, textColor: '#0000ff' }, true],
    ]);
  });

  it('reads linkStyle interpolate and edge curves as routing', () => {
    const d = doc(
      flow(
        'A e1@--> B --> C\n  e1@{ curve: linear }\n  linkStyle 1 interpolate stepBefore stroke:#000'
      )
    );
    expect(d.edges.map(e => e.routing)).toEqual(['straight', 'orthogonal']);
  });

  it('reports a linkStyle for a link that does not exist', () => {
    expect(codes(flow('A --> B\n  linkStyle 3 stroke:#000'))).toEqual([
      'unknown-target',
    ]);
  });

  it('ignores fill:none on links, as Mermaid draws nothing for it', () => {
    const r = read(flow('A --> B\n  linkStyle 0 stroke:#000,fill:none'));
    expect(r.warnings).toEqual([]);
  });
});

describe('click', () => {
  it('turns a click link into the node link', () => {
    for (const line of [
      'click A "https://example.com"',
      'click A href "https://example.com"',
      'click A "https://example.com" _self',
    ])
      expect(node(doc(flow(`A\n  ${line}`)), 'A')?.link, line).toBe(
        'https://example.com'
      );
  });

  it('notes the tooltip and target it cannot keep', () => {
    const r = read(
      flow('A\n  click A "https://example.com" "Open docs" _blank')
    );
    expect(node(r.doc, 'A')?.link).toBe('https://example.com');
    expect(r.warnings.map(w => w.code)).toEqual(['unsupported-feature']);
    expect(r.warnings[0]?.message).toBe(
      'The click\'s tooltip and "_blank" target are not kept.'
    );
    expect(
      read(flow('A\n  click A "https://example.com" "Open docs"')).warnings[0]
        ?.message
    ).toBe("The click's tooltip is not kept.");
  });

  it('refuses a javascript: link', () => {
    const r = read(flow('A\n  click A "javascript:alert(1)"'));
    expect(node(r.doc, 'A')?.link).toBeUndefined();
    expect(r.warnings.map(w => w.code)).toEqual(['unsafe-link']);
  });

  it('reports callbacks, which the document cannot hold', () => {
    for (const line of ['click A callback', 'click A call notify("x")'])
      expect(codes(flow(`A\n  ${line}`)), line).toEqual([
        'unsupported-feature',
      ]);
  });
});

describe('ids', () => {
  it('keeps edge ids and mints the others by link index', () => {
    const d = doc(
      'flowchart LR\n  browser[Browser] e1@--> cdn[Fastly] e2@-.-> api\n  api --> db'
    );
    expect(d.edges.map(e => [e.id, e.from, e.to])).toEqual([
      ['e1', 'browser', 'cdn'],
      ['e2', 'cdn', 'api'],
      ['link:2', 'api', 'db'],
    ]);
  });

  it('reads edge property lines only for edge ids seen before', () => {
    const r = read(
      'flowchart LR\n  A e1@--> B\n  e1@{ animate: true }\n  e9@{ shape: rect }'
    );
    expect(r.doc.nodes.map(n => n.id)).toEqual(['A', 'B', 'e9']);
    expect(r.warnings.map(w => w.code)).toEqual(['unsupported-feature']);
  });

  it('gives an edge a minted id when its own is taken', () => {
    const r = read(flow('A e1@--> B\n  B e1@--> C\n  C A@--> D'));
    expect(r.doc.edges.map(e => e.id)).toEqual(['e1', 'link:1', 'link:2']);
    expect(r.warnings.map(w => w.code)).toEqual(['renamed-id', 'renamed-id']);
  });

  it('shortens ids longer than the document allows, stably', () => {
    const long = 'n'.repeat(300);
    const a = read(flow(`${long} --> B`));
    const b = read(flow(`${long} --> B\n  B --> C`));
    const id = a.doc.nodes[0]?.id as string;
    expect(id.length).toBeLessThanOrEqual(256);
    expect(b.doc.nodes[0]?.id).toBe(id);
    expect(a.doc.edges[0]?.from).toBe(id);
    expect(a.warnings.map(w => w.code)).toEqual(['renamed-id']);
  });

  it('gives the same ids for the same text', () => {
    const text = flow('A & B --> C\n  subgraph Some title\n    D\n  end');
    expect(doc(text)).toEqual(doc(text));
  });
});

describe('labels', () => {
  it('decodes entity codes, Mermaid and HTML style', () => {
    const d = doc(flow('A["say #quot;hi#quot; #35;1 #9829; &amp; &lt;b&gt;"]'));
    expect(node(d, 'A')?.label).toBe('say "hi" #1 ♥ & <b>');
  });

  it('does not split statements on the ; of an entity code', () => {
    const d = doc(flow('A -->|#quot;yes#quot;| B'));
    expect(d.edges[0]?.label).toBe('"yes"');
  });

  it('keeps an unknown entity code as text, with a note', () => {
    const r = read(flow('A["#bogus; code"]'));
    expect(node(r.doc, 'A')?.label).toBe('#bogus; code');
    expect(r.warnings.map(w => w.code)).toEqual(['unknown-entity']);
  });

  it('reads Markdown and HTML formatting as runs, with no note', () => {
    const r = read(
      flow(
        'A["`**Bold** and _italic_ and snake_case`"] --> B["<b>strong</b> text"]'
      )
    );
    expect(r.doc.nodes.map(n => n.label)).toEqual([
      'Bold and italic and snake_case',
      'strong text',
    ]);
    expect(r.doc.nodes[0]?.labelRuns).toEqual([
      { text: 'Bold', fontWeight: 700 },
      { text: ' and ' },
      { text: 'italic', italic: true },
      { text: ' and snake_case' },
    ]);
    expect(r.warnings.map(w => w.code)).toEqual([]);
  });

  it('reads a quoted label over several lines, without its indent', () => {
    const d = doc(flow('A["first\n     second"] --> B'));
    expect(node(d, 'A')?.label).toBe('first\nsecond');
  });

  it('cuts a label longer than the document allows', () => {
    const r = read(flow(`A["${'x'.repeat(12_000)}"]`));
    expect(node(r.doc, 'A')?.label).toHaveLength(10_000);
    expect(r.warnings.map(w => w.code)).toEqual(['truncated']);
  });
});

describe('text around the diagram', () => {
  it('reads a fence, front matter, a directive and comments', () => {
    const r = read(
      [
        '```mermaid',
        '---',
        'title: My flow',
        '---',
        '%%{init: {"theme":"dark"}}%%',
        'flowchart LR',
        '  %% a comment; with a semicolon',
        '  A --> B',
        '```',
      ].join('\n')
    );
    expect(r.doc.direction).toBe('LR');
    expect(r.doc.nodes.map(n => n.id)).toEqual(['A', 'B']);
    expect(r.warnings.map(w => w.code)).toEqual([
      'ignored-config',
      'ignored-config',
    ]);
  });

  it('reads a diagram in an unlabelled fence', () => {
    const r = read('Here you go:\n```\ngraph TD\n  A --> B\n```\nDone.');
    expect(r.doc.nodes).toHaveLength(2);
    expect(r.warnings.map(w => [w.code, w.severity])).toEqual([
      ['text-outside-diagram', 'info'],
      ['text-outside-diagram', 'info'],
    ]);
  });

  it('splits statements on semicolons, but not inside labels', () => {
    const d = doc('graph LR\n  A[a;b] --> B; B --> C;');
    expect(node(d, 'A')?.label).toBe('a;b');
    expect(d.edges).toHaveLength(2);
  });

  it('reads a statement with a comment after it', () => {
    const r = read(flow('A --> B %% the happy path\n  B --> C;%% done'));
    expect(r.doc.edges).toHaveLength(2);
    expect(r.warnings).toEqual([]);
  });

  it('points warnings at the line and column of the problem', () => {
    const w = fromMermaid(
      'flowchart LR\n  A --> B\n  this is prose\n'
    ).warnings;
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({
      code: 'invalid-line',
      line: 3,
      column: 3,
      endLine: 3,
      endColumn: 16,
    });
  });

  it('notes accessibility text it cannot keep', () => {
    expect(
      codes(flow('accTitle: Orders\n  accDescr {\n    Many lines\n  }\n  A'))
    ).toEqual(['unsupported-feature', 'unsupported-feature']);
  });
});

describe('outcomes', () => {
  it('reports empty input', () => {
    for (const text of ['', '   ', '\n\n'])
      expect(fromMermaid(text)).toMatchObject({
        status: 'empty',
        reason: 'empty',
      });
  });

  it('reports text that is not Mermaid', () => {
    for (const text of [
      'Hello there',
      '{"nodes":[]}',
      'Graph of the system: see below',
    ])
      expect(fromMermaid(text), text).toMatchObject({
        status: 'empty',
        reason: 'not-mermaid',
      });
  });

  it.each([
    ['gantt\n  title Plan', 'gantt'],
    ['pie title Pets\n  "Dogs" : 3', 'pie'],
    ['gitGraph\n  commit', 'gitGraph'],
    ['xychart-beta\n  x-axis [a]', 'xychart'],
  ])('names the type of %j', (text, type) => {
    expect(fromMermaid(text)).toMatchObject({ status: 'unsupported', type });
  });

  it('reads a header after prose, with a warning for the prose', () => {
    const r = read('Here is the chart\nflowchart LR\n  A --> B');
    expect(r.warnings.map(w => [w.code, w.severity])).toEqual([
      ['text-outside-diagram', 'warning'],
    ]);
  });

  it('never throws, whatever the input', () => {
    const junk = [
      'flowchart',
      'flowchart TD\n',
      'flowchart TD\n  -->',
      'flowchart TD\n  A -->',
      'flowchart TD\n  --> B',
      'flowchart TD\n  A[',
      'flowchart TD\n  A[[[[[',
      'flowchart TD\n  A]]]]',
      'flowchart TD\n  ((((',
      'flowchart TD\n  A --> B --> ',
      'flowchart TD\n  & & &',
      'flowchart TD\n  |||||',
      'flowchart TD\n  A["unclosed',
      'flowchart TD\n  A -.-.-.-.- B',
      'flowchart TD\n  ==========',
      'flowchart TD\n  A@{',
      'flowchart TD\n  subgraph',
      'flowchart TD\n  click',
      'flowchart TD\n  linkStyle',
      'flowchart TD\n  classDef',
      'flowchart TD\n  style A',
      '%%%%%%',
      '```mermaid\n```',
      '---\n---\n',
      '---\n',
      '%%{init',
      'architecture-beta\n  service',
      'architecture-beta\n  a:L -- R:b',
      'flowchart TD\n  A --> B'.repeat(200),
    ];
    for (const text of junk) {
      for (const streaming of [false, true]) {
        const r = fromMermaid(text, { streaming });
        if (r.status === 'ok') expectValidDoc(r);
        expect(Array.isArray(r.warnings), text).toBe(true);
      }
    }
  });

  it('treats input that is not a string as empty', () => {
    for (const value of [null, undefined, 42, {}, []])
      expect(fromMermaid(value as unknown as string).status).toBe('empty');
  });
});
