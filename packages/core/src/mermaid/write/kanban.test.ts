import { describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../../model/types';
import { fromMermaid } from '../from-mermaid';
import { expectValidDoc, mermaidFiles } from '../test-helpers';
import { toMermaid } from './to-mermaid';

const write = (doc: DiagramDoc) => toMermaid(doc, { type: 'kanban' });
const codes = (r: { warnings: { code: string }[] }): string[] =>
  r.warnings.map(w => w.code);
const doc = (text: string): DiagramDoc => expectValidDoc(fromMermaid(text));

describe('a kanban board, written out and read back', () => {
  const files = mermaidFiles('kanban');

  it('has files to check', () => {
    expect(files.length).toBeGreaterThanOrEqual(4);
  });

  it.each(files)('%s gives the same document', (_, text) => {
    const first = doc(text);
    const written = write(first);
    expect(written.type).toBe('kanban');
    const again = fromMermaid(written.text);
    expect(expectValidDoc(again)).toEqual(first);
    for (const code of [
      'invalid-line',
      'foreign-syntax',
      'unclosed-block',
      'unclosed-bracket',
      'unsupported-feature',
    ])
      expect(codes(again)).not.toContain(code);
    expect(written.warnings).toEqual([]);
    expect(write(expectValidDoc(again)).text).toBe(written.text);
  });

  it('writes columns, cards, metadata and the shared ticket base', () => {
    const text = [
      '---',
      'config:',
      '  kanban:',
      "    ticketBaseUrl: 'https://t.example/browse/#TICKET#'",
      '---',
      'kanban',
      '  todo[Todo]',
      "    a[Fix it]@{ ticket: MC-1, assigned: knsv, priority: 'Very High' }",
      '    b[Plain]',
      '  done[Done]',
      '',
    ].join('\n');
    expect(write(doc(text)).text).toBe(text);
  });

  it('writes the cards in the order of the lines that chain them', () => {
    const first = doc('kanban\n  c[Col]\n    a[A]\n    b[B]\n    d[D]');
    const [c, a, b, d] = first.nodes;
    const shuffled: DiagramDoc = {
      ...first,
      nodes: [c, d, a, b] as DiagramDoc['nodes'],
    };
    expect(write(shuffled).text).toBe(write(first).text);
  });

  it('says what a board cannot hold, and writes a stray node as a column', () => {
    const first = doc('kanban\n  c[Col]\n    a[A]');
    const odd: DiagramDoc = {
      ...first,
      direction: 'LR',
      nodes: [
        ...first.nodes.map(n =>
          n.id === 'a'
            ? {
                ...n,
                style: { color: 'teal' as const },
                icon: 'bell',
                shape: 'circle' as const,
              }
            : n
        ),
        { id: 'loose', label: 'Loose' },
      ],
      edges: [
        ...first.edges,
        { id: 'x', from: 'a', to: 'loose', label: 'a visible line' },
      ],
    };
    const w = write(odd);
    expect(w.text).toBe('kanban\n  c[Col]\n    a[A]\n  loose[Loose]\n');
    expect(codes(w)).toContain('approximate');
    expect(codes(w).filter(c => c === 'dropped').length).toBeGreaterThan(3);
  });

  it('leaves out a link that is not the form of one base', () => {
    const first = doc('kanban\n  c[Col]\n    a[A]@{ ticket: T-1 }');
    const linked: DiagramDoc = {
      ...first,
      nodes: first.nodes.map(n =>
        n.id === 'a' ? { ...n, link: 'https://elsewhere.example/' } : n
      ),
    };
    const w = write(linked);
    expect(w.text).not.toContain('---');
    expect(codes(w)).toContain('dropped');
  });

  it('is chosen for a document read from one, never by its form', () => {
    const first = doc('kanban\n  c[Col]\n    a[A]');
    expect(toMermaid(first).type).toBe('kanban');
    const { notation: _, ...plain } = first;
    expect(toMermaid(plain).type).toBe('flowchart');
  });
});
