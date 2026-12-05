import { describe, expect, it } from 'vitest';
import type { DiagramDoc, DiagramNode } from '../../model/types';
import { DEFAULT_THEME } from '../../theme/theme';
import { BOX_GLYPH, testSet } from '../test-icons';
import { MEASURER, SHAPES } from '../test-setup';
import { contentBox, resolvePadding } from './fit';
import { measure } from './measure';

function one(node: Omit<DiagramNode, 'id'>, doc: Partial<DiagramDoc> = {}) {
  const d: DiagramDoc = {
    version: 1,
    nodes: [{ id: 'n', ...node }],
    edges: [],
    ...doc,
  };
  const m = measure(d, { shapes: SHAPES, measurer: MEASURER });
  return { size: m.sizes.nodes[0], text: m.nodes[0], measured: m };
}

describe('node sizes', () => {
  it('keeps the size the author gave', () => {
    const { size } = one({
      label: 'A long label that will not fit',
      w: 90,
      h: 30,
    });
    expect(size).toEqual({ id: 'n', w: 90, h: 30 });
  });

  it('keeps a short label in the shape default size', () => {
    const { size, text } = one({ label: 'Start' });
    expect(size).toEqual({ id: 'n', w: 138, h: 56 });
    expect(text?.label.lines).toEqual(['Start']);
  });

  it('grows a node for a long label, wrapping it into a balanced box', () => {
    const { size, text } = one({
      label:
        'Validate the payment details, reserve the stock and send the confirmation email',
    });
    expect(size?.w).toBeGreaterThan(138);
    expect(size?.w).toBeLessThanOrEqual(
      DEFAULT_THEME.node.maxLabelWidth + 2 * DEFAULT_THEME.node.padding + 1
    );
    expect(text?.label.lines.length).toBeGreaterThan(1);
  });

  it('never breaks a word a wider box would keep whole', () => {
    const { text } = one({ label: 'parallelogram', shape: 'parallelogram' });
    expect(text?.label.lines).toEqual(['parallelogram']);
  });

  it('fits the label into the label box of shapes that cut in', () => {
    for (const shape of [
      'diamond',
      'hexagon',
      'triangle',
      'cloud',
      'cross',
    ] as const) {
      const { size, text } = one({
        label: 'Is the customer signed in?',
        shape,
      });
      const def = SHAPES.get(shape);
      const c = contentBox(
        def,
        { id: 'n', shape },
        size?.w ?? 0,
        size?.h ?? 0,
        resolvePadding(undefined, 8),
        0,
        text?.label.h ?? 0
      );
      expect(text?.label.w).toBeLessThanOrEqual(c.w + 0.01);
      expect(text?.label.h).toBeLessThanOrEqual(c.h + 0.01);
    }
  });

  it('cuts a label that does not fit a fixed size, with an ellipsis', () => {
    const { text } = one({
      label: 'A label far too long for the size its author fixed',
      w: 120,
      h: 44,
    });
    expect(text?.label.lines).toHaveLength(1);
    expect(text?.label.lines[0]?.endsWith('…')).toBe(true);
    expect(text?.label.w).toBeLessThanOrEqual(120 - 16);
  });

  it('draws a node as if it had no icon until an icon set is given', () => {
    const plain = one({ label: 'Database' });
    const icon = one({ label: 'Database', icon: 'database' });
    expect(icon.size).toEqual(plain.size);
    expect(icon.text?.iconRoom).toBe(0);
    const bare = one({ label: 'Lambda', shape: 'icon', icon: 'lambda' });
    expect(bare.text?.shape).toBe('round');
    expect(bare.text?.placement).toBe('inside');
    expect(bare.size).toEqual({ id: 'n', w: 138, h: 56 });

    const icons = testSet({ database: BOX_GLYPH });
    const d: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', label: 'Database', icon: 'database' },
        { id: 'b', label: 'Other', icon: 'unknown' },
        { id: 'c', label: 'Glyph', shape: 'icon', icon: 'database' },
      ],
      edges: [],
    };
    const m = measure(d, { shapes: SHAPES, measurer: MEASURER, icons });
    expect(m.nodes[0]?.icon?.place).toBe('above');
    expect(m.nodes[0]?.iconRoom).toBe(0);
    expect(m.sizes.nodes[0]?.h).toBeGreaterThan(plain.size?.h ?? 0);
    expect(m.nodes[1]?.iconRoom).toBe(0);
    expect(m.nodes[2]?.shape).toBe('icon');
  });

  it('puts the label below glyph-like shapes', () => {
    const bar = one({ label: 'fork', shape: 'bar' });
    expect(bar.size).toEqual({ id: 'n', w: 150, h: 12 });
    expect(bar.text?.placement).toBe('below');
  });

  it('wraps in a fixed diamond to fit its outline before it cuts', () => {
    // One line would need 107 of the 100 the outline leaves at the padding;
    // two lines fit, so nothing is cut.
    const { text } = one({
      label: 'Checks passed?',
      shape: 'diamond',
      w: 150,
      h: 92,
    });
    expect(text?.label.lines).toEqual(['Checks', 'passed?']);
  });

  it('cuts a label no wrap fits, without breaking a word', () => {
    const { text } = one({
      label: 'Has the manager signed it off?',
      shape: 'diamond',
      w: 150,
      h: 92,
    });
    const lines = text?.label.lines ?? [];
    expect(lines.at(-1)?.endsWith('\u2026')).toBe(true);
    expect(lines.length).toBeLessThanOrEqual(2);
  });

  it('keeps auto-sized diamonds close to their default size', () => {
    const { size } = one({ label: 'Approved?', shape: 'diamond' });
    expect(size).toEqual({ id: 'n', w: 128, h: 84 });
  });

  it('fits class boxes to their rows and tabulates aligned rows', () => {
    const { size, text } = one({
      label: 'workspace',
      stereotype: 'table',
      compartments: [['PK  id    uuid', '    name  text']],
    });
    const comp = text?.compartments?.[0];
    expect(comp?.rows.map(r => r.map(c => c.lines.join('')))).toEqual([
      ['PK', 'id', 'uuid'],
      ['', 'name', 'text'],
    ]);
    expect(comp?.columns).toHaveLength(3);
    expect(text?.stereotype?.lines).toEqual(['«table»']);
    expect(size?.h).toBeGreaterThanOrEqual((comp?.y ?? 0) + (comp?.h ?? 0));
  });

  it('puts each cell of rows that do not line up in its own column', () => {
    const { text } = one({
      label: 'order_item',
      compartments: [['PK  id  bigint', 'FK  product_id  bigint']],
    });
    const comp = text?.compartments?.[0];
    expect(comp?.rows.map(r => r.map(c => c.lines.join('')))).toEqual([
      ['PK', 'id', 'bigint'],
      ['FK', 'product_id', 'bigint'],
    ]);
    expect(comp?.key).toBe(true);
  });

  it('draws the same table from tabs as from padding', () => {
    const padded = one(
      { label: 'w', compartments: [['PK  id    uuid', '    name  text']] },
      { kind: 'er' }
    );
    const tabbed = one(
      { label: 'w', compartments: [['PK\tid\tuuid', '\tname\ttext']] },
      { kind: 'er' }
    );
    expect(tabbed.size).toEqual(padded.size);
    expect(tabbed.text).toEqual(padded.text);
  });

  it('takes only PK, FK and UK as keys', () => {
    expect(
      one({ label: 't', compartments: [['ID   int', 'URL  text']] }).text
        ?.compartments?.[0]?.key
    ).toBeUndefined();
    expect(
      one({ label: 't', compartments: [['PK, FK\tid', 'UK\tname']] }).text
        ?.compartments?.[0]?.key
    ).toBe(true);
  });

  it('wraps long class rows', () => {
    const { text } = one({
      label: 'Store',
      compartments: [
        [
          '+append(UUID id, long expectedVersion, List<DomainEvent> events) void',
        ],
      ],
    });
    const row = text?.compartments?.[0]?.rows[0]?.[0];
    expect(row?.lines.length).toBeGreaterThan(1);
    expect(row?.w).toBeLessThanOrEqual(DEFAULT_THEME.compartment.maxRowWidth);
  });
});

