import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../coerce/test-docs';
import type { Geometry } from '../geometry/types';
import type { ElkInstance } from '../layout/elk-types';
import { layoutDoc } from '../layout/layout-doc';
import { testSizes } from '../layout/test-sizes';
import type { DiagramDoc, DiagramEdge, DiagramNode, Id } from '../model/types';
import {
  autoLayout,
  autoLayoutRequest,
  autoLayoutSelection,
} from './auto-layout';
import { contextFor } from './model';
import { moveLifeline, sequenceOf } from './sequence';
import { respace, rowRooms } from './sequence-space';
import { doc, pure, undoable } from './test-commands';

const NO_ELK: ElkInstance = {
  layout() {
    throw new Error('ELK was asked');
  },
};

async function geometryOf(d: DiagramDoc, fresh = false): Promise<Geometry> {
  const out = await layoutDoc(d, testSizes(d), {
    elk: NO_ELK,
    ...(fresh ? { positions: 'fresh' as const } : {}),
  });
  if (!out.ok) throw new Error('not laid out');
  return out.geometry;
}

function life(id: string, extra: Partial<DiagramNode> = {}): DiagramNode {
  return { id, label: id, shape: 'lifeline', ...extra };
}

function msg(id: string, from: string, to: string): DiagramEdge {
  return { id, from, to, variant: 'message', label: id };
}

/** Each lifeline's tail across, by id. */
function stems(g: Geometry, d: DiagramDoc): Map<Id, number> {
  const out = new Map<Id, number>();
  for (const n of d.nodes) {
    if (n.shape !== 'lifeline') continue;
    const b = g.nodes.find(x => x.id === n.id);
    if (b) out.set(n.id, b.x + b.w / 2);
  }
  return out;
}

/** Each header's top, by id. */
function tops(g: Geometry): Map<Id, number> {
  return new Map(g.nodes.map(b => [b.id, b.y]));
}

/** Where a drag puts lifeline `id`: at turn `index`, its tail at `x`
 *  (`x` measured from the first lifeline that stays, which the region's
 *  origin keeps still), every other lifeline where it was drawn. */
async function dragged(
  d: DiagramDoc,
  id: Id,
  index: number,
  dx: number,
  drop?: number
): Promise<DiagramDoc> {
  const before = stems(await geometryOf(d), d);
  const trial = pure(d, moveLifeline, { id, index }).doc;
  const seq = sequenceOf(trial, id);
  if (!seq) throw new Error('no diagram');
  const auto = stems(await geometryOf(trial, true), trial);
  const sign = d.direction === 'RL' ? -1 : 1;
  const wanted = new Map(
    [...before].map(([k, x]) => [k, sign * (k === id ? x + dx : x)])
  );
  const rooms = rowRooms(
    seq.lifelines,
    new Map([...auto].map(([k, x]) => [k, sign * x])),
    wanted,
    false
  );
  return pure(d, moveLifeline, {
    id,
    index,
    rooms,
    ...(drop !== undefined ? { drop } : {}),
  }).doc;
}

const FOUR = doc({
  kind: 'sequence',
  nodes: [life('a'), life('b'), life('c'), life('d')],
  edges: [
    msg('m0', 'a', 'b'),
    msg('m1', 'b', 'c'),
    msg('m2', 'c', 'd'),
    msg('m3', 'd', 'a'),
  ],
});

describe('respace', () => {
  it('gives the moved part its room and takes it back from the next', () => {
    const row = [0, 37, 74, 111].map(auto => ({
      auto,
      wanted: auto,
      room: undefined,
    }));
    row[1] = { ...row[1], wanted: 47 } as (typeof row)[number];
    expect(respace(row, true)).toEqual([undefined, 10, -10, undefined]);
  });

  it('gives the part before a negative room none, so the negative counts', () => {
    const row = [
      { auto: 0, wanted: 0, room: undefined },
      { auto: 100, wanted: 100, room: undefined },
      { auto: 200, wanted: 150, room: undefined },
    ];
    expect(respace(row)).toEqual([undefined, 0, -50]);
  });

  it('keeps the room of a part that is not the first only where asked', () => {
    const row = [
      { auto: 0, wanted: 0, room: undefined },
      { auto: 100, wanted: 100, room: 0 },
      { auto: 200, wanted: 200, room: 0, automatic: true },
    ];
    expect(respace(row)).toEqual([undefined, 0, undefined]);
  });
});

