import { describe, expect, it } from 'vitest';

import type { Geometry, NodeBox, Rect } from '../../geometry/types';
import type { DiagramDoc, DiagramEdge, DiagramNode } from '../../model/types';
import { here, listFiles, readText } from '../../schema/test-files';
import { fastestAsync } from '../../schema/test-timing';
import { defaultShapeRegistry } from '../../shapes/registry';
import type { ElkInstance } from '../elk-types';
import { FRAME_PADDING, prepare } from '../graph';
import { type LayoutDocResult, layoutDoc } from '../layout-doc';
import { testSizes } from '../test-sizes';
import {
  BAR_NEST,
  HEADER_GAP,
  LABEL_MARGIN,
  LOOP_H,
  STEM_TAIL,
  TAB_H,
} from './metrics';
import { type Note, readSequence } from './model';
import { noteCover } from './note-cover';
import { sequenceProblems } from './test-checks';

/** An ELK that must never be asked: proves no engine is loaded. */
const NO_ELK: ElkInstance = {
  layout() {
    throw new Error('ELK was asked');
  },
};

const CORPUS = here('../../../../corpus/json');
const FIXTURES = here('../layout/sequence/fixtures');

function read(file: string): DiagramDoc {
  return JSON.parse(readText(file)) as DiagramDoc;
}

const FILES: [string, DiagramDoc][] = [
  ...listFiles(FIXTURES, '.json'),
  `${CORPUS}/sequence/password-login-mfa.json`,
  `${CORPUS}/templates/sample.json`,
].map(f => [f.split('/').slice(-2).join('/'), read(f)]);

async function layout(d: DiagramDoc): Promise<LayoutDocResult> {
  return layoutDoc(d, testSizes(d), { elk: NO_ELK });
}

async function geometryOf(d: DiagramDoc): Promise<Geometry> {
  const out = await layout(d);
  if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
  expect(out.method).toBe('sequence');
  expect(sequenceProblems(d, out.geometry)).toEqual([]);
  return out.geometry;
}

