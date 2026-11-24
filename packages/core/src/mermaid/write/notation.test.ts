import { describe, expect, it } from 'vitest';
import { coerceDoc } from '../../coerce';
import type { DiagramDoc } from '../../model/types';
import { fromMermaid } from '../from-mermaid';
import { mermaidFiles } from '../test-helpers';
import { toMermaid } from './to-mermaid';

/** The document a Mermaid text reads as. */
function read(text: string): DiagramDoc {
  const r = fromMermaid(text);
  if (r.status !== 'ok') throw new Error(r.status);
  return r.doc;
}

describe('where a document was read from', () => {
  it.each([
    ['flowchart TD\n a --> b', 'flowchart'],
    ['sequenceDiagram\n A->>B: hi', 'sequence'],
    ['classDiagram\n class A', 'class'],
    ['erDiagram\n A ||--o{ B : has', 'er'],
    ['stateDiagram-v2\n [*] --> A', 'state'],
    ['mindmap\n root\n  a', 'mindmap'],
    ['architecture-beta\n service a(server)[A]', 'architecture'],
    ['requirementDiagram\n requirement r {\n id: 1\n }', 'requirement'],
    ['timeline\n 2020 : a', 'timeline'],
    ['journey\n section S\n  a: 3', 'journey'],
    ['kanban\n c[Col]\n  a[A]', 'kanban'],
  ])('%s says so, and is written back as it', (text, type) => {
    const doc = read(text);
    expect(doc.notation).toEqual({ name: 'mermaid', type });
    expect(coerceDoc(doc)).toEqual({ doc, notes: [] });
    expect(toMermaid(doc).type).toBe(type);
  });

  it.each([
    'C4Context',
    'C4Container',
    'C4Component',
    'C4Dynamic',
    'C4Deployment',
  ])('a %s diagram keeps its header, whatever it holds', header => {
    const doc = read(`${header}\n Person(a, "A")\n System(b, "B")`);
    expect(doc.notation).toEqual({
      name: 'mermaid',
      type: 'c4',
      variant: header,
    });
    const written = toMermaid(doc);
    expect(written.text.split('\n')[0]).toBe(header);
    expect(read(written.text)).toEqual(doc);
  });

  it.each(mermaidFiles('c4'))(
    '%s is written under the header it has',
    (_, text) => {
      const doc = read(text);
      expect(toMermaid(doc).text.split('\n')[0]).toBe(doc.notation?.variant);
    }
  );

  it('has a corpus file under each C4 header', () => {
    const headers = mermaidFiles('c4').map(
      ([, text]) => read(text).notation?.variant
    );
    expect([...new Set(headers)].sort()).toEqual([
      'C4Component',
      'C4Container',
      'C4Context',
      'C4Deployment',
      'C4Dynamic',
    ]);
  });

  it('works the C4 header out for a document that names none', () => {
    const { notation: _, ...doc } = read(
      'C4Context\n Container(a, "A", "Go")\n Person(b, "B")'
    );
    expect(toMermaid(doc, { type: 'c4' }).text.split('\n')[0]).toBe(
      'C4Container'
    );
    // A header this release does not know is not a header.
    const odd: DiagramDoc = {
      ...doc,
      notation: { name: 'mermaid', type: 'c4', variant: 'C4Later' },
    };
    expect(toMermaid(odd).text.split('\n')[0]).toBe('C4Container');
  });

  it('gives way to the type that is asked for', () => {
    const doc = read('timeline\n 2020 : a');
    expect(toMermaid(doc, { type: 'flowchart' }).type).toBe('flowchart');
  });

  it('is passed over when it names another notation or an unknown type', () => {
    const doc = read('kanban\n c[Col]\n  a[A]');
    for (const notation of [
      { name: 'drawio' },
      { name: 'drawio', type: 'kanban' },
      { name: 'mermaid' },
      { name: 'mermaid', type: 'gantt' },
      { name: 'mermaid', type: 'toString' },
    ])
      expect(toMermaid({ ...doc, notation }).type).toBe('flowchart');
  });
});

describe('a document edited past the type it was read from', () => {
  const timeline = read('timeline\n section Early\n  2020 : a : b\n  2021 : c');

  it('is still written as that type while the type holds it', () => {
    const written = toMermaid(timeline);
    expect(written.type).toBe('timeline');
    expect(written.warnings).toEqual([]);
    // Something neither type can say does not change the choice.
    const moved: DiagramDoc = {
      ...timeline,
      nodes: timeline.nodes.map(n => ({ ...n, x: 10, y: 20 })),
    };
    expect(toMermaid(moved).type).toBe('timeline');
  });

  it('is written as the type chosen for it when that keeps more', () => {
    const [first, second] = timeline.nodes;
    if (!first || !second) throw new Error('no nodes');
    const edited: DiagramDoc = {
      ...timeline,
      nodes: timeline.nodes.map(n =>
        n.id === second.id ? { ...n, group: 'frame' } : n
      ),
      groups: [{ id: 'frame', label: 'A frame' }],
    };
    const written = toMermaid(edited);
    expect(written.type).toBe('flowchart');
    expect(written.text).toContain('A frame');
    const said = written.warnings.filter(w => w.code === 'written-as');
    expect(said.map(w => w.message)).toEqual([
      'The document was read from a timeline diagram and now holds what one cannot say; it is written as a flowchart diagram.',
    ]);
    // Asked for by name, the timeline is written, and says what it lost.
    const asked = toMermaid(edited, { type: 'timeline' });
    expect(asked.type).toBe('timeline');
    expect(asked.text).not.toContain('A frame');
    expect(asked.warnings.map(w => w.code)).toContain('dropped');
  });

  it('gives the same text each time', () => {
    const edited: DiagramDoc = {
      ...timeline,
      groups: [{ id: 'frame', label: 'A frame' }],
    };
    expect(toMermaid(edited)).toEqual(toMermaid(edited));
  });
});
