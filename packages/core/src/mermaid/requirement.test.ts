import { describe, expect, it } from 'vitest';

import type { RequirementDiagram } from '../mermaid-parser';
import type { DiagramNode } from '../model/types';
import type { MermaidImported } from './from-mermaid';
import { fromMermaid } from './from-mermaid';
import { expectValidDoc } from './test-helpers';

function read(body: string, streaming = false): MermaidImported {
  const r = fromMermaid(`requirementDiagram\n${body}`, { streaming });
  expectValidDoc(r);
  return r as MermaidImported;
}

function node(r: MermaidImported, id: string): DiagramNode | undefined {
  return r.doc.nodes.find(n => n.id === id);
}

const codes = (r: MermaidImported): string[] => r.warnings.map(w => w.code);

describe('requirement diagrams', () => {
  it('turns blocks into boxes and relations into labelled edges', () => {
    const r = read(
      [
        '  requirement test_req {',
        '    id: 1',
        '    text: the test text.',
        '    risk: high',
        '    verifymethod: test',
        '  }',
        '  element test_entity {',
        '    type: simulation',
        '    docref: reqs/test_entity',
        '  }',
        '  test_entity - satisfies -> test_req',
      ].join('\n')
    );
    expect(r.type).toBe('requirement');
    expect(r.doc).toEqual({
      version: 1,
      notation: { name: 'mermaid', type: 'requirement' },
      kind: 'free',
      nodes: [
        {
          id: 'test_req',
          label: 'test_req',
          stereotype: 'Requirement',
          compartments: [
            [
              'Id: 1',
              'Text: the test text.',
              'Risk: High',
              'Verification: Test',
            ],
          ],
        },
        {
          id: 'test_entity',
          label: 'test_entity',
          stereotype: 'Element',
          compartments: [['Type: simulation', 'Doc Ref: reqs/test_entity']],
        },
      ],
      edges: [
        {
          id: 'link:0',
          from: 'test_entity',
          to: 'test_req',
          label: '«satisfies»',
          toHead: 'open',
          dash: true,
        },
      ],
    });
    expect(r.warnings).toEqual([]);
  });

  it('names every kind as Mermaid draws it', () => {
    const kinds = [
      ['requirement', 'Requirement'],
      ['functionalRequirement', 'Functional Requirement'],
      ['interfaceRequirement', 'Interface Requirement'],
      ['performanceRequirement', 'Performance Requirement'],
      ['physicalRequirement', 'Physical Requirement'],
      ['designConstraint', 'Design Constraint'],
      ['element', 'Element'],
    ];
    const r = read(kinds.map(([k], i) => `${k} n${i} {\n}`).join('\n'));
    expect(r.doc.nodes.map(n => n.stereotype)).toEqual(kinds.map(k => k[1]));
  });

  it('reads a reversed relation as the same edge the other way', () => {
    const a = read('requirement a {\n}\nelement b {\n}\nb - copies -> a');
    const b = read('requirement a {\n}\nelement b {\n}\na <- copies - b');
    expect(b.doc).toEqual(a.doc);
    const tree = b.tree as RequirementDiagram;
    expect(tree.body.find(s => s.kind === 'relation')).toMatchObject({
      from: 'b',
      to: 'a',
      reversed: true,
    });
  });

  it('draws contains with a circle at the container, saying so once', () => {
    const r = read(
      'requirement a {\n}\nrequirement b {\n}\nrequirement c {\n}\na - contains -> b\na - contains -> c'
    );
    expect(r.doc.edges[0]).toEqual({
      id: 'link:0',
      from: 'a',
      to: 'b',
      label: '«contains»',
      fromHead: 'circle',
      toHead: 'none',
    });
    expect(codes(r).filter(c => c === 'approximate-head')).toHaveLength(1);
  });

  it('makes an endpoint never declared an element, with a warning', () => {
    const r = read('requirement a {\n}\nsuite - verifies -> a');
    expect(node(r, 'suite')).toEqual({
      id: 'suite',
      label: 'suite',
      stereotype: 'Element',
    });
    const w = r.warnings.find(x => x.code === 'unknown-target');
    expect(w).toMatchObject({ line: 4, column: 1 });
  });

  it('keeps an unknown field as a row, after the known ones', () => {
    const r = read('requirement a {\n  owner: ops\n  id: 7\n}');
    expect(node(r, 'a')?.compartments).toEqual([['Id: 7', 'owner: ops']]);
    expect(r.warnings.find(w => w.code === 'unknown-field')).toMatchObject({
      line: 3,
      column: 3,
    });
  });

  it('keeps a value Mermaid does not allow as written, with a warning', () => {
    const r = read('requirement a {\n  risk: severe\n  verifymethod: TEST\n}');
    expect(node(r, 'a')?.compartments).toEqual([
      ['Risk: severe', 'Verification: Test'],
    ]);
    expect(codes(r)).toEqual(['invalid-value']);
  });

  it('keeps an unknown verb as the label, with a warning', () => {
    const r = read('element a {\n}\nelement b {\n}\na - mitigates -> b');
    expect(r.doc.edges[0]?.label).toBe('«mitigates»');
    expect(codes(r)).toEqual(['invalid-value']);
  });

  it('reads Markdown in a quoted value as plain text, with a warning', () => {
    const r = read('requirement a {\n  text: "It *must* be **fast**."\n}');
    expect(node(r, 'a')?.compartments).toEqual([['Text: It must be fast.']]);
    expect(codes(r)).toEqual(['formatting-dropped']);
  });

  it('reads quoted names, wrapping one that holds a colon', () => {
    const r = read(
      'element "load test" {\n}\nelement "a:b" {\n}\n"load test" - traces -> "a:b"'
    );
    expect(r.doc.nodes.map(n => [n.id, n.label])).toEqual([
      ['load test', 'load test'],
      ['"a:b"', 'a:b'],
    ]);
    expect(r.doc.edges[0]).toMatchObject({ from: 'load test', to: '"a:b"' });
  });

  it('styles through classDef, class, ::: and style, and reads direction', () => {
    const r = read(
      [
        'direction LR',
        'requirement a:::hot {',
        '}',
        'element b {',
        '}',
        'b:::cool',
        'classDef hot fill:#fee2e2',
        'classDef cool stroke:#2563eb',
        'class a cool',
        'style b color:#065f46',
      ].join('\n')
    );
    expect(r.doc.direction).toBe('LR');
    expect(node(r, 'a')?.style).toEqual({ fill: '#fee2e2', color: '#2563eb' });
    expect(node(r, 'b')?.style).toEqual({
      color: '#2563eb',
      textColor: '#065f46',
    });
    expect(r.warnings).toEqual([]);
  });

  it('closes a block left open before the next statement', () => {
    const r = read('requirement a {\n  id: 1\nelement b {\n}\nb - traces -> a');
    expect(r.doc.nodes).toHaveLength(2);
    expect(node(r, 'a')?.compartments).toEqual([['Id: 1']]);
    expect(codes(r)).toEqual(['unclosed-block']);
  });

  it('reads a field on the block line and a block closed on it', () => {
    const r = read('requirement a { id: 1 }\nelement b {}');
    expect(node(r, 'a')?.compartments).toEqual([['Id: 1']]);
    expect(node(r, 'b')).toEqual({
      id: 'b',
      label: 'b',
      stereotype: 'Element',
    });
    expect(r.warnings).toEqual([]);
  });

  it('merges a block declared twice, with a warning', () => {
    const r = read('requirement a {\n  id: 1\n}\nelement a {\n  type: x\n}');
    expect(r.doc.nodes).toHaveLength(1);
    expect(node(r, 'a')?.stereotype).toBe('Requirement');
    expect(codes(r)).toContain('duplicate-id');
  });

  it('skips a line that is not a statement, with a warning', () => {
    const r = read('requirement a {\n}\nthis is not one');
    expect(codes(r)).toEqual(['invalid-line']);
  });

  it('holds back a block still open while streaming', () => {
    const r = read('requirement a {\n}\nrequirement b {\n  id: 1\n', true);
    expect(r.doc.nodes.map(n => n.id)).toEqual(['a']);
    expect(r.warnings).toEqual([]);
    const done = read('requirement a {\n}\nrequirement b {\n  id: 1\n');
    expect(done.doc.nodes.map(n => n.id)).toEqual(['a', 'b']);
    expect(codes(done)).toEqual(['unclosed-block']);
  });
});