function node(g: Geometry, id: string): NodeBox {
  const found = g.nodes.find(n => n.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
}

function edge(g: Geometry, id: string) {
  const found = g.edges.find(e => e.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
}

const stem = (b: Rect) => b.x + b.w / 2;

function life(id: string, extra: Partial<DiagramNode> = {}): DiagramNode {
  return { id, label: id, shape: 'lifeline', ...extra };
}

function msg(
  id: string,
  from: string,
  to: string,
  extra: Partial<DiagramEdge> = {}
): DiagramEdge {
  return { id, from, to, variant: 'message', ...extra };
}

function seq(
  nodes: DiagramNode[],
  edges: DiagramEdge[],
  extra: Partial<DiagramDoc> = {}
): DiagramDoc {
  return { version: 1, kind: 'sequence', nodes, edges, ...extra };
}

describe('sequence documents', () => {
  it.each(FILES)('%s lays out cleanly without an engine', async (name, d) => {
    const out = await layout(d);
    if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
    expect(out.method).toBe('sequence');
    const placed = name.endsWith('sample.json');
    expect(sequenceProblems(d, out.geometry, placed)).toEqual([]);
  });

  it('is laid out from its order when only some parts have positions', async () => {
    const d = read(`${CORPUS}/sequence/password-login-mfa.json`);
    const out = await layout(d);
    expect(out.notes.map(n => n.code)).toEqual(['sequence-positions-ignored']);
  });
});

describe('lifelines across', () => {
  it('keeps neighbouring headers a gap apart, and no more', async () => {
    const g = await geometryOf(
      seq([life('a'), life('b'), life('c')], [msg('m', 'a', 'b')])
    );
    const [a, b, c] = ['a', 'b', 'c'].map(id => node(g, id)) as NodeBox[];
    expect(b.x - (a.x + a.w)).toBe(HEADER_GAP);
    expect(c.x - (b.x + b.w)).toBe(HEADER_GAP);
    expect(a.y).toBe(b.y);
  });

  it('moves neighbours apart until a label between them fits', async () => {
    const label = 'a label far wider than the gap between two headers';
    const d = seq([life('a'), life('b')], [msg('m', 'a', 'b', { label })]);
    const g = await geometryOf(d);
    const w = testSizes(d).edgeLabels[0]?.label?.w as number;
    expect(stem(node(g, 'b')) - stem(node(g, 'a'))).toBe(w + 2 * LABEL_MARGIN);
  });

  it('shares what a long label lacks between the gaps it crosses', async () => {
    const label = 'a label wider than two gaps put together, by quite a lot';
    const d = seq(
      [life('a'), life('b'), life('c')],
      [msg('m', 'a', 'c', { label })]
    );
    const g = await geometryOf(d);
    const xs = ['a', 'b', 'c'].map(id => stem(node(g, id)));
    const w = testSizes(d).edgeLabels[0]?.label?.w as number;
    expect((xs[2] as number) - (xs[0] as number)).toBeCloseTo(
      w + 2 * LABEL_MARGIN,
      1
    );
    expect((xs[1] as number) - (xs[0] as number)).toBeCloseTo(
      (xs[2] as number) - (xs[1] as number),
      1
    );
  });

  it('reads right to left when the document does', async () => {
    const g = await geometryOf(
      seq([life('a'), life('b')], [msg('m', 'a', 'b')], { direction: 'RL' })
    );
    expect(node(g, 'a').x).toBeGreaterThan(node(g, 'b').x);
    const [p, q] = edge(g, 'm').points;
    expect(p?.x).toBeGreaterThan(q?.x as number);
  });

  it('draws one lifeline and no messages', async () => {
    const g = await geometryOf(seq([life('a')], []));
    expect(node(g, 'a')).toMatchObject({ x: 0, y: 0, stem: STEM_TAIL });
  });
});

describe('message rows', () => {
  it('stacks rows in time order, each tall enough for its label', async () => {
    const d = seq(
      [life('a'), life('b')],
      [
        msg('m0', 'a', 'b', { label: 'one' }),
        msg('m1', 'b', 'a', { label: 'two\nlines' }),
        msg('m2', 'a', 'b', { label: 'three' }),
      ]
    );
    const g = await geometryOf(d);
    const ys = ['m0', 'm1', 'm2'].map(id => edge(g, id).points[0]?.y as number);
    expect(ys[1]).toBeGreaterThan(ys[0] as number);
    // The two-line label makes its row taller than the one after it.
    expect((ys[1] as number) - (ys[0] as number)).toBeGreaterThan(
      (ys[2] as number) - (ys[1] as number)
    );
    for (const id of ['m0', 'm1', 'm2']) {
      const e = edge(g, id);
      const l = e.label as Rect;
      expect(l.y + l.h).toBeLessThanOrEqual(e.points[0]?.y as number);
    }
  });

  it('gives a self-message a loop, and the next row room below it', async () => {
    const g = await geometryOf(
      seq(
        [life('a'), life('b')],
        [msg('s', 'a', 'a', { label: 'think' }), msg('m', 'a', 'b')]
      )
    );
    const loop = edge(g, 's').points;
    expect(loop).toHaveLength(4);
    expect((loop[2]?.y as number) - (loop[0]?.y as number)).toBe(LOOP_H);
    expect(loop[1]?.x).toBeGreaterThan(loop[0]?.x as number);
    expect(edge(g, 'm').points[0]?.y).toBeGreaterThan(loop[2]?.y as number);
  });

  it('bows a self-message left when asked', async () => {
    const g = await geometryOf(
      seq([life('a'), life('b')], [msg('s', 'b', 'b', { loopSide: 'left' })])
    );
    const loop = edge(g, 's').points;
    expect(loop[1]?.x).toBeLessThan(loop[0]?.x as number);
  });

  it('runs stems a little past the last row', async () => {
    const g = await geometryOf(
      seq([life('a'), life('b')], [msg('m', 'a', 'b')])
    );
    const a = node(g, 'a');
    const y = edge(g, 'm').points[0]?.y as number;
    expect(a.y + a.h + (a.stem as number)).toBe(y + STEM_TAIL);
  });

  it('keeps a stem as long as its author made it', async () => {
    const g = await geometryOf(
      seq([life('a', { stem: 400 }), life('b')], [msg('m', 'a', 'b')])
    );
    expect(node(g, 'a').stem).toBe(400);
  });
});

describe('activation bars', () => {
  const d = seq(
    [
      life('a'),
      life('b'),
      {
        id: 'bar',
        shape: 'rect',
        w: 14,
        lifeline: 'b',
        messageRange: { from: 0, to: 3 },
      },
      {
        id: 'inner',
        shape: 'rect',
        w: 14,
        lifeline: 'b',
        messageRange: { from: 1, to: 2 },
      },
    ],
    [
      msg('m0', 'a', 'b'),
      msg('m1', 'b', 'b', { label: 'self' }),
      msg('m2', 'b', 'a'),
      msg('m3', 'b', 'a', { messageType: 'return' }),
    ]
  );

  it('runs from its first message to its last', async () => {
    const g = await geometryOf(d);
    const bar = node(g, 'bar');
    expect(bar.y).toBeLessThan(edge(g, 'm0').points[0]?.y as number);
    expect(bar.y + bar.h).toBeGreaterThan(edge(g, 'm3').points[0]?.y as number);
    expect(stem(bar)).toBe(stem(node(g, 'b')));
  });

  it('moves a nested bar sideways', async () => {
    const g = await geometryOf(d);
    expect(node(g, 'inner').x - node(g, 'bar').x).toBe(BAR_NEST);
  });

  it('ends messages on the edge of the active bar', async () => {
    const g = await geometryOf(d);
    const bar = node(g, 'bar');
    expect(edge(g, 'm0').points[1]?.x).toBe(bar.x);
    // The self-message leaves the outer bar and comes back to the inner.
    const loop = edge(g, 'm1').points;
    expect(loop[0]?.x).toBe(bar.x + bar.w);
    const inner = node(g, 'inner');
    expect(loop[3]?.x).toBe(inner.x + inner.w);
  });
});

describe('fragments', () => {
  const d = seq(
    [
      life('a'),
      life('b'),
      life('c'),
      {
        id: 'outer',
        label: 'loop',
        shape: 'fragment',
        guard: 'g',
        messageRange: { from: 0, to: 2 },
      },
      {
        id: 'inner',
        label: 'alt',
        shape: 'fragment',
        guard: 'ok',
        branches: [{ at: 2, label: 'else' }],
        messageRange: { from: 1, to: 2 },
      },
    ],
    [
      msg('m0', 'a', 'b', { label: 'first' }),
      msg('m1', 'b', 'c', { label: 'second' }),
      msg('m2', 'c', 'b', { label: 'third' }),
    ]
  );

  it('boxes the rows and lifelines of its messages', async () => {
    const g = await geometryOf(d);
    const outer = node(g, 'outer');
    for (const id of ['a', 'b', 'c']) {
      const x = stem(node(g, id));
      expect(x).toBeGreaterThan(outer.x);
      expect(x).toBeLessThan(outer.x + outer.w);
    }
    const inner = node(g, 'inner');
    // The inner one covers b and c only.
    expect(inner.x).toBeGreaterThan(stem(node(g, 'a')));
  });

  it('insets a nested fragment inside its parent', async () => {
    const g = await geometryOf(d);
    const outer = node(g, 'outer');
    const inner = node(g, 'inner');
    expect(inner.x).toBeGreaterThan(outer.x);
    expect(inner.x + inner.w).toBeLessThan(outer.x + outer.w);
    expect(inner.y).toBeGreaterThanOrEqual(outer.y + TAB_H);
    expect(inner.y + inner.h).toBeLessThan(outer.y + outer.h);
  });

  it('puts each section rule between its messages', async () => {
    const g = await geometryOf(d);
    const [rule] = node(g, 'inner').sections ?? [];
    const m1 = edge(g, 'm1').points[0]?.y as number;
    const label2 = edge(g, 'm2').label as Rect;
    expect(rule).toBeGreaterThan(m1);
    expect(rule).toBeLessThan(label2.y);
  });

  it('draws an empty fragment after the last message', async () => {
    const g = await geometryOf(
      seq(
        [
          life('a'),
          life('b'),
          {
            id: 'f',
            label: 'loop',
            shape: 'fragment',
            messageRange: { from: 5, to: 5 },
          },
        ],
        [msg('m', 'a', 'b')]
      )
    );
    const f = node(g, 'f');
    expect(f.y).toBeGreaterThan(edge(g, 'm').points[0]?.y as number);
    expect(f.h).toBeGreaterThan(TAB_H);
  });

  it('notes fragments that cross', async () => {
    const out = await layout(
      seq(
        [
          life('a'),
          life('b'),
          { id: 'f', shape: 'fragment', messageRange: { from: 0, to: 1 } },
          { id: 'g', shape: 'fragment', messageRange: { from: 1, to: 2 } },
        ],
        [msg('m0', 'a', 'b'), msg('m1', 'b', 'a'), msg('m2', 'a', 'b')]
      )
    );
    expect(out.notes.map(n => [n.code, n.id])).toEqual([
      ['fragments-cross', 'g'],
    ]);
  });
});

describe('notes', () => {
  const d = seq(
    [
      life('a'),
      life('b'),
      life('c'),
      {
        id: 'n',
        label: 'about b and c',
        shape: 'note',
        messageRange: { from: 1, to: 1 },
      },
      {
        id: 'end',
        label: 'after it all',
        shape: 'note',
        messageRange: { from: 4, to: 4 },
      },
    ],
    [msg('m0', 'a', 'b', { label: 'x' }), msg('m1', 'b', 'c', { label: 'y' })]
  );

  it('covers the lifelines of the messages it spans', () => {
    const m = readSequence(
      d,
      prepare(d, testSizes(d), defaultShapeRegistry, [])
    );
    expect(noteCover(m, m.notes[0] as Note)).toEqual({
      first: 'b',
      last: 'c',
      side: 'over',
    });
    // A note after the last message covers that message's lifelines.
    expect(noteCover(m, m.notes[1] as Note)).toEqual({
      first: 'b',
      last: 'c',
      side: 'over',
    });
  });

  it('sits in a row of its own before its first message', async () => {
    const g = await geometryOf(d);
    const n = node(g, 'n');
    expect(n.y).toBeGreaterThan(edge(g, 'm0').points[0]?.y as number);
    expect(n.y + n.h).toBeLessThan((edge(g, 'm1').label as Rect).y);
    expect(n.x).toBeLessThan(stem(node(g, 'b')));
    expect(n.x + n.w).toBeGreaterThan(stem(node(g, 'c')));
    expect(node(g, 'end').y).toBeGreaterThan(
      edge(g, 'm1').points[0]?.y as number
    );
  });
});

describe('created and destroyed lifelines', () => {
  const d = seq(
    [life('a'), life('b', { createAt: 1, destroyAt: 2 }), life('c')],
    [
      msg('m0', 'a', 'c'),
      msg('m1', 'a', 'b', { label: 'new' }),
      msg('m2', 'a', 'b', { label: 'stop' }),
      msg('m3', 'a', 'c'),
    ]
  );

  it('puts the header on the creating message, which ends on it', async () => {
    const g = await geometryOf(d);
    const b = node(g, 'b');
    const [, end] = edge(g, 'm1').points;
    expect(b.y + b.h / 2).toBe(end?.y);
    expect(end?.x).toBe(b.x);
    expect(b.y).toBeGreaterThan(edge(g, 'm0').points[0]?.y as number);
  });

  it('ends the stem at the destroying message', async () => {
    const g = await geometryOf(d);
    const b = node(g, 'b');
    expect(b.y + b.h + (b.stem as number)).toBe(edge(g, 'm2').points[0]?.y);
  });
});

describe('boxes', () => {
  it('frames their lifelines for the whole height', async () => {
    const d = seq(
      [life('a', { group: 'box' }), life('b', { group: 'box' }), life('c')],
      [msg('m0', 'a', 'b'), msg('m1', 'b', 'c')],
      { groups: [{ id: 'box', label: 'Front end' }] }
    );
    const g = await geometryOf(d);
    const frame = g.groups.find(x => x.id === 'box') as Rect;
    const a = node(g, 'a');
    const c = node(g, 'c');
    expect(frame.x).toBe(a.x - FRAME_PADDING);
    expect(frame.y).toBe(0);
    expect(a.y).toBeGreaterThan(frame.y);
    expect(frame.y + frame.h).toBe(
      a.y + a.h + (a.stem as number) + FRAME_PADDING
    );
    expect(c.x).toBeGreaterThanOrEqual(frame.x + frame.w + HEADER_GAP);
  });
});

describe('author positions', () => {
  it('keeps the headers and rows of a placed diagram', async () => {
    const d = seq(
      [life('a', { x: 100, y: 50 }), life('b', { x: 400, y: 50 })],
      [msg('m0', 'a', 'b', { y: 200 }), msg('m1', 'b', 'a', { y: 300 })]
    );
    const out = await layout(d);
    if (!out.ok) throw new Error('not laid out');
    expect(out.notes).toEqual([]);
    expect(sequenceProblems(d, out.geometry, true)).toEqual([]);
    expect(node(out.geometry, 'a')).toMatchObject({ x: 100, y: 50 });
    expect(edge(out.geometry, 'm1').points[0]?.y).toBe(300);
  });
});

describe('what is not sequence content', () => {
  it('goes below the sequence, with its connectors', async () => {
    const d = seq(
      [life('a'), life('b'), { id: 'x', label: 'X' }, { id: 'y', label: 'Y' }],
      [msg('m', 'a', 'b'), { id: 'f', from: 'x', to: 'y', label: 'then' }]
    );
    const g = await geometryOf(d);
    const a = node(g, 'a');
    const x = node(g, 'x');
    expect(x.y).toBeGreaterThan(a.y + a.h + (a.stem as number));
    expect(edge(g, 'f').points.length).toBeGreaterThanOrEqual(2);
  });

  it('lays out a sequence document with nothing in it', async () => {
    const out = await layout(seq([], []));
    expect(out).toMatchObject({ ok: true, method: 'sequence' });
  });
});

describe('layout time', () => {
  it('lays out 10 lifelines and 200 messages quickly', async () => {
    const nodes = Array.from({ length: 10 }, (_, i) => life(`l${i}`));
    const edges = Array.from({ length: 200 }, (_, i) =>
      msg(`m${i}`, `l${i % 10}`, `l${(i * 7 + 3) % 10}`, {
        label: `message number ${i}`,
      })
    );
    for (let i = 0; i < 20; i++)
      nodes.push({
        id: `bar${i}`,
        shape: 'rect',
        w: 14,
        lifeline: `l${i % 10}`,
        messageRange: { from: i * 10, to: i * 10 + 5 },
      });
    for (let i = 0; i < 10; i++)
      nodes.push({
        id: `f${i}`,
        label: 'loop',
        shape: 'fragment',
        messageRange: { from: i * 20, to: i * 20 + 9 },
      });
    const d = seq(nodes, edges);
    const sizes = testSizes(d);
    const out = await layoutDoc(d, sizes, { elk: NO_ELK });
    // CPU time, the fastest of three runs, so a busy machine is not timed.
    const ms = await fastestAsync(() => layoutDoc(d, sizes, { elk: NO_ELK }), {
      runs: 3,
      warmUp: false,
    });
    expect(out.ok).toBe(true);
    if (out.ok) expect(sequenceProblems(d, out.geometry)).toEqual([]);
    expect(ms).toBeLessThan(500);
  });
});

describe('the checks', () => {
  it('catch a label on its line and headers on each other', async () => {
    const d = seq(
      [life('a'), life('b')],
      [msg('m0', 'a', 'b', { label: 'x' }), msg('m1', 'b', 'a')]
    );
    const g = await geometryOf(d);
    const bad: Geometry = JSON.parse(JSON.stringify(g));
    const b = bad.nodes.find(n => n.id === 'b') as NodeBox;
    b.x = (bad.nodes[0] as NodeBox).x + 10;
    const m0 = bad.edges.find(e => e.id === 'm0');
    if (m0?.label) m0.label.y += 20;
    const m1 = bad.edges.find(e => e.id === 'm1');
    if (m1) for (const p of m1.points) p.y = 0;
    const problems = sequenceProblems(d, bad);
    expect(problems).toContain('headers a and b overlap');
    expect(problems).toContain('label of m0 is not above its line');
    expect(problems).toContain('message m1 is not below message m0');
  });
});

describe('notes that name their lifelines', () => {
  const frame = (extra: DiagramNode[]) =>
    seq(
      [
        life('a'),
        life('b'),
        life('c'),
        {
          id: 'f',
          label: 'loop',
          shape: 'fragment',
          messageRange: { from: 0, to: 1 },
        },
        ...extra,
      ],
      [
        msg('m0', 'a', 'b', { label: 'x' }),
        msg('m1', 'b', 'a', { label: 'y' }),
        msg('m2', 'a', 'c', { label: 'z' }),
      ]
    );

  it('sit before message `to`, inside the fragments `from` is in', async () => {
    const g = await geometryOf(
      frame([
        {
          id: 'n',
          label: 'last inside',
          shape: 'note',
          lifeline: 'a',
          messageRange: { from: 1, to: 2 },
        },
      ])
    );
    const n = node(g, 'n');
    const f = node(g, 'f');
    expect(n.y).toBeGreaterThan(edge(g, 'm1').points[0]?.y as number);
    expect(n.y + n.h).toBeLessThan(f.y + f.h);
    expect(f.y + f.h).toBeLessThan((edge(g, 'm2').label as Rect).y);
  });

  it('sit outside every fragment after the last message', async () => {
    const g = await geometryOf(
      frame([
        {
          id: 'n',
          label: 'at the end',
          shape: 'note',
          lifeline: 'b',
          messageRange: { from: 3, to: 3 },
        },
      ])
    );
    expect(node(g, 'n').y).toBeGreaterThan(
      edge(g, 'm2').points[0]?.y as number
    );
  });

  it('stack in nodes order in the same place', async () => {
    const note = (id: string): DiagramNode => ({
      id,
      label: id,
      shape: 'note',
      lifeline: 'a',
      messageRange: { from: 2, to: 2 },
    });
    const g = await geometryOf(frame([note('n1'), note('n2')]));
    const n1 = node(g, 'n1');
    expect(node(g, 'n2').y).toBeGreaterThan(n1.y + n1.h);
  });

  it('cover a lifeline, two and those between, or sit beside one', () => {
    const d = frame([
      {
        id: 'over',
        shape: 'note',
        lifeline: 'b',
        messageRange: { from: 0, to: 0 },
      },
      {
        id: 'pair',
        shape: 'note',
        lifeline: 'c',
        lifelineTo: 'a',
        messageRange: { from: 0, to: 0 },
      },
      {
        id: 'right',
        shape: 'note',
        lifeline: 'b',
        noteSide: 'right',
        messageRange: { from: 0, to: 0 },
      },
      {
        id: 'both',
        shape: 'note',
        lifeline: 'a',
        lifelineTo: 'b',
        noteSide: 'left',
        messageRange: { from: 0, to: 0 },
      },
    ]);
    const m = readSequence(
      d,
      prepare(d, testSizes(d), defaultShapeRegistry, [])
    );
    const cover = (i: number) => noteCover(m, m.notes[i] as Note);
    expect(cover(0)).toEqual({ first: 'b', last: 'b', side: 'over' });
    expect(cover(1)).toEqual({ first: 'a', last: 'c', side: 'over' });
    expect(cover(2)).toEqual({ first: 'b', last: 'b', side: 'right' });
    expect(cover(3)).toEqual({ first: 'a', last: 'b', side: 'over' });
  });

  it('beside a lifeline stays clear of its stem', async () => {
    const g = await geometryOf(
      frame([
        {
          id: 'r',
          label: 'r',
          shape: 'note',
          lifeline: 'b',
          noteSide: 'right',
          messageRange: { from: 2, to: 2 },
        },
        {
          id: 'l',
          label: 'l',
          shape: 'note',
          lifeline: 'b',
          noteSide: 'left',
          messageRange: { from: 2, to: 2 },
        },
      ])
    );
    const x = stem(node(g, 'b'));
    expect(node(g, 'r').x).toBeGreaterThan(x);
    const l = node(g, 'l');
    expect(l.x + l.w).toBeLessThan(x);
  });
});

describe('sections as written', () => {
  const alt = (
    branches: { at: number; label: string }[],
    extra: DiagramNode[] = []
  ) =>
    seq(
      [
        life('a'),
        life('b'),
        {
          id: 'f',
          label: 'alt',
          shape: 'fragment',
          branches,
          messageRange: { from: 0, to: 1 },
        },
        ...extra,
      ],
      [
        msg('m0', 'a', 'b', { label: 'x' }),
        msg('m1', 'b', 'a', { label: 'y' }),
        msg('m2', 'a', 'b', { label: 'z' }),
      ]
    );

  it('give a section with no messages a row of its own', async () => {
    const g = await geometryOf(
      alt([
        { at: 1, label: 'else empty' },
        { at: 1, label: 'else full' },
        { at: 2, label: 'else last' },
      ])
    );
    const f = node(g, 'f');
    const [r1, r2, r3] = f.sections as number[];
    const m0 = edge(g, 'm0').points[0]?.y as number;
    const m1 = edge(g, 'm1').points[0]?.y as number;
    expect(r1).toBeGreaterThan(m0);
    expect(r2).toBeGreaterThan(r1 as number);
    expect(r2).toBeLessThan(m1);
    // The last section is empty: its rule is after the last message.
    expect(r3).toBeGreaterThan(m1);
    expect(r3).toBeLessThan(f.y + f.h);
  });

  it('draw a rule above the notes of its first message', async () => {
    const g = await geometryOf(
      alt(
        [{ at: 1, label: 'else' }],
        [
          {
            id: 'before',
            label: 'end of first',
            shape: 'note',
            lifeline: 'a',
            messageRange: { from: 0, to: 1 },
          },
          {
            id: 'after',
            label: 'start of second',
            shape: 'note',
            lifeline: 'a',
            messageRange: { from: 1, to: 1 },
          },
        ]
      )
    );
    const [rule] = node(g, 'f').sections as number[];
    const before = node(g, 'before');
    expect(before.y + before.h).toBeLessThan(rule as number);
    expect(node(g, 'after').y).toBeGreaterThan(rule as number);
  });
});

describe('fragments as written', () => {
  it('nest the earlier of two with the same range around the later', async () => {
    const g = await geometryOf(
      seq(
        [
          life('a'),
          life('b'),
          {
            id: 'outer',
            label: 'loop',
            shape: 'fragment',
            messageRange: { from: 0, to: 0 },
          },
          {
            id: 'inner',
            label: 'opt',
            shape: 'fragment',
            messageRange: { from: 0, to: 0 },
          },
        ],
        [msg('m0', 'a', 'b')]
      )
    );
    const outer = node(g, 'outer');
    const inner = node(g, 'inner');
    expect(inner.y).toBeGreaterThan(outer.y);
    expect(inner.x).toBeGreaterThan(outer.x);
  });

  it('leave no room for a tab on a highlighted band', async () => {
    const top = async (label: string) => {
      const g = await geometryOf(
        seq(
          [
            life('a'),
            life('b'),
            {
              id: 'f',
              label,
              shape: 'fragment',
              messageRange: { from: 0, to: 0 },
            },
          ],
          [msg('m0', 'a', 'b', { label: 'x' })]
        )
      );
      return (edge(g, 'm0').label as Rect).y - node(g, 'f').y;
    };
    expect(await top('')).toBeLessThan((await top('opt')) - TAB_H + 1);
  });

  it('are as wide as their measured guard and section labels', async () => {
    const d = seq(
      [
        life('a'),
        life('b'),
        {
          id: 'f',
          label: 'alt',
          shape: 'fragment',
          guard: 'g',
          branches: [{ at: 1, label: 's' }],
          messageRange: { from: 0, to: 1 },
        },
      ],
      [msg('m0', 'a', 'b'), msg('m1', 'b', 'a')]
    );
    const sizes = testSizes(d);
    const f = sizes.nodes.find(n => n.id === 'f');
    if (f) {
      f.guard = { w: 600, h: 18 };
      f.sections = [{ w: 300, h: 40 }];
    }
    const out = await layoutDoc(d, sizes, { elk: NO_ELK });
    if (!out.ok) throw new Error('not laid out');
    expect(sequenceProblems(d, out.geometry, false, sizes)).toEqual([]);
    const box = node(out.geometry, 'f');
    expect(box.w).toBeGreaterThanOrEqual(600);
    const [rule] = box.sections as number[];
    expect(
      (edge(out.geometry, 'm1').points[0]?.y as number) - (rule as number)
    ).toBeGreaterThan(40);
  });
});

describe('bars as written', () => {
  it('nest the one later in nodes inside the earlier', async () => {
    const g = await geometryOf(
      seq(
        [
          life('a'),
          life('b'),
          {
            id: 'late',
            shape: 'rect',
            lifeline: 'b',
            messageRange: { from: 0, to: 0 },
          },
          {
            id: 'later',
            shape: 'rect',
            lifeline: 'b',
            messageRange: { from: 0, to: 1 },
          },
        ],
        [msg('m0', 'a', 'b'), msg('m1', 'b', 'a')]
      )
    );
    expect(node(g, 'later').x - node(g, 'late').x).toBe(BAR_NEST);
  });
});

describe('creating and destroying after the last message', () => {
  it('puts the header and the end of the stem below everything', async () => {
    const g = await geometryOf(
      seq(
        [life('a'), life('b', { destroyAt: 1 }), life('c', { createAt: 1 })],
        [msg('m0', 'a', 'b')]
      )
    );
    const y = edge(g, 'm0').points[0]?.y as number;
    const b = node(g, 'b');
    expect(b.y + b.h + (b.stem as number)).toBeGreaterThan(y);
    expect(node(g, 'c').y).toBeGreaterThan(y);
  });
});
