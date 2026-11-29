import { describe, expect, it } from 'vitest';

import type { DiagramDoc, DiagramGroup, DiagramNode } from '../../model/types';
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

  it('writes a board read from the right as a board, saying its direction is left out', () => {
    const board = doc(
      'kanban\n  todo[To do]\n    a[A]\n  done[Done]\n    b[B]'
    );
    const right: DiagramDoc = { ...board, direction: 'RL' };
    const written = toMermaid(right);
    expect(written.type).toBe('kanban');
    expect(written.text).toBe(toMermaid(board).text);
    expect(codes(written)).toEqual(['dropped']);
    expect(written.warnings[0]?.message).toMatch(/board direction/);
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

  it('writes columns and cards in the order of the document', () => {
    const first = doc(
      'kanban\n  c[Col]\n    a[A]\n    b[B]\n  e[Other]\n    d[D]'
    );
    const [board, c, e] = first.groups ?? [];
    const [a, b, d] = first.nodes;
    const moved: DiagramDoc = {
      ...first,
      groups: [board, e, c] as DiagramGroup[],
      nodes: [b, { ...(d as DiagramNode), group: 'c' }, a] as DiagramNode[],
    };
    const w = write(moved);
    expect(w.text).toBe(
      'kanban\n  e[Other]\n  c[Col]\n    b[B]\n    d[D]\n    a[A]\n'
    );
    expect(w.warnings).toEqual([]);
    expect(expectValidDoc(fromMermaid(w.text))).toEqual(moved);
  });

  it('writes a card added as a box with nothing left out', () => {
    const first = doc('kanban\n  c[Col]\n    a[A]');
    const added: DiagramDoc = {
      ...first,
      nodes: [
        ...first.nodes,
        { id: 'n1', shape: 'rect', label: 'New', group: 'c' },
      ],
    };
    const w = toMermaid(added);
    expect(w.type).toBe('kanban');
    expect(w.text).toBe('kanban\n  c[Col]\n    a[A]\n    n1[New]\n');
    expect(w.warnings).toEqual([]);
  });

  it('writes a new column with no id of its own by its title', () => {
    const first = doc('kanban\n  c[Col]\n    a[A]');
    const added: DiagramDoc = {
      ...first,
      groups: [
        ...(first.groups ?? []),
        {
          id: 'frame-1',
          group: 'board',
          label: 'Frame',
          layout: { name: 'stack' },
        },
      ],
    };
    const w = write(added);
    expect(w.text).toBe('kanban\n  c[Col]\n    a[A]\n  frame-1[Frame]\n');
    expect(expectValidDoc(fromMermaid(w.text))).toEqual(added);
  });

  it('writes a new column with an empty title and reads it back', () => {
    const first = doc('kanban\n  c[Col]\n    a[A]');
    const added: DiagramDoc = {
      ...first,
      groups: [
        ...(first.groups ?? []),
        { id: 'frame-1', group: 'board', label: '', layout: { name: 'stack' } },
      ],
    };
    const w = write(added);
    expect(w.warnings).toEqual([]);
    expect(expectValidDoc(fromMermaid(w.text))).toEqual(added);
  });

  it('says what a board and its columns cannot hold', () => {
    const first = doc('kanban\n  c[Col]\n    a[A]');
    const [board, c] = first.groups ?? [];
    const odd: DiagramDoc = {
      ...first,
      groups: [
        {
          ...(board as DiagramGroup),
          layout: { name: 'stack', axis: 'across', gap: 8 },
        },
        { ...(c as DiagramGroup), layout: { name: 'stack', gap: 4 } },
        { id: 'inner', group: 'c', label: 'Inner' },
      ],
    };
    const w = write(odd);
    expect(w.text).toBe('kanban\n  c[Col]\n    a[A]\n');
    expect(w.warnings.map(x => x.id)).toEqual(['board', 'c', 'inner']);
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

describe('a stacking group in another type', () => {
  it('is written as a subgraph and its stacking reported once', () => {
    const w = toMermaid({
      version: 1,
      kind: 'flowchart',
      nodes: [{ id: 'a', label: 'A', group: 'g' }],
      edges: [],
      groups: [{ id: 'g', label: 'G', layout: { name: 'stack' } }],
    });
    expect(w.type).toBe('flowchart');
    expect(w.text).toContain('subgraph g [G]');
    expect(w.warnings.filter(x => x.code === 'dropped').map(x => x.id)).toEqual(
      ['g']
    );
  });
});
