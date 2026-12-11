import { describe, expect, it } from 'vitest';

import { editingOf } from '../model/editing';
import { layoutOf } from '../model/layout-of';
import { stackOf } from '../model/stack';
import type { MermaidImported } from './from-mermaid';
import { fromMermaid } from './from-mermaid';
import { BOARD_GAP, BOARD_ID, CARD_WIDTH } from './kanban-form';
import { expectValidDoc, mermaidFiles } from './test-helpers';

function read(body: string, streaming = false): MermaidImported {
  const r = fromMermaid(`kanban\n${body}`, { streaming });
  expectValidDoc(r);
  return r as MermaidImported;
}

const codes = (r: MermaidImported): string[] => r.warnings.map(w => w.code);

describe('kanban boards', () => {
  it('reads a board of column frames that stack their cards', () => {
    const r = read(
      [
        '  todo[Todo]',
        '    a[First]',
        '    b[Second]',
        '  done[Done]',
        '    c[Third]',
      ].join('\n')
    );
    expect(r.type).toBe('kanban');
    expect(r.doc).toEqual({
      version: 1,
      notation: { name: 'mermaid', type: 'kanban' },
      kind: 'free',
      groups: [
        {
          id: BOARD_ID,
          frame: false,
          layout: { name: 'stack', axis: 'across', gap: BOARD_GAP },
        },
        {
          id: 'todo',
          group: BOARD_ID,
          label: 'Todo',
          layout: { name: 'stack' },
        },
        {
          id: 'done',
          group: BOARD_ID,
          label: 'Done',
          layout: { name: 'stack' },
        },
      ],
      nodes: [
        {
          id: 'a',
          w: CARD_WIDTH,
          label: 'First',
          group: 'todo',
          style: { align: 'left' },
        },
        {
          id: 'b',
          w: CARD_WIDTH,
          label: 'Second',
          group: 'todo',
          style: { align: 'left' },
        },
        {
          id: 'c',
          w: CARD_WIDTH,
          label: 'Third',
          group: 'done',
          style: { align: 'left' },
        },
      ],
      edges: [],
    });
    expect(codes(r)).toEqual([]);
  });

  it('keeps an empty column, titled with its name', () => {
    const r = read('  a[One]\n  b[Two]\n    c[Card]');
    expect(r.doc.groups?.map(g => [g.id, g.label])).toEqual([
      [BOARD_ID, undefined],
      ['a', 'One'],
      ['b', 'Two'],
    ]);
    expect(r.doc.nodes.map(n => [n.id, n.group])).toEqual([['c', 'b']]);
  });

  it('gives a column with no id, or a repeated one, column:<n>', () => {
    const r = read(
      '  [Plain]\n    x[Card]\n  x[Same as the card]\n  y[Y]\n  y[Again]\n  board[Named board]'
    );
    expect(r.doc.groups?.map(g => g.id)).toEqual([
      BOARD_ID,
      'column:0',
      'column:1',
      'y',
      'column:3',
      'column:4',
    ]);
    expect(codes(r)).toEqual(['renamed-id', 'renamed-id', 'renamed-id']);
  });

  it('reads a bare line as its own id and label, and a node with no id as node:<n>', () => {
    const r = read('  Todo\n    [Plain]\n    Word\n    two words');
    expect(r.doc.groups?.[1]).toMatchObject({ id: 'Todo', label: 'Todo' });
    expect(r.doc.nodes.map(n => [n.id, n.label])).toEqual([
      ['node:1', 'Plain'],
      ['Word', 'Word'],
      ['node:3', 'two words'],
    ]);
  });

  it('draws every delimiter the same way and reads a quoted label with a bracket', () => {
    const r = read(
      '  c[Col]\n    a(Round)\n    b)Cloud(\n    d{{Hexagon}}\n    e["x ] y"]'
    );
    expect(r.doc.nodes.map(n => [n.label, n.shape])).toEqual([
      ['Round', undefined],
      ['Cloud', undefined],
      ['Hexagon', undefined],
      ['x ] y', undefined],
    ]);
    expect(codes(r)).toEqual([]);
  });

  it('renames a repeated id, which Mermaid allows', () => {
    const r = read('  c[Col]\n    x[One]\n    x[Two]');
    expect(r.doc.nodes.map(n => n.id)).toEqual(['x', 'node:2']);
    expect(codes(r)).toEqual(['renamed-id']);
  });

  describe('card metadata', () => {
    it('colours a card by priority, in any case', () => {
      const r = read(
        [
          '  c[Col]',
          "    a[A]@{ priority: 'Very High' }",
          '    b[B]@{ priority: high }',
          '    d[D]@{ priority: "LOW" }',
          "    e[E]@{ priority: 'very low' }",
        ].join('\n')
      );
      expect(r.doc.nodes.map(n => n.style?.color)).toEqual([
        'rose',
        'amber',
        'sky',
        'slate',
      ]);
    });

    it('puts the ticket on a second line and the assignee on a last one', () => {
      const r = read(
        "  c[Col]\n    a[Fix it]@{ ticket: MC-1, assigned: 'knsv' }\n    b[Who]@{ assigned: 'Doe, John' }"
      );
      expect(r.doc.nodes[0]?.label).toBe('Fix it\nMC-1\n@knsv');
      expect(r.doc.nodes[1]?.label).toBe('Who\n@Doe, John');
    });

    it('links the ticket when the front matter gives ticketBaseUrl', () => {
      const r = fromMermaid(
        "---\nconfig:\n  kanban:\n    ticketBaseUrl: 'https://t.example/browse/#TICKET#'\n---\nkanban\n  c[Col]\n    a[A]@{ ticket: MC-1 }\n    b[B]"
      ) as MermaidImported;
      expectValidDoc(r);
      expect(r.doc.nodes[0]?.link).toBe('https://t.example/browse/MC-1');
      expect(r.doc.nodes[1]?.link).toBeUndefined();
      expect(codes(r)).toEqual([]);
    });

    it('warns about a base with no #TICKET# and a link that is not safe', () => {
      const bad = fromMermaid(
        "---\nconfig:\n  kanban:\n    ticketBaseUrl: 'https://t.example/'\n---\nkanban\n  c[Col]\n    a[A]@{ ticket: MC-1 }"
      ) as MermaidImported;
      expect(codes(bad)).toContain('invalid-value');
      expect(bad.doc.nodes[0]?.link).toBeUndefined();
      const unsafe = fromMermaid(
        "---\nconfig:\n  kanban:\n    ticketBaseUrl: 'javascript:alert(#TICKET#)'\n---\nkanban\n  c[Col]\n    a[A]@{ ticket: MC-1 }"
      ) as MermaidImported;
      expect(codes(unsafe)).toContain('unsafe-link');
      expect(unsafe.doc.nodes[0]?.link).toBeUndefined();
    });

    it('lets label replace the text', () => {
      const r = read("  c[Col]\n    a[Old]@{ label: 'New', ticket: T-1 }");
      expect(r.doc.nodes[0]?.label).toBe('New\nT-1');
    });

    it('reads a block over several lines, split at commas and line breaks', () => {
      const r = read(
        "  c[Col]\n    a[A]@{\n      ticket: T-9,\n      assigned: 'x, y'\n      priority: High\n    }\n    b[B]"
      );
      expect(r.doc.nodes[0]).toMatchObject({
        label: 'A\nT-9\n@x, y',
        style: { color: 'amber' },
      });
      expect(r.doc.nodes[1]?.label).toBe('B');
      expect(codes(r)).toEqual([]);
    });

    it('says what a card cannot hold, with where it is', () => {
      const r = read(
        "  c[Col]\n    a[A]@{ icon: 'x', colour: red, priority: Urgent, nonsense }"
      );
      const w = r.warnings.filter(x => x.severity === 'warning');
      expect(w.map(x => [x.code, x.line])).toEqual([
        ['unsupported-feature', 3],
        ['unsupported-feature', 3],
        ['invalid-value', 3],
        ['invalid-line', 3],
      ]);
      expect(w[0]?.column).toBe(12);
      expect(r.doc.nodes[0]?.style).toEqual({ align: 'left' });
    });

    it('keeps a node whose block is never closed, without its metadata', () => {
      const r = read(
        '  c[Col]\n    a[A]@{ ticket: T-1\n    b[B]@{ priority: Low }'
      );
      expect(codes(r)).toEqual(['unclosed-block']);
      expect(r.doc.nodes.map(n => n.label)).toEqual(['A', 'B']);
      expect(r.doc.nodes[1]?.style?.color).toBe('sky');
    });

    it('says a column has no metadata', () => {
      const r = read('  c[Col]@{ priority: High }\n    a[A]');
      expect(codes(r)).toEqual(['unsupported-feature']);
      expect(r.doc.groups?.[1]).toEqual({
        id: 'c',
        group: BOARD_ID,
        label: 'Col',
        layout: { name: 'stack' },
      });
    });
  });

  describe('indentation', () => {
    it('takes the first line as the column level, whatever it is', () => {
      const r = read('      a[One]\n        b[Card]\n      c[Two]');
      expect(r.doc.groups).toHaveLength(3);
    });

    it('reads a line indented less than the first as a column, with a warning', () => {
      const r = read('    a[One]\n      b[Card]\n  c[Less]\n      d[Card]');
      expect(codes(r)).toEqual(['invalid-line']);
      expect(r.doc.groups?.map(g => g.id)).toEqual([BOARD_ID, 'a', 'c']);
      expect(r.doc.nodes.map(n => n.group)).toEqual(['a', 'c']);
    });

    it('flattens a card nested under a card into the same column, with a warning', () => {
      const r = read('  a[Col]\n    b[Card]\n      c[Nested]\n    d[Next]');
      expect(codes(r)).toEqual(['flattened-nesting']);
      expect(r.warnings[0]?.line).toBe(4);
      expect(r.doc.nodes.map(n => [n.id, n.group])).toEqual([
        ['b', 'a'],
        ['c', 'a'],
        ['d', 'a'],
      ]);
    });

    it('measures a tab as reaching the next multiple of four', () => {
      const r = read('\ta[One]\n\t\tb[Card]');
      expect(r.doc.nodes[0]?.group).toBe('a');
    });
  });

  it('reads a comment, an empty board and a header alone', () => {
    expect(read('  %% nothing here\n').doc.nodes).toEqual([]);
    expect(fromMermaid('kanban').status).toBe('ok');
  });

  it('skips text after the header', () => {
    expect(codes(read(''))).toEqual([]);
    const r = fromMermaid('kanban TD\n  a[A]') as MermaidImported;
    expect(codes(r)).toEqual(['invalid-line']);
  });

  describe('streaming', () => {
    const text =
      'kanban\n  a[One]\n    x[Card]@{\n      ticket: T-1\n    }\n    y[Next]\n  b[Two]\n';
    it('holds a block that is still open, so no id changes as it arrives', () => {
      const cut = text.slice(0, text.indexOf('T-1') + 4);
      const early = fromMermaid(cut, { streaming: true }) as MermaidImported;
      expectValidDoc(early);
      expect(early.doc.groups?.map(g => g.id)).toEqual([BOARD_ID, 'a']);
      expect(early.doc.nodes).toEqual([]);
      const late = fromMermaid(text, { streaming: true }) as MermaidImported;
      expect(late.doc.nodes.map(n => n.id)).toEqual(['x', 'y']);
      expect(late.doc.groups?.map(g => g.id)).toEqual([BOARD_ID, 'a', 'b']);
    });
  });

  describe('how it is edited', () => {
    const doc = read('  a[A]\n    b[B]\n  c[C]').doc;

    it('is a plain document of stacks, with no layout and no line', () => {
      expect(doc.layout).toBeUndefined();
      expect(layoutOf(doc)).toBe('layered');
      expect(editingOf(doc, null)).toEqual({
        byPosition: true,
        bySize: true,
        model: null,
        drawnAs: null,
        bends: true,
        ends: true,
      });
      expect(doc.edges).toEqual([]);
      expect(stackOf(doc, 'b')?.id).toBe('a');
      expect(stackOf(doc, 'c')?.id).toBe(BOARD_ID);
      expect(stackOf(doc, BOARD_ID)).toBeUndefined();
    });
  });

  describe('the corpus boards', () => {
    const files = mermaidFiles('kanban');
    it('has files to check', () => {
      expect(files.length).toBeGreaterThanOrEqual(4);
    });
    it.each(files)('%s is one board of stacking columns', (_, text) => {
      const doc = expectValidDoc(fromMermaid(text));
      const [board, ...columns] = doc.groups ?? [];
      expect(board).toEqual({
        id: BOARD_ID,
        frame: false,
        layout: { name: 'stack', axis: 'across', gap: BOARD_GAP },
      });
      for (const c of columns) {
        expect(c.group).toBe(BOARD_ID);
        expect(c.layout).toEqual({ name: 'stack' });
        expect(c.label).toBeTruthy();
      }
      for (const n of doc.nodes) {
        expect(columns.map(c => c.id)).toContain(n.group);
        expect(n.x).toBeUndefined();
      }
    });
  });
});