describe('a lifeline dragged along the row', () => {
  it('moves only the dragged lifeline, in both directions of reading', async () => {
    for (const d of [FOUR, { ...FOUR, direction: 'RL' as const }]) {
      const before = stems(await geometryOf(d), d);
      const after = await dragged(d, 'b', 1, 60);
      const now = stems(await geometryOf(after), after);
      for (const [id, x] of before)
        expect(now.get(id), id).toBe(id === 'b' ? x + 60 : x);
    }
  });

  it('pulls a lifeline closer, leaving the others where they are', async () => {
    const before = stems(await geometryOf(FOUR), FOUR);
    const after = await dragged(FOUR, 'c', 2, -40);
    const now = stems(await geometryOf(after), after);
    for (const [id, x] of before)
      expect(now.get(id), id).toBe(id === 'c' ? x - 40 : x);
    expect(after.nodes.find(n => n.id === 'b')?.room).toBe(0);
  });

  it('takes another turn past a neighbour, the others staying', async () => {
    const before = stems(await geometryOf(FOUR), FOUR);
    const past = (before.get('c') as number) + 30 - (before.get('b') as number);
    const after = await dragged(FOUR, 'b', 2, past);
    expect(after.nodes.map(n => n.id)).toEqual(['a', 'c', 'b', 'd']);
    const now = stems(await geometryOf(after), after);
    for (const [id, x] of before)
      expect(now.get(id), id).toBe(id === 'b' ? x + past : x);
  });

  it('drops a header and nothing else', async () => {
    const g0 = await geometryOf(FOUR);
    const after = await dragged(FOUR, 'b', 1, 0, 30);
    const g1 = await geometryOf(after);
    for (const [id, y] of tops(g0))
      expect(tops(g1).get(id), id).toBe(id === 'b' ? y + 30 : y);
    expect(
      pure(after, moveLifeline, { id: 'b', drop: 0 }).doc.nodes[1]
    ).toEqual(life('b'));
  });

  it('keeps every other tail still for random drags', async () => {
    const rand = mulberry32(20261205);
    for (let i = 0; i < 40; i++) {
      const n = 3 + Math.floor(rand() * 4);
      const nodes = Array.from({ length: n }, (_, k) => life(`l${k}`));
      const edges = Array.from({ length: 2 + Math.floor(rand() * 6) }, (_, k) =>
        msg(`m${k}`, `l${Math.floor(rand() * n)}`, `l${Math.floor(rand() * n)}`)
      );
      const d = doc({ kind: 'sequence', nodes, edges });
      const id = `l${Math.floor(rand() * n)}`;
      const before = stems(await geometryOf(d), d);
      const x = before.get(id) as number;
      // Somewhere between two others, with room to spare on each side.
      const xs = [...before.values()].sort((a, b) => a - b);
      const slot = Math.floor(rand() * (xs.length - 1));
      const lo = xs[slot] as number;
      const hi = xs[slot + 1] as number;
      if (hi - lo < 80) continue;
      const to = lo + 40 + Math.floor(rand() * (hi - lo - 80));
      const index = xs.filter(v => v < to && v !== x).length;
      const after = await dragged(d, id, index, to - x);
      const now = stems(await geometryOf(after), after);
      const name = JSON.stringify({ d, id, to });
      // Measured from the first lifeline that stays, which a region's
      // origin holds still on the canvas.
      const anchor = after.nodes.find(l => l.id !== id)?.id as Id;
      const from = (m: Map<Id, number>, k: Id) =>
        (m.get(k) as number) - (m.get(anchor) as number);
      const moved = new Map(before);
      moved.set(id, to);
      for (const k of before.keys())
        expect(from(now, k), name).toBe(from(moved, k));
    }
  });

  it('is one undo step, and refuses a locked lifeline', () => {
    undoable(FOUR, moveLifeline, { id: 'b', rooms: { b: 20, c: -20 } });
    const locked = {
      ...FOUR,
      nodes: FOUR.nodes.map(n => (n.id === 'b' ? { ...n, locked: true } : n)),
    };
    expect(pure(locked, moveLifeline, { id: 'b', drop: 20 }).ops).toEqual([]);
  });

  it('stores where a region is drawn from', () => {
    const canvas = doc({
      groups: [
        { id: 'r', layout: { name: 'sequence' }, x: 10, y: 20, w: 400, h: 300 },
      ],
      nodes: FOUR.nodes.map(n => ({ ...n, group: 'r' })),
      edges: FOUR.edges,
    });
    const r = pure(canvas, moveLifeline, {
      id: 'a',
      origin: { x: -30, y: 20 },
    });
    expect(r.ops).toEqual([{ op: 'update', id: 'r', set: { x: -30, y: 20 } }]);
  });
});