describe('what is measured', () => {
  const doc: DiagramDoc = {
    version: 1,
    groups: [
      { id: 'g', label: 'Region' },
      { id: 'c', label: 'Collapsed', collapsed: true },
      { id: 'nf', label: 'No frame', frame: false },
    ],
    nodes: [
      { id: 'a', label: 'A', group: 'g' },
      { id: 'b', label: 'B', hidden: true },
      { id: 'in', label: 'Inside', group: 'c' },
      { id: 'd', label: 'D' },
    ],
    edges: [
      { id: 'e1', from: 'a', to: 'd', label: 'go', toLabel: '1' },
      { id: 'e2', from: 'a', to: 'b', label: 'hidden end' },
      { id: 'e3', from: 'a', to: 'd' },
      { id: 'e4', from: 'in', to: 'd', label: 'to a folded node' },
    ],
  };
  const m = measure(doc, { shapes: SHAPES, measurer: MEASURER });

  it('leaves out hidden nodes and members of collapsed groups', () => {
    expect(m.sizes.nodes.map(n => n.id)).toEqual(['a', 'd']);
  });

  it('gives frame titles, and the whole box of a collapsed group', () => {
    expect(m.sizes.groupTitles.map(t => t.id)).toEqual(['g', 'c']);
    const c = m.sizes.groupTitles[1];
    expect(c?.w).toBeGreaterThanOrEqual(138);
    expect(c?.h).toBeGreaterThanOrEqual(56);
  });

  it('sizes the labels of visible edges only, with their backing', () => {
    expect(m.sizes.edgeLabels.map(e => e.id)).toEqual(['e1', 'e4']);
    const e1 = m.sizes.edgeLabels[0];
    const text = m.edges[0]?.label;
    expect(e1?.label?.w).toBe(
      Math.ceil((text?.w ?? 0) + 2 * DEFAULT_THEME.edge.labelPadX)
    );
    expect(e1?.toLabel).toBeDefined();
    expect(e1?.fromLabel).toBeUndefined();
  });

  it('is plain JSON and the same every time', () => {
    const again = measure(doc, { shapes: SHAPES, measurer: MEASURER });
    expect(JSON.parse(JSON.stringify(m))).toEqual(m);
    expect(JSON.stringify(again)).toBe(JSON.stringify(m));
  });
});

