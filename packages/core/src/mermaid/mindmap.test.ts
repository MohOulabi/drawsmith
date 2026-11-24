import { describe, expect, it } from 'vitest';

import type { MindmapDiagram } from '../mermaid-parser';
import type { MermaidImported } from './from-mermaid';
import { fromMermaid } from './from-mermaid';
import { expectValidDoc } from './test-helpers';

function read(body: string, streaming = false): MermaidImported {
  const r = fromMermaid(`mindmap\n${body}`, { streaming });
  expectValidDoc(r);
  return r as MermaidImported;
}

const codes = (r: MermaidImported): string[] => r.warnings.map(w => w.code);

/** Each edge as `from > to`. */
const links = (r: MermaidImported): string[] =>
  r.doc.edges.map(e => `${e.from} > ${e.to}`);

describe('mind maps', () => {
  it('turns indented lines into nodes and parent to child edges', () => {
    const r = read(
      ['  root((Launch))', '    Product', '      Docs', '    Marketing'].join(
        '\n'
      )
    );
    expect(r.type).toBe('mindmap');
    expect(r.doc).toEqual({
      version: 1,
      notation: { name: 'mermaid', type: 'mindmap' },
      kind: 'mindmap',
      nodes: [
        { id: 'root', label: 'Launch', shape: 'circle' },
        { id: 'node:1', label: 'Product' },
        { id: 'node:2', label: 'Docs' },
        { id: 'node:3', label: 'Marketing' },
      ],
      edges: [
        { id: 'link:0', from: 'root', to: 'node:1', toHead: 'none' },
        { id: 'link:1', from: 'node:1', to: 'node:2', toHead: 'none' },
        { id: 'link:2', from: 'root', to: 'node:3', toHead: 'none' },
      ],
    });
    expect(r.warnings).toEqual([]);
  });

  it('reads every shape, with or without an id', () => {
    const r = read(
      [
        'Root',
        '  a[Square]',
        '  (Rounded)',
        '  c((Circle))',
        '  d))Bang((',
        '  )Cloud(',
        '  f{{Hexagon}}',
      ].join('\n')
    );
    expect(r.doc.nodes.map(n => [n.id, n.label, n.shape])).toEqual([
      ['node:0', 'Root', undefined],
      ['a', 'Square', 'rect'],
      ['node:2', 'Rounded', 'round'],
      ['c', 'Circle', 'circle'],
      ['d', 'Bang', 'callout'],
      ['node:5', 'Cloud', 'cloud'],
      ['f', 'Hexagon', 'hexagon'],
    ]);
    expect(codes(r)).toEqual(['approximate-shape']);
  });

  it('keeps the first of two nodes with one id and renames the second', () => {
    const r = read('root\n  a[One]\n  a[Two]');
    expect(r.doc.nodes.map(n => n.id)).toEqual(['node:0', 'a', 'node:2']);
    expect(r.warnings).toMatchObject([
      { code: 'renamed-id', severity: 'info', line: 4 },
    ]);
  });

  it('wraps an id that holds a colon, so no made-up id can equal it', () => {
    const r = read('node:1[Root]\n  link:0[Child]');
    expect(r.doc.nodes.map(n => n.id)).toEqual(['"node:1"', '"link:0"']);
    expect(links(r)).toEqual(['"node:1" > "link:0"']);
  });

  it('nests each node under the nearest node before it indented less', () => {
    const r = read(
      [
        'root',
        '      deep',
        '    shallower',
        '        under shallower',
        '      between',
        '  first level',
      ].join('\n')
    );
    expect(r.doc.nodes.map(n => n.label)).toEqual([
      'root',
      'deep',
      'shallower',
      'under shallower',
      'between',
      'first level',
    ]);
    expect(links(r)).toEqual([
      'node:0 > node:1',
      'node:0 > node:2',
      'node:2 > node:3',
      'node:2 > node:4',
      'node:0 > node:5',
    ]);
  });

  it('reads tabs as reaching the next multiple of four columns', () => {
    const tabs = read('root\n\tA\n\t\tB\n\tC');
    expect(links(tabs)).toEqual([
      'node:0 > node:1',
      'node:1 > node:2',
      'node:0 > node:3',
    ]);
    expect(tabs.warnings).toEqual([]);
    // Two spaces then a tab reach column 4, the same as one tab.
    const mixed = read('root\n\tA\n  \tB\n\t  C');
    expect(links(mixed)).toEqual([
      'node:0 > node:1',
      'node:0 > node:2',
      'node:2 > node:3',
    ]);
    expect(mixed.warnings).toMatchObject([
      { code: 'mixed-indentation', severity: 'info', line: 4 },
    ]);
  });

  it('reads a second root as a tree of its own, with a warning', () => {
    const r = read('  first\n    child\n  second\n    other');
    expect(links(r)).toEqual(['node:0 > node:1', 'node:2 > node:3']);
    expect(r.warnings).toMatchObject([
      { code: 'second-root', severity: 'warning', line: 4 },
    ]);
  });

  it('draws Font Awesome icons with the built-in icon they match', () => {
    const r = read(
      [
        'root',
        '  Risks',
        '  ::icon(fa fa-triangle-exclamation)',
        '  Servers',
        '    ::icon(fa-solid fa-server)',
        '  Reading',
        '  ::icon(fa fa-book)',
        '  Lambda',
        '  ::icon(logos:aws-lambda)',
        '  Material',
        '  ::icon(mdi mdi-skull)',
      ].join('\n')
    );
    expect(r.doc.nodes.map(n => n.icon)).toEqual([
      undefined,
      'warning',
      'server',
      undefined,
      'logos:aws-lambda',
      undefined,
    ]);
    expect(r.warnings.map(w => [w.code, w.severity, w.line])).toEqual([
      ['unsupported-feature', 'info', 4],
      ['unsupported-feature', 'info', 6],
      ['unsupported-feature', 'warning', 8],
      ['unsupported-feature', 'warning', 12],
    ]);
  });

  it('says once that classes are not kept', () => {
    const r = read('root\n  A\n  :::urgent large\n  B\n  :::done');
    expect(r.doc.nodes.every(n => n.style === undefined)).toBe(true);
    expect(r.warnings).toMatchObject([
      { code: 'unsupported-feature', severity: 'info', line: 4 },
    ]);
    const tree = r.tree as MindmapDiagram;
    expect(
      tree.body.flatMap(s => (s.kind === 'class' ? [[s.node, s.names]] : []))
    ).toEqual([
      [1, ['urgent', 'large']],
      [2, ['done']],
    ]);
  });

  it('skips an icon or class with no node before it', () => {
    const r = read('::icon(fa fa-book)\nroot');
    expect(r.doc.nodes).toHaveLength(1);
    expect(codes(r)).toEqual(['invalid-line']);
  });

  it('reads quoted and Markdown labels, line breaks and entity codes', () => {
    const r = read(
      [
        'root["Plan #amp; budget"]',
        '  a["`**Bold** and _italic_`"]',
        '  b(First<br/>second)',
        '  c["`A label',
        '    over two lines`"]',
        '  d[After]',
      ].join('\n')
    );
    expect(r.doc.nodes.map(n => n.label)).toEqual([
      'Plan & budget',
      'Bold and italic',
      'First\nsecond',
      'A label\nover two lines',
      'After',
    ]);
    expect(links(r)).toEqual(['root > a', 'root > b', 'root > c', 'root > d']);
    expect(codes(r)).toEqual(['formatting-dropped']);
  });

  it('closes an unclosed shape at the end of its line', () => {
    const r = read('root\n  a[Never closed\n  b(Closed) and then some');
    expect(r.doc.nodes.map(n => n.label)).toEqual([
      'root',
      'Never closed',
      'Closed',
    ]);
    expect(codes(r)).toEqual(['unclosed-bracket', 'invalid-line']);
  });

  it('skips a quoted label that never closes', () => {
    const r = read('root\n  a["Never closed\n  b');
    expect(r.doc.nodes.map(n => n.label)).toEqual(['root', 'b']);
    expect(codes(r)).toEqual(['unterminated-string']);
  });

  it('reads a mind map in a chat reply', () => {
    const r = fromMermaid(
      'Here it is:\n\n```mermaid\nmindmap\n  root\n    A\n```\n\nEnjoy.'
    );
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(r.doc.nodes.map(n => n.label)).toEqual(['root', 'A']);
    expect(r.warnings.every(w => w.code === 'text-outside-diagram')).toBe(true);
  });

  it('holds back an unfinished line and an open label while streaming', () => {
    expect(read('root\n  A\n  B', true).doc.nodes).toHaveLength(2);
    const open = read('root\n  a["`one\n  two', true);
    expect(open.doc.nodes).toHaveLength(1);
    expect(open.warnings).toEqual([]);
    const done = read('root\n  a["`one\n  two`"]\n', true);
    expect(done.doc.nodes.map(n => n.label)).toEqual(['root', 'one\ntwo']);
  });

  it('keeps comments, directives and front matter out of the map', () => {
    const r = fromMermaid(
      '---\ntitle: Plan\n---\n%%{init: {"theme": "dark"}}%%\nmindmap\n  root\n  %% a comment\n    A'
    );
    expect(r.status).toBe('ok');
    if (r.status !== 'ok') return;
    expect(r.doc.nodes.map(n => n.label)).toEqual(['root', 'A']);
    expect(r.warnings.map(w => w.code)).toEqual([
      'ignored-config',
      'ignored-config',
    ]);
  });

  it('keeps every span in the source', () => {
    const text = 'mindmap\n  root((Hi))\n    child';
    const r = fromMermaid(text);
    const tree = r.status === 'ok' ? (r.tree as MindmapDiagram) : undefined;
    const nodes = tree?.body.filter(s => s.kind === 'node') ?? [];
    expect(nodes.map(n => text.slice(n.span.start, n.span.end))).toEqual([
      'root((Hi))',
      'child',
    ]);
    expect(nodes.map(n => [n.span.line, n.span.column])).toEqual([
      [2, 3],
      [3, 5],
    ]);
  });
});