describe('Auto layout of a sequence diagram spaced by hand', () => {
  const SPACED = doc({
    ...FOUR,
    nodes: FOUR.nodes.map(n =>
      n.id === 'b'
        ? { ...n, room: 40, drop: 20, stem: 300 }
        : n.id === 'c'
          ? { ...n, room: -40 }
          : n
    ),
    edges: FOUR.edges.map(e => (e.id === 'm1' ? { ...e, room: 30 } : e)),
  });

  it('asks for no layout, and gives back every room, drop and tail', async () => {
    const req = autoLayoutRequest(contextFor(SPACED), true);
    expect(req?.nodes).toEqual([]);
    const out = pure(SPACED, autoLayout, { places: {} }).doc;
    expect(out).toEqual(FOUR);
    expect(stems(await geometryOf(out), out)).toEqual(
      stems(await geometryOf(FOUR), FOUR)
    );
    undoable(SPACED, autoLayout, { places: {} });
  });

  it('asks for nothing where nothing is spaced', () => {
    expect(autoLayoutRequest(contextFor(FOUR), true)).toBeNull();
    expect(pure(FOUR, autoLayout, { places: {} }).ops).toEqual([]);
  });

  it('gives back only what is selected, and keeps what is locked', () => {
    const out = pure(
      SPACED,
      autoLayoutSelection,
      { places: {} },
      { selection: ['b', 'm1'] }
    ).doc;
    expect(out.nodes.find(n => n.id === 'b')).toEqual(life('b'));
    expect(out.nodes.find(n => n.id === 'c')?.room).toBe(-40);
    expect(out.edges.find(e => e.id === 'm1')?.room).toBeUndefined();
    const locked = {
      ...SPACED,
      nodes: SPACED.nodes.map(n => (n.id === 'b' ? { ...n, locked: true } : n)),
    };
    const kept = pure(locked, autoLayout, { places: {} }).doc;
    expect(kept.nodes.find(n => n.id === 'b')?.room).toBe(40);
    expect(kept.nodes.find(n => n.id === 'c')?.room).toBeUndefined();
  });

  it('gives back the spacing of a region that is selected', () => {
    const canvas = doc({
      groups: [
        { id: 'r', layout: { name: 'sequence' }, x: 10, y: 20, w: 400, h: 300 },
      ],
      nodes: SPACED.nodes.map(n => ({ ...n, group: 'r' })),
      edges: SPACED.edges,
    });
    const req = autoLayoutRequest(
      contextFor(canvas, { selection: ['r'] }),
      false
    );
    expect(req?.nodes).toEqual([]);
    const out = pure(
      canvas,
      autoLayoutSelection,
      { places: {} },
      { selection: ['r'] }
    ).doc;
    expect(out.nodes.every(n => n.room === undefined)).toBe(true);
    expect(out.groups?.[0]).toMatchObject({ x: 10, y: 20 });
  });
});