describe('labels', () => {
  it('detects right-to-left text by its first strong letter', () => {
    expect(one({ label: 'خدمة الدفع' }).text?.label.rtl).toBe(true);
    expect(one({ label: '2024 مرحبا' }).text?.label.rtl).toBe(true);
    expect(one({ label: 'Error: خطأ' }).text?.label.rtl).toBe(false);
  });
});

describe('sizes a host gives', () => {
  const doc: DiagramDoc = {
    version: 1,
    nodes: [
      { id: 'card', label: 'Orders', meta: { card: true } },
      { id: 'fixed', label: 'Fixed', w: 90, meta: { card: true } },
      { id: 'plain', label: 'Plain' },
    ],
    edges: [],
  };

  it('takes the size for nodes it answers, under the document size', () => {
    const asked: string[] = [];
    const m = measure(doc, {
      shapes: SHAPES,
      measurer: MEASURER,
      nodeSize: n => {
        asked.push(n.id);
        return n.meta?.card ? { w: 220, h: 120 } : undefined;
      },
    });
    expect(asked).toEqual(['card', 'fixed', 'plain']);
    expect(m.sizes.nodes).toEqual([
      { id: 'card', w: 220, h: 120 },
      { id: 'fixed', w: 90, h: 120 },
      { id: 'plain', w: 138, h: 56 },
    ]);
  });

  it('changes nothing for a document it answers nothing for', () => {
    const plain = measure(doc, { shapes: SHAPES, measurer: MEASURER });
    const asked = measure(doc, {
      shapes: SHAPES,
      measurer: MEASURER,
      nodeSize: () => undefined,
    });
    expect(JSON.stringify(asked)).toBe(JSON.stringify(plain));
  });
});
