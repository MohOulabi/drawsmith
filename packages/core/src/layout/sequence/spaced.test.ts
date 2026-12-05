import { describe, expect, it } from 'vitest';

import { coerceDoc } from '../../coerce/coerce';
import { mulberry32, type Rand } from '../../coerce/test-docs';
import { asReader } from '../../coerce/test-reader';
import type { Geometry, NodeBox, Rect } from '../../geometry/types';
import { sequenceSnap } from '../../model/sequence-snap';
import type { DiagramDoc, DiagramEdge, DiagramNode } from '../../model/types';
import { here, listFiles, readText } from '../../schema/test-files';
import type { ElkInstance } from '../elk-types';
import { type LayoutDocResult, layoutDoc } from '../layout-doc';
import { testSizes } from '../test-sizes';
import { BAR_MIN_H, BAR_PAD, LEAST_STEM_GAP, LOOP_H } from './metrics';
import { sequenceProblems } from './test-checks';

/* A sequence diagram a person spaced by hand: `room` on a message or a
   lifeline, `drop` on a header, and a tail that never ends above the last
   thing on it. */

const NO_ELK: ElkInstance = {
  layout() {
    throw new Error('ELK was asked');
  },
};

async function layout(
  d: DiagramDoc,
  positions?: 'fresh'
): Promise<LayoutDocResult> {
  return layoutDoc(d, testSizes(d), {
    elk: NO_ELK,
    ...(positions ? { positions } : {}),
  });
}

async function geometryOf(d: DiagramDoc, positions?: 'fresh') {
  const out = await layout(d, positions);
  if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
  expect(out.method).toBe('sequence');
  return out.geometry;
}

function life(id: string, extra: Partial<DiagramNode> = {}): DiagramNode {
  return { id, label: id, shape: 'lifeline', ...extra };
}

function msg(
  id: string,
  from: string,
  to: string,
  extra: Partial<DiagramEdge> = {}
): DiagramEdge {
  return { id, from, to, variant: 'message', label: id, ...extra };
}

function seq(
  nodes: DiagramNode[],
  edges: DiagramEdge[],
  extra: Partial<DiagramDoc> = {}
): DiagramDoc {
  return { version: 1, kind: 'sequence', nodes, edges, ...extra };
}

