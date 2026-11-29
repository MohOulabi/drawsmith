import { describe, expect, it } from 'vitest';

import { asRegion } from '../../model/as-region';
import type { DiagramDoc } from '../../model/types';
import { fromMermaid } from '../from-mermaid';
import { mermaidFiles } from '../test-helpers';
import { toMermaid } from './to-mermaid';

/* A mind map or a sequence diagram on a free canvas, as an editor makes of
   one, is written back as that diagram: the same text and the same
   warnings as the whole document gives. What lies outside it is left out
   with one warning. */

function read(text: string): DiagramDoc {
  const out = fromMermaid(text);
  if (out.status !== 'ok') throw new Error(out.status);
  return out.doc;
}

describe('a region written as its own type', () => {
  for (const folder of ['mindmap', 'sequence'])
    for (const [path, text] of mermaidFiles(folder)) {
      const out = fromMermaid(text);
      if (out.status !== 'ok') continue;
      it(`writes ${path} as one region as it writes it whole`, () => {
        const doc = out.doc;
        expect(toMermaid(asRegion(doc))).toEqual(toMermaid(doc));
      });
    }

  it('leaves out what lies beside it, with one warning', () => {
    const doc = asRegion(read('mindmap\n  root\n    a\n    b\n'));
    const beside: DiagramDoc = {
      ...doc,
      nodes: [...doc.nodes, { id: 'free', label: 'Free', x: 400, y: 0 }],
    };
    const out = toMermaid(beside);
    expect(out.type).toBe('mindmap');
    expect(out.text).toBe(toMermaid(doc).text);
    const skipped = out.warnings.filter(w => w.code === 'skipped');
    expect(skipped).toHaveLength(1);
    expect(skipped[0]?.id).toBe('free');
  });

  it('writes a region beside a diagram of another type whole', () => {
    const map = asRegion(read('mindmap\n  root\n    a\n'));
    const { notation: _n, ...plain } = map;
    const doc: DiagramDoc = {
      ...plain,
      nodes: [...map.nodes, { id: 'x', label: 'X', x: 400, y: 0 }],
    };
    expect(toMermaid(doc).type).toBe('flowchart');
  });

  it('writes a sequence region beside other things whole, as a flowchart', () => {
    const talk = asRegion(read('sequenceDiagram\n  A->>B: hi\n'));
    const { notation: _n, ...plain } = talk;
    const beside: DiagramDoc = {
      ...plain,
      nodes: [...talk.nodes, { id: 'x', label: 'X', x: 400, y: 0 }],
    };
    const out = toMermaid(beside);
    expect(out.type).toBe('flowchart');
    expect(out.text).toContain('X');
    // Beside a mind map region too.
    const map = asRegion(read('mindmap\n  root\n    a\n'));
    const two: DiagramDoc = {
      version: 1,
      kind: 'free',
      groups: [
        ...(map.groups ?? []),
        ...(talk.groups ?? []).map(g => ({ ...g, id: 'region:2' })),
      ],
      nodes: [
        ...map.nodes,
        ...talk.nodes.map(n => ({ ...n, id: `t-${n.id}`, group: 'region:2' })),
      ],
      edges: [
        ...map.edges,
        ...talk.edges.map(e => ({
          ...e,
          id: `t-${e.id}`,
          from: `t-${e.from}`,
          to: `t-${e.to}`,
        })),
      ],
    };
    const both = toMermaid(two);
    expect(both.type).toBe('flowchart');
    expect(both.text).toContain('root');
  });

  it('writes the type asked for over the whole document', () => {
    const doc = asRegion(read('mindmap\n  root\n    a\n'));
    expect(toMermaid(doc, { type: 'flowchart' }).type).toBe('flowchart');
  });
});
