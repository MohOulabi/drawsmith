import { describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../../model/types';
import type { ShapeDefinition } from '../../shapes/types';
import { fromMermaid } from '../from-mermaid';
import { expectValidDoc, mermaidFiles } from '../test-helpers';
import { toMermaid } from './to-mermaid';

const write = (doc: DiagramDoc) => toMermaid(doc, { type: 'requirement' });
const codes = (r: { warnings: { code: string }[] }): string[] =>
  r.warnings.map(w => w.code);

/** What a round trip may change in a corpus file, each something Mermaid
 *  cannot say that the writer warns of. */
const ALLOWED: Record<string, unknown[]> = {
  'mermaid/requirement/model-reply.mmd': [
    // "mitigates" is no verb Mermaid has: written as traces.
    { id: 'link:4', label: '«traces»' },
  ],
};

describe('a requirement diagram, written out and read back', () => {
  const files = mermaidFiles('requirement');

  it('has files to check', () => {
    expect(files.length).toBeGreaterThanOrEqual(3);
  });

  it.each(files)('%s gives the same document', (path, text) => {
    const first = expectValidDoc(fromMermaid(text));
    const written = write(first);
    expect(written.type).toBe('requirement');
    const again = fromMermaid(written.text);
    const second = expectValidDoc(again);
    const changed = second.edges
      .filter((e, i) => JSON.stringify(e) !== JSON.stringify(first.edges[i]))
      .map(e => ({ id: e.id, label: e.label }));
    expect(changed).toEqual(ALLOWED[path] ?? []);
    expect(second.nodes).toEqual(first.nodes);
    expect(second.direction).toEqual(first.direction);
    for (const code of [
      'invalid-line',
      'foreign-syntax',
      'unclosed-block',
      'unexpected-end',
    ])
      expect(codes(again)).not.toContain(code);
    if (!ALLOWED[path])
      expect(written.warnings.filter(w => w.code !== 'dropped')).toEqual([]);
    expect(write(second).text).toBe(
      write(first).text.replace('mitigates', 'traces')
    );
  });

  it.each(files)('%s keeps a host shape through its class', (_, text) => {
    const first = expectValidDoc(fromMermaid(text));
    const shapes: ShapeDefinition[] = [
      {
        name: 'custom:test/card',
        size: { w: 80, h: 40 },
        outline: (w, h) => `M0 0H${w}V${h}H0Z`,
      },
    ];
    const hosted: DiagramDoc = {
      ...first,
      nodes: first.nodes.map(n => ({ ...n, shape: 'custom:test/card' })),
    };
    const written = toMermaid(hosted, { type: 'requirement', shapes });
    expect(codes(written)).toContain('stand-in');
    const again = expectValidDoc(fromMermaid(written.text));
    expect(again.nodes.map(n => n.shape)).toEqual(
      hosted.nodes.map(() => 'custom:test/card')
    );
  });
});

describe('writing a requirement diagram', () => {
  const doc = (d: Partial<DiagramDoc>): DiagramDoc => ({
    version: 1,
    kind: 'free',
    nodes: [],
    edges: [],
    ...d,
  });

  it('writes kinds from stereotypes, fields from rows and verbs from labels', () => {
    const r = write(
      doc({
        nodes: [
          {
            id: 'speed',
            label: 'speed',
            stereotype: 'Performance Requirement',
            compartments: [
              ['Id: 2', 'Text: Under 1 s', 'Risk: Low', 'Verification: Test'],
            ],
          },
          {
            id: 'svc',
            label: 'svc',
            stereotype: 'Element',
            compartments: [['Type: service', 'Doc Ref: docs/svc.md']],
          },
        ],
        edges: [
          {
            id: 'link:0',
            from: 'svc',
            to: 'speed',
            label: '«satisfies»',
            toHead: 'open',
            dash: true,
          },
        ],
      })
    );
    expect(r.text).toBe(
      [
        'requirementDiagram',
        '  performanceRequirement speed {',
        '    id: 2',
        '    text: "Under 1 s"',
        '    risk: low',
        '    verifymethod: test',
        '  }',
        '  element svc {',
        '    type: service',
        '    docref: docs/svc.md',
        '  }',
        '  svc - satisfies -> speed',
        '',
      ].join('\n')
    );
    expect(r.warnings).toEqual([]);
  });

  it('writes a line with no verb Mermaid has as traces, with a warning', () => {
    const r = write(
      doc({
        nodes: [
          { id: 'a', label: 'a', stereotype: 'Requirement' },
          { id: 'b', label: 'b', stereotype: 'Element' },
        ],
        edges: [{ id: 'link:0', from: 'b', to: 'a' }],
      })
    );
    expect(r.text).toContain('  b - traces -> a\n');
    expect(r.warnings.map(w => [w.code, w.id])).toContainEqual([
      'approximate',
      'link:0',
    ]);
  });

  it('chooses a kind for a box with no stereotype, with a warning', () => {
    const r = write(
      doc({
        nodes: [
          { id: 'a', label: 'a', compartments: [['Id: 1']] },
          { id: 'b', label: 'b' },
        ],
      })
    );
    expect(r.text).toContain('  requirement a {\n');
    expect(r.text).toContain('  element b {\n');
    expect(codes(r).filter(c => c === 'approximate')).toHaveLength(2);
  });

  it('quotes names and text Mermaid would read otherwise', () => {
    const r = write(
      doc({
        nodes: [
          {
            id: 'load test',
            label: 'load test',
            stereotype: 'Requirement',
            compartments: [
              ['Text: keep *this* and snake_case', 'owner: ops team'],
            ],
          },
          { id: 'element', label: 'element', stereotype: 'Element' },
          { id: 'say "hi"', label: 'say "hi"', stereotype: 'Element' },
        ],
      })
    );
    expect(r.text).toContain('  requirement "load test" {\n');
    expect(r.text).toContain('    text: "keep #42;this#42; and snake_case"\n');
    expect(r.text).toContain('    owner: "ops team"\n');
    expect(r.text).toContain('  element "element" {\n');
    expect(r.text).toContain('  element say_hi {\n');
    expect(codes(r)).toContain('renamed-id');
    const again = expectValidDoc(fromMermaid(r.text));
    expect(again.nodes[0]?.compartments).toEqual([
      ['Text: keep *this* and snake_case', 'owner: ops team'],
    ]);
  });

  it('says what it leaves out', () => {
    const r = write(
      doc({
        nodes: [
          { id: 'a', label: 'Shown', stereotype: 'Requirement', x: 4, y: 4 },
          { id: 'b', label: 'b', stereotype: 'Element' },
        ],
        edges: [
          { id: 'e', from: 'a', to: 'b', label: '«copies»', toHead: 'solid' },
        ],
        groups: [{ id: 'g', label: 'Group' }],
      })
    );
    expect(codes(r)).toEqual(
      expect.arrayContaining(['dropped', 'not-reimported', 'approximate'])
    );
  });
});