function node(g: Geometry, id: string): NodeBox {
  const found = g.nodes.find(n => n.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
}

/** The line of each message, by id. */
function lines(g: Geometry): Map<string, number> {
  return new Map(g.edges.map(e => [e.id, e.points[0]?.y as number]));
}

/** Each lifeline's stem across, by id. */
function stems(g: Geometry, d: DiagramDoc): Map<string, number> {
  return new Map(
    d.nodes
      .filter(n => n.shape === 'lifeline')
      .map(n => {
        const b = node(g, n.id);
        return [n.id, b.x + b.w / 2];
      })
  );
}

/** `d` with `patch` laid over the element `id`. */
function withField(
  d: DiagramDoc,
  id: string,
  patch: Partial<DiagramNode> & Partial<DiagramEdge>
): DiagramDoc {
  return {
    ...d,
    nodes: d.nodes.map(n => (n.id === id ? { ...n, ...patch } : n)),
    edges: d.edges.map(e => (e.id === id ? { ...e, ...patch } : e)),
  };
}

/** Six one-line messages between two lifelines. */
function six(): DiagramDoc {
  return seq(
    [life('a'), life('b')],
    ['m0', 'm1', 'm2', 'm3', 'm4', 'm5'].map((id, i) =>
      msg(id, i % 2 ? 'b' : 'a', i % 2 ? 'a' : 'b')
    )
  );
}

/** A random sequence diagram: lifelines, messages between them and to
 *  themselves, and sometimes a fragment, a bar and a note. */
function randomDoc(rand: Rand): DiagramDoc {
  const n = 2 + Math.floor(rand() * 4);
  const k = 2 + Math.floor(rand() * 9);
  const nodes: DiagramNode[] = [];
  for (let i = 0; i < n; i++) nodes.push(life(`l${i}`));
  const edges: DiagramEdge[] = [];
  for (let i = 0; i < k; i++) {
    const a = Math.floor(rand() * n);
    const b = rand() < 0.15 ? a : Math.floor(rand() * n);
    edges.push(
      msg(`m${i}`, `l${a}`, `l${b}`, rand() < 0.3 ? { label: '' } : {})
    );
  }
  const span = () => {
    const a = Math.floor(rand() * k);
    return { from: a, to: Math.min(k - 1, a + Math.floor(rand() * 3)) };
  };
  if (rand() < 0.5)
    nodes.push({
      id: 'frag',
      label: 'loop',
      shape: 'fragment',
      messageRange: span(),
    });
  if (rand() < 0.5) {
    const range = span();
    const on = edges[range.from] as DiagramEdge;
    nodes.push({
      id: 'bar',
      label: '',
      shape: 'rect',
      lifeline: on.to,
      messageRange: range,
    });
  }
  if (rand() < 0.4)
    nodes.push({
      id: 'note',
      label: 'a note',
      shape: 'note',
      lifeline: 'l0',
      messageRange: span(),
    });
  return seq(nodes, edges, rand() < 0.3 ? { direction: 'RL' } : {});
}

describe('absent is today', () => {
  it('draws a document whose spacing is all none as one with no spacing', async () => {
    const d = six();
    const zero = seq(
      d.nodes.map(n => ({ ...n, room: 0 })),
      d.edges.map(e => ({ ...e, room: 0 }))
    );
    expect(await geometryOf(zero)).toEqual(await geometryOf(d));
  });

  it('draws the fixtures with spacing left out as they are', async () => {
    const files = listFiles(here('../layout/sequence/fixtures'), '.json');
    for (const file of files) {
      const d = JSON.parse(readText(file)) as DiagramDoc;
      const spaced = {
        ...d,
        nodes: d.nodes.map(n => ({ ...n, room: 40, drop: 20 })),
        edges: d.edges.map(e => ({ ...e, room: 30 })),
      };
      expect(await geometryOf(spaced, 'fresh'), file).toEqual(
        await geometryOf(d, 'fresh')
      );
    }
  });
});

describe('room down the page', () => {
  it('moves the message and every one after it by exactly its room', async () => {
    const d = six();
    const before = lines(await geometryOf(d));
    const after = lines(await geometryOf(withField(d, 'm2', { room: 50 })));
    for (const [id, y] of before)
      expect(after.get(id)).toBe(id < 'm2' ? y : y + 50);
  });

  it('keeps the other messages still when one is nudged and the next takes it back', async () => {
    const d = six();
    const before = lines(await geometryOf(d));
    const nudged = withField(withField(d, 'm1', { room: 10 }), 'm2', {
      room: -10,
    });
    const after = lines(await geometryOf(nudged));
    for (const [id, y] of before)
      expect(after.get(id)).toBe(id === 'm1' ? y + 10 : y);
  });

  it('gives less than none only after a message that has room', async () => {
    const d = six();
    const before = lines(await geometryOf(d));
    const alone = lines(await geometryOf(withField(d, 'm3', { room: -20 })));
    expect(alone).toEqual(before);
    const paired = withField(withField(d, 'm2', { room: 0 }), 'm3', {
      room: -20,
    });
    const after = lines(await geometryOf(paired));
    expect(after.get('m2')).toBe(before.get('m2'));
    expect(after.get('m3')).toBe((before.get('m3') as number) - 20);
  });

  it('draws a message level with the one before it at the most, never above', async () => {
    const d = withField(withField(six(), 'm2', { room: 0 }), 'm3', {
      room: -1000,
    });
    const g = await geometryOf(d);
    const after = lines(g);
    expect(after.get('m3')).toBe(after.get('m2'));
    expect((after.get('m4') as number) > (after.get('m3') as number)).toBe(
      true
    );
    expect(sequenceProblems(d, g)).toEqual([]);
  });

  it('gives a message added between a close pair its full space', async () => {
    const d = withField(withField(six(), 'm2', { room: 0 }), 'm3', {
      room: -1000,
    });
    const added: DiagramDoc = {
      ...d,
      edges: [...d.edges.slice(0, 3), msg('x', 'a', 'b'), ...d.edges.slice(3)],
    };
    const g = await geometryOf(added);
    expect(sequenceProblems(added, g)).toEqual([]);
    const after = lines(g);
    const row = (after.get('x') as number) - (after.get('m2') as number);
    expect(row).toBeGreaterThan(0);
    expect((after.get('m3') as number) - (after.get('x') as number)).toBe(row);
  });

  it('keeps a loop on the messages it holds when the next one is moved far down', async () => {
    const d = seq(
      [
        life('a'),
        life('b'),
        {
          id: 'loop',
          label: 'loop',
          shape: 'fragment',
          messageRange: { from: 1, to: 2 },
        },
      ],
      [msg('m0', 'a', 'b'), msg('m1', 'b', 'a'), msg('m2', 'a', 'b')].concat(
        msg('m3', 'b', 'a')
      )
    );
    const g0 = await geometryOf(d);
    const g1 = await geometryOf(withField(d, 'm3', { room: 300 }));
    expect(node(g1, 'loop')).toEqual(node(g0, 'loop'));
    expect(lines(g1).get('m3')).toBe((lines(g0).get('m3') as number) + 300);
    const g2 = await geometryOf(withField(d, 'm1', { room: 40 }));
    const loop = node(g0, 'loop');
    expect(node(g2, 'loop')).toEqual({ ...loop, y: loop.y + 40 });
  });
});

describe('room along the row', () => {
  it('moves the lifeline and every one after it by exactly its room', async () => {
    const d = seq(
      [life('a'), life('b'), life('c'), life('d')],
      [msg('m0', 'a', 'b'), msg('m1', 'c', 'd')]
    );
    const before = stems(await geometryOf(d), d);
    const spaced = withField(d, 'c', { room: 60 });
    const after = stems(await geometryOf(spaced), spaced);
    for (const [id, x] of before)
      expect(after.get(id)).toBe(id < 'c' ? x : x + 60);
  });

  it('counts room from the lifeline before it in the document when read right to left', async () => {
    const d = seq(
      [life('a'), life('b'), life('c')],
      [msg('m0', 'a', 'b'), msg('m1', 'b', 'c')],
      { direction: 'RL' }
    );
    const before = stems(await geometryOf(d), d);
    const spaced = withField(d, 'b', { room: 60 });
    const after = stems(await geometryOf(spaced), spaced);
    const gap = (s: Map<string, number>, x: string, y: string) =>
      (s.get(x) as number) - (s.get(y) as number);
    expect(gap(after, 'a', 'b')).toBe(gap(before, 'a', 'b') + 60);
    expect(gap(after, 'b', 'c')).toBe(gap(before, 'b', 'c'));
  });

  it('never brings two tails closer than a bar is wide', async () => {
    const d = seq(
      [life('a'), life('b', { room: 0 }), life('c', { room: -10_000 })],
      [msg('m0', 'a', 'b')]
    );
    const s = stems(await geometryOf(d), d);
    expect((s.get('c') as number) - (s.get('b') as number)).toBe(
      LEAST_STEM_GAP
    );
  });
});

describe('a dropped header', () => {
  it('moves that header and nothing else', async () => {
    const d = six();
    const g0 = await geometryOf(d);
    const g1 = await geometryOf(withField(d, 'b', { drop: 30 }));
    expect(node(g1, 'b').y).toBe(node(g0, 'b').y + 30);
    expect(node(g1, 'a')).toEqual(node(g0, 'a'));
    expect(lines(g1)).toEqual(lines(g0));
    expect(node(g1, 'b').y + node(g1, 'b').h + (node(g1, 'b').stem ?? 0)).toBe(
      node(g0, 'b').y + node(g0, 'b').h + (node(g0, 'b').stem ?? 0)
    );
  });

  it('moves a header above the top row by less than none', async () => {
    const d = six();
    const g0 = await geometryOf(d);
    const g1 = await geometryOf(withField(d, 'b', { drop: -30 }));
    const shift = (g: Geometry) => node(g, 'a').y - node(g, 'b').y;
    expect(shift(g1) - shift(g0)).toBe(30);
    const first = (g: Geometry) =>
      (lines(g).get('m0') as number) - node(g, 'a').y;
    expect(first(g1)).toBe(first(g0));
  });

  it('is not read for a lifeline a message creates', async () => {
    const d = seq(
      [life('a'), life('b', { createAt: 1 })],
      [msg('m0', 'a', 'a'), msg('m1', 'a', 'b'), msg('m2', 'b', 'a')]
    );
    expect(await geometryOf(withField(d, 'b', { drop: 80 }))).toEqual(
      await geometryOf(d)
    );
  });
});

describe('a tail', () => {
  it('reaches the last message on its lifeline however short it is set', async () => {
    const d = withField(six(), 'a', { stem: 30 });
    const g = await geometryOf(d);
    const a = node(g, 'a');
    expect(a.y + a.h + (a.stem ?? 0)).toBe(lines(g).get('m5'));
  });

  it('keeps a length set longer than that', async () => {
    const g = await geometryOf(withField(six(), 'a', { stem: 600 }));
    expect(node(g, 'a').stem).toBe(600);
  });

  it('reaches the bottom of its last bar and of a loop to itself', async () => {
    const d = seq(
      [
        life('a', { stem: 1 }),
        life('b', { stem: 1 }),
        {
          id: 'bar',
          label: '',
          shape: 'rect',
          lifeline: 'b',
          messageRange: { from: 1, to: 1 },
        },
      ],
      [msg('m0', 'a', 'b'), msg('m1', 'a', 'b'), msg('m2', 'a', 'a')]
    );
    const g = await geometryOf(d);
    const end = (id: string) => {
      const b = node(g, id);
      return b.y + b.h + (b.stem ?? 0);
    };
    const bar = node(g, 'bar');
    expect(end('b')).toBe(bar.y + bar.h);
    expect(bar.h).toBe(BAR_MIN_H);
    expect(bar.y).toBe((lines(g).get('m1') as number) - BAR_PAD);
    expect(end('a')).toBe((lines(g).get('m2') as number) + LOOP_H);
  });

  it('ends where the tail handle stops', async () => {
    const d = seq(
      [
        life('a', { stem: 1 }),
        life('b', { stem: 1 }),
        {
          id: 'bar',
          label: '',
          shape: 'rect',
          lifeline: 'b',
          messageRange: { from: 0, to: 2 },
        },
      ],
      [msg('m0', 'a', 'b'), msg('m1', 'b', 'b'), msg('m2', 'b', 'a')]
    );
    const g = await geometryOf(d);
    for (const id of ['a', 'b']) {
      const head = node(g, id);
      const boxes: Record<string, Rect> = {};
      for (const b of g.nodes) boxes[b.id] = b;
      const drawn = {
        boxes,
        lines: Object.fromEntries(g.edges.map(e => [e.id, e.points])),
      };
      const snapped = sequenceSnap(d, { kind: 'tail', id, length: 0 }, drawn);
      expect(snapped.length, id).toBe(head.stem);
      expect(snapped.stop, id).not.toBeNull();
    }
  });
});

describe('a document laid out afresh or placed by its author', () => {
  it('leaves out room and drops when laid out afresh, and keeps the tail', async () => {
    const d = withField(six(), 'a', { stem: 600 });
    const spaced = withField(withField(d, 'm2', { room: 40 }), 'b', {
      drop: 20,
      room: 80,
    });
    expect(await geometryOf(spaced, 'fresh')).toEqual(await geometryOf(d));
  });

  it('leaves out room and drops when every place is given', async () => {
    const file = here('../layout/sequence/fixtures/placed-fragments.json');
    const d = JSON.parse(readText(file)) as DiagramDoc;
    const spaced = {
      ...d,
      nodes: d.nodes.map(n => ({ ...n, room: 40, drop: 20 })),
      edges: d.edges.map(e => ({ ...e, room: 30 })),
    };
    expect(await geometryOf(spaced)).toEqual(await geometryOf(d));
  });
});

describe('an older reader', () => {
  it('keeps room and drop, and draws the grid with no warning', async () => {
    const d = withField(withField(six(), 'm2', { room: 40 }), 'b', {
      drop: 20,
      room: 80,
    });
    const read = asReader(
      { forget: ['node.room', 'node.drop', 'edge.room'] },
      () => coerceDoc(d)
    );
    expect(read.notes.map(n => n.code)).toEqual([
      'kept-unknown-field',
      'kept-unknown-field',
      'kept-unknown-field',
    ]);
    expect(read.doc.nodes[1]?.meta).toEqual({
      $drawsmith: { room: 80, drop: 20 },
    });
    const out = await layout(read.doc);
    if (!out.ok) throw new Error('not laid out');
    expect(out.notes).toEqual([]);
    const plain = await geometryOf(six());
    expect(out.geometry).toEqual(plain);
    const back = coerceDoc(JSON.parse(JSON.stringify(read.doc)));
    expect(back.doc).toEqual(d);
  });
});

describe('random diagrams spaced by hand', () => {
  it('keep every check when spaced wider, and when a message is added', async () => {
    const rand = mulberry32(20261205);
    for (let i = 0; i < 120; i++) {
      const d = randomDoc(rand);
      const wide: DiagramDoc = {
        ...d,
        nodes: d.nodes.map(n =>
          rand() < 0.4 ? { ...n, room: Math.floor(rand() * 90) } : n
        ),
        edges: d.edges.map(e =>
          rand() < 0.4 ? { ...e, room: Math.floor(rand() * 90) } : e
        ),
      };
      const name = JSON.stringify(wide);
      expect(sequenceProblems(wide, await geometryOf(wide)), name).toEqual([]);
      const at = Math.floor(rand() * (wide.edges.length + 1));
      const added: DiagramDoc = {
        ...wide,
        edges: [
          ...wide.edges.slice(0, at),
          msg('added', 'l0', 'l1'),
          ...wide.edges.slice(at),
        ],
      };
      expect(sequenceProblems(added, await geometryOf(added)), name).toEqual(
        []
      );
    }
  });

  it('never draw a later message above an earlier one, or two tails closer than a bar', async () => {
    const rand = mulberry32(5);
    for (let i = 0; i < 160; i++) {
      const d = randomDoc(rand);
      const any = (): number => Math.floor(rand() * 400) - 250;
      const spaced: DiagramDoc = {
        ...d,
        nodes: d.nodes.map(n =>
          rand() < 0.5 ? { ...n, room: any(), drop: any() } : n
        ),
        edges: d.edges.map(e => (rand() < 0.6 ? { ...e, room: any() } : e)),
      };
      const g = await geometryOf(spaced);
      const name = JSON.stringify(spaced);
      expect(sequenceProblems(spaced, g), name).toEqual([]);
      const ys = spaced.edges.map(e => lines(g).get(e.id) as number);
      for (let k = 1; k < ys.length; k++)
        expect(ys[k] as number, name).toBeGreaterThanOrEqual(
          ys[k - 1] as number
        );
      const order = spaced.nodes.filter(n => n.shape === 'lifeline');
      if (spaced.direction === 'RL') order.reverse();
      const xs = order.map(n => stems(g, spaced).get(n.id) as number);
      for (let k = 1; k < xs.length; k++)
        expect((xs[k] as number) - (xs[k - 1] as number)).toBeGreaterThan(
          LEAST_STEM_GAP - 0.01
        );
    }
  });
});
