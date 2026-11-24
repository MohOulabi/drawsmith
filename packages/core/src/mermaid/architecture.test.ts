import { describe, expect, it } from 'vitest';

import type { MermaidImported } from './from-mermaid';
import { fromMermaid } from './from-mermaid';
import { expectValidDoc } from './test-helpers';

function read(body: string): MermaidImported {
  const r = fromMermaid(`architecture-beta\n${body}`);
  expectValidDoc(r);
  return r as MermaidImported;
}

describe('architecture diagrams', () => {
  it('maps groups, services, junctions and edges with ports', () => {
    const r = read(
      [
        '  group api(cloud)[API]',
        '  group inner[Inner] in api',
        '  service fn(server)[Lambda] in inner',
        '  service db(database)[DynamoDB]',
        '  junction j in api',
        '  fn:R --> L:db',
        '  db:B <-- T:j',
        '  j:L -[calls]- R:fn',
        '  fn{group}:T <--> B:db',
      ].join('\n')
    );
    expect(r.type).toBe('architecture');
    expect(r.doc).toEqual({
      version: 1,
      notation: { name: 'mermaid', type: 'architecture' },
      kind: 'network',
      nodes: [
        {
          id: 'fn',
          label: 'Lambda',
          shape: 'icon',
          icon: 'server',
          group: 'inner',
        },
        { id: 'db', label: 'DynamoDB', shape: 'icon', icon: 'database' },
        { id: 'j', label: '', shape: 'circle', w: 16, h: 16, group: 'api' },
      ],
      edges: [
        {
          id: 'link:0',
          from: 'fn',
          to: 'db',
          fromPort: 'right',
          toPort: 'left',
        },
        {
          id: 'link:1',
          from: 'db',
          to: 'j',
          fromPort: 'bottom',
          toPort: 'top',
          fromHead: 'solid',
          toHead: 'none',
        },
        {
          id: 'link:2',
          from: 'j',
          to: 'fn',
          label: 'calls',
          fromPort: 'left',
          toPort: 'right',
          toHead: 'none',
        },
        {
          id: 'link:3',
          from: 'inner',
          to: 'db',
          toPort: 'bottom',
          fromHead: 'solid',
        },
      ],
      groups: [
        { id: 'api', label: 'API' },
        { id: 'inner', label: 'Inner', group: 'api' },
      ],
    });
    expect(r.warnings.map(w => w.code)).toEqual(['unsupported-feature']);
  });

  it('reports edges to undeclared ids, bad parents and duplicates', () => {
    const r = read(
      [
        '  service a[A] in nowhere',
        '  service a[Again]',
        '  group g1 in g2',
        '  group g2 in g1',
        '  a:R --> L:ghost',
      ].join('\n')
    );
    expect(r.doc.nodes).toEqual([{ id: 'a', label: 'A' }]);
    expect(r.doc.edges).toEqual([]);
    expect(r.warnings.map(w => w.code)).toEqual([
      'unknown-target',
      'duplicate-id',
      'unknown-target',
      'unknown-target',
      'unknown-target',
    ]);
  });

  it('skips lines that are not architecture statements', () => {
    const r = read('  service a[A]\n  a --> b\n');
    expect(r.warnings.map(w => [w.code, w.line])).toEqual([
      ['invalid-line', 3],
    ]);
  });
});
