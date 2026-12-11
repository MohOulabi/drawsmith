import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../model/types';
import { fromMermaid } from '.';
import { toMermaid } from './write/to-mermaid';

function read(text: string): DiagramDoc {
  const r = fromMermaid(text);
  if (r.status !== 'ok') throw new Error(r.status);
  return r.doc;
}

describe('dotted lines and outlines in Mermaid', () => {
  it('reads a dotted link as dashed, as Mermaid draws it in dashes', () => {
    const doc = read('flowchart LR\n  a -.-> b\n  b -.- c');
    expect(doc.edges.map(e => [e.dash, e.dashStyle])).toEqual([
      [true, undefined],
      [true, undefined],
    ]);
  });

  it('reads a stroke-dasharray of dots as dotted, and any other as dashed', () => {
    const doc = read(
      [
        'flowchart LR',
        '  a --> b',
        '  b --> c',
        '  c --> d',
        '  classDef dots stroke-dasharray:1 4',
        '  classDef dashes stroke-dasharray:5 5',
        '  class a dots',
        '  class b dashes',
        '  style c stroke-dasharray: 2 2',
        '  linkStyle 0 stroke-dasharray:1.5 3',
        '  linkStyle 1 stroke-dasharray:4',
      ].join('\n')
    );
    const node = (id: string) => doc.nodes.find(n => n.id === id)?.style;
    expect(node('a')).toEqual({ dash: true, dashStyle: 'dotted' });
    expect(node('b')).toEqual({ dash: true });
    expect(node('c')).toEqual({ dash: true });
    expect(doc.edges.map(e => [e.dash, e.dashStyle])).toEqual([
      [true, 'dotted'],
      [true, undefined],
      [undefined, undefined],
    ]);
  });

  it('a later dash on a node takes back the dots of an earlier one', () => {
    const doc = read(
      [
        'flowchart LR',
        '  a',
        '  classDef dots stroke-dasharray:1 4',
        '  class a dots',
        '  style a stroke-dasharray:6 2',
      ].join('\n')
    );
    expect(doc.nodes[0]?.style).toEqual({ dash: true });
  });

  it('writes dots as a stroke-dasharray that reads back dotted', () => {
    const doc: DiagramDoc = {
      version: 1,
      groups: [
        { id: 'g', label: 'G', style: { dash: true, dashStyle: 'dotted' } },
      ],
      nodes: [
        { id: 'a', group: 'g', style: { dash: true, dashStyle: 'dotted' } },
        { id: 'b', style: { dash: true } },
      ],
      edges: [
        { id: 'link:0', from: 'a', to: 'b', dash: true, dashStyle: 'dotted' },
        { id: 'link:1', from: 'b', to: 'a', dash: true },
      ],
    };
    const written = toMermaid(doc, { type: 'flowchart' });
    expect(written.warnings).toEqual([]);
    expect(written.text).toContain('linkStyle 0 stroke-dasharray:1.5 3');
    expect(written.text).toContain('style a stroke-dasharray:1.5 3');
    expect(written.text).toContain('style b stroke-dasharray:4 4');
    const back = read(written.text);
    expect(back.nodes.find(n => n.id === 'a')?.style?.dashStyle).toBe('dotted');
    expect(
      back.nodes.find(n => n.id === 'b')?.style?.dashStyle
    ).toBeUndefined();
    expect(back.groups?.[0]?.style?.dashStyle).toBe('dotted');
    expect(back.edges.map(e => [e.dash, e.dashStyle])).toEqual([
      [true, 'dotted'],
      [true, undefined],
    ]);
  });

  it('says a dotted line is written dashed where the type has no word for it', () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'class',
      nodes: [{ id: 'A' }, { id: 'B' }],
      edges: [
        { id: 'link:0', from: 'A', to: 'B', dash: true, dashStyle: 'dotted' },
      ],
    };
    const written = toMermaid(doc, { type: 'class' });
    expect(written.text).toContain('A ..> B');
    expect(written.warnings).toContainEqual(
      expect.objectContaining({ code: 'dropped', id: 'link:0' })
    );
  });
});
