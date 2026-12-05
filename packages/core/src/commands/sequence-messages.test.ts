import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../coerce/test-docs';
import type { Geometry } from '../geometry/types';
import type { ElkInstance } from '../layout/elk-types';
import { layoutDoc } from '../layout/layout-doc';
import { testSizes } from '../layout/test-sizes';
import type { DiagramDoc, DiagramEdge, DiagramNode, Id } from '../model/types';
import { contextFor } from './model';
import {
  addMessage,
  type FragmentEdge,
  followingSelection,
  moveMessage,
  sequenceOf,
} from './sequence';
import { rowRooms } from './sequence-space';
import { doc, pure, undoable } from './test-commands';

const NO_ELK: ElkInstance = {
  layout() {
    throw new Error('ELK was asked');
  },
};

async function geometryOf(d: DiagramDoc): Promise<Geometry> {
  const out = await layoutDoc(d, testSizes(d), { elk: NO_ELK });
  if (!out.ok) throw new Error('not laid out');
  return out.geometry;
}

/** Each message's line, by id. */
function lines(g: Geometry, d: DiagramDoc): Map<Id, number> {
  const ids = new Set(
    d.edges.filter(e => e.variant === 'message').map(e => e.id)
  );
  const out = new Map<Id, number>();
  for (const e of g.edges) {
    const y = e.points[0]?.y;
    if (ids.has(e.id) && y !== undefined) out.set(e.id, y);
  }
  return out;
}

/** `d` with every message's room taken out. */
function bare(d: DiagramDoc): DiagramDoc {
  return {
    ...d,
    edges: d.edges.map(e => {
      const { room: _r, ...rest } = e;
      return rest;
    }),
  };
}

function life(id: string): DiagramNode {
  return { id, label: id, shape: 'lifeline' };
}

function msg(
  id: string,
  from: string,
  to: string,
  extra: Partial<DiagramEdge> = {}
): DiagramEdge {
  return { id, from, to, variant: 'message', label: id, ...extra };
}

/** Where a drag puts message `id`: at turn `index`, its line at `y`, every
 *  other message where it was drawn. */
async function dragged(
  d: DiagramDoc,
  id: Id,
  index: number,
  y: number,
  fragments?: Record<Id, FragmentEdge>
): Promise<DiagramDoc> {
  const before = lines(await geometryOf(d), d);
  const turned = pure(d, moveMessage, {
    id,
    index,
    ...(fragments ? { fragments } : {}),
  }).doc;
  const seq = sequenceOf(turned, id);
  if (!seq) throw new Error('no diagram');
  const auto = lines(await geometryOf(bare(turned)), turned);
  const wanted = new Map(before);
  wanted.set(id, y);
  const rooms = rowRooms(seq.messages, auto, wanted, true);
  return pure(d, moveMessage, {
    id,
    index,
    rooms,
    ...(fragments ? { fragments } : {}),
  }).doc;
}

/** Case 3: a call, its reply, a bar on the callee over both, and a
 *  message after. */
const CALL = doc({
  kind: 'sequence',
  nodes: [
    life('A'),
    life('B'),
    {
      id: 'bar',
      label: '',
      shape: 'rect',
      lifeline: 'B',
      messageRange: { from: 2, to: 3 },
    },
  ],
  edges: [
    msg('m0', 'A', 'B'),
    msg('m1', 'B', 'A'),
    msg('m2', 'A', 'B'),
    msg('m3', 'B', 'A', { messageType: 'return' }),
    msg('m4', 'A', 'B'),
  ],
});

/** Case 4: a loop round two messages, one before it and one after. */
const LOOP = doc({
  kind: 'sequence',
  nodes: [
    life('A'),
    life('B'),
    {
      id: 'loop',
      label: 'loop',
      shape: 'fragment',
      messageRange: { from: 1, to: 2 },
    },
  ],
  edges: [
    msg('m0', 'A', 'B'),
    msg('m1', 'B', 'A'),
    msg('m2', 'A', 'B'),
    msg('m3', 'B', 'A', { label: 'Ship' }),
  ],
});

describe('case 3: a call dragged level with its reply', () => {
  it('keeps the order, and the bar over both', async () => {
    const was = lines(await geometryOf(CALL), CALL);
    const reply = was.get('m3') as number;
    const after = await dragged(CALL, 'm2', 2, reply);
    expect(after.edges.map(e => e.id)).toEqual(['m0', 'm1', 'm2', 'm3', 'm4']);
    const gap = reply - (was.get('m2') as number);
    expect(after.edges[2]?.room).toBe(gap);
    expect(after.edges[3]?.room).toBe(-gap);
    expect(after.nodes[2]?.messageRange).toEqual({ from: 2, to: 3 });
    const now = lines(await geometryOf(after), after);
    expect(now.get('m2')).toBe(reply);
    expect(now.get('m3')).toBe(reply);
    expect(now.get('m4')).toBe(was.get('m4'));
  });

  it('means the same when the reply is dragged up to the call', async () => {
    const was = lines(await geometryOf(CALL), CALL);
    const call = was.get('m2') as number;
    const after = await dragged(CALL, 'm3', 3, call);
    expect(after.edges.map(e => e.id)).toEqual(['m0', 'm1', 'm2', 'm3', 'm4']);
    expect(after.edges[2]?.room).toBe(0);
    expect(after.edges[3]?.room).toBeLessThan(0);
    const now = lines(await geometryOf(after), after);
    expect(now.get('m2')).toBe(call);
    expect(now.get('m3')).toBe(call);
    expect(now.get('m4')).toBe(was.get('m4'));
  });

  it('gives a message added between them full space after it', async () => {
    const was = lines(await geometryOf(CALL), CALL);
    const level = await dragged(CALL, 'm2', 2, was.get('m3') as number);
    const added = pure(level, addMessage, {
      from: 'A',
      to: 'B',
      index: 3,
      edge: { id: 'x' },
    }).doc;
    const now = lines(await geometryOf(added), added);
    const order = ['m2', 'x', 'm3'].map(k => now.get(k) as number);
    expect(order[1]).toBeGreaterThan(order[0] as number);
    expect(order[2]).toBeGreaterThan(order[1] as number);
  });
});

describe('case 4: the message after a loop', () => {
  it('moves far down alone, the loop staying', async () => {
    const g0 = await geometryOf(LOOP);
    const was = lines(g0, LOOP);
    const after = await dragged(LOOP, 'm3', 3, (was.get('m3') as number) + 300);
    expect(after.edges[3]?.room).toBe(300);
    const g1 = await geometryOf(after);
    const box = (g: Geometry) => g.nodes.find(n => n.id === 'loop');
    expect(box(g1)).toEqual(box(g0));
    expect(lines(g1, after).get('m3')).toBe((was.get('m3') as number) + 300);
  });

  it('comes close under the loop, outside it', async () => {
    const g0 = await geometryOf(LOOP);
    const loop = g0.nodes.find(n => n.id === 'loop');
    if (!loop) throw new Error('no loop');
    const bottom = loop.y + loop.h;
    const after = await dragged(LOOP, 'm3', 3, bottom + 10);
    expect(after.edges[2]?.room).toBe(0);
    expect(after.edges[3]?.room).toBeLessThan(0);
    const g1 = await geometryOf(after);
    expect(g1.nodes.find(n => n.id === 'loop')).toEqual(loop);
    expect(lines(g1, after).get('m3')).toBe(bottom + 10);
    expect(after.nodes[2]?.messageRange).toEqual({ from: 1, to: 2 });
  });

  it('joins the loop inside its box, and leaves it again', async () => {
    const g0 = await geometryOf(LOOP);
    const was = lines(g0, LOOP);
    const loop = g0.nodes.find(n => n.id === 'loop');
    if (!loop) throw new Error('no loop');
    const y = Math.round(((was.get('m2') as number) + loop.y + loop.h) / 2);
    const inside = await dragged(LOOP, 'm3', 3, y, { loop: 'in' });
    expect(inside.nodes[2]?.messageRange).toEqual({ from: 1, to: 3 });
    const g1 = await geometryOf(inside);
    expect(lines(g1, inside).get('m3')).toBe(y);
    const box = g1.nodes.find(n => n.id === 'loop');
    expect((box?.y ?? 0) + (box?.h ?? 0)).toBeGreaterThan(y);
    const out = pure(inside, moveMessage, {
      id: 'm3',
      fragments: { loop: 'out' },
    }).doc;
    expect(out.nodes[2]?.messageRange).toEqual({ from: 1, to: 2 });
  });

  it('takes nothing in or out where it is not at the edge', () => {
    const r = pure(LOOP, moveMessage, {
      id: 'm0',
      fragments: { loop: 'in' },
    });
    // m0 is just before the loop's first: it is taken in at the top.
    expect(r.doc.nodes[2]?.messageRange).toEqual({ from: 0, to: 2 });
    const kept = pure(LOOP, moveMessage, {
      id: 'm1',
      fragments: { loop: 'in' },
    });
    expect(kept.ops).toEqual([]);
  });
});

describe('several messages moved together', () => {
  it('is one step named by all of them', () => {
    undoable(CALL, moveMessage, {
      id: 'm0',
      index: 2,
      others: [{ id: 'm1', index: 4 }],
      rooms: { m0: 20 },
    });
    const r = pure(CALL, moveMessage, {
      id: 'm0',
      index: 1,
      others: [{ id: 'm4', index: 0 }],
    });
    expect(r.doc.edges.map(e => e.id)).toEqual(['m4', 'm1', 'm0', 'm2', 'm3']);
  });

  it('takes along what covered only them', () => {
    const r = undoable(LOOP, moveMessage, {
      id: 'm2',
      index: 3,
      others: [{ id: 'm1', index: 2 }],
    });
    expect(r.doc.edges.map(e => e.id)).toEqual(['m0', 'm3', 'm1', 'm2']);
    expect(r.doc.nodes[2]?.messageRange).toEqual({ from: 2, to: 3 });
  });

  it('ends a range on the messages it is told to', () => {
    const alone = pure(LOOP, moveMessage, { id: 'm2', index: 3 });
    expect(alone.doc.nodes[2]?.messageRange).toEqual({ from: 1, to: 1 });
    const held = undoable(LOOP, moveMessage, {
      id: 'm2',
      index: 3,
      ranges: { loop: { from: 'm1', to: 'm2' } },
    });
    expect(held.doc.edges.map(e => e.id)).toEqual(['m0', 'm1', 'm3', 'm2']);
    expect(held.doc.nodes[2]?.messageRange).toEqual({ from: 1, to: 3 });
  });
});

describe('followingSelection', () => {
  it('adds every message from the first selected on, and what starts there', () => {
    expect(followingSelection(CALL, ['m2'])).toEqual(['m2', 'bar', 'm3', 'm4']);
    expect(followingSelection(CALL, ['m4'])).toBeNull();
    expect(followingSelection(CALL, ['A'])).toBeNull();
  });
});

describe('lines never go up as turns go up', () => {
  it('holds after every command, whatever room it writes', async () => {
    const rand = mulberry32(20261206);
    const pick = <T>(xs: readonly T[]): T =>
      xs[Math.floor(rand() * xs.length)] as T;
    for (let i = 0; i < 60; i++) {
      const n = 2 + Math.floor(rand() * 3);
      const nodes: DiagramNode[] = Array.from({ length: n }, (_, k) =>
        life(`l${k}`)
      );
      const count = 2 + Math.floor(rand() * 6);
      const edges = Array.from({ length: count }, (_, k) =>
        msg(`m${k}`, pick(nodes).id, pick(nodes).id)
      );
      if (rand() < 0.5)
        nodes.push({
          id: 'f',
          label: 'loop',
          shape: 'fragment',
          messageRange: { from: 1, to: Math.min(count - 1, 2) },
        });
      let d = doc({ kind: 'sequence', nodes, edges });
      for (let step = 0; step < 4; step++) {
        const ids = d.edges.map(e => e.id);
        const room = () => Math.round(rand() * 160 - 80);
        const rooms: Record<Id, number | null> = {};
        for (const id of ids) if (rand() < 0.4) rooms[id] = room();
        const r =
          rand() < 0.3
            ? pure(d, addMessage, {
                from: pick(nodes).id,
                to: pick(nodes).id,
                index: Math.floor(rand() * (ids.length + 1)),
                edge: { id: `x${step}` },
                rooms: { ...rooms, [`x${step}`]: room() },
              })
            : pure(d, moveMessage, {
                id: pick(ids),
                index: Math.floor(rand() * ids.length),
                rooms,
                ...(rand() < 0.3
                  ? { fragments: { f: rand() < 0.5 ? 'in' : 'out' } }
                  : {}),
              });
        d = r.doc;
        const seq = sequenceOf(d, 'l0');
        const at = lines(await geometryOf(d), d);
        const ys = (seq?.messages ?? []).map(m => at.get(m.id) as number);
        for (let k = 1; k < ys.length; k++)
          expect(ys[k], JSON.stringify(d)).toBeGreaterThanOrEqual(
            ys[k - 1] as number
          );
      }
    }
  });
});

describe('a message added at a height', () => {
  it('lands there, and what follows stays', async () => {
    const was = lines(await geometryOf(LOOP), LOOP);
    const y = (was.get('m3') as number) + 60;
    const ctx = contextFor(LOOP);
    const trial = pure(LOOP, addMessage, {
      from: 'A',
      to: 'B',
      index: 4,
      edge: { id: 'x' },
    }).doc;
    const auto = lines(await geometryOf(bare(trial)), trial);
    const wanted = new Map(was);
    wanted.set('x', y);
    const seq = sequenceOf(trial, 'x');
    const rooms = rowRooms(seq?.messages ?? [], auto, wanted, true);
    expect(ctx.doc).toBe(LOOP);
    const added = pure(LOOP, addMessage, {
      from: 'A',
      to: 'B',
      index: 4,
      edge: { id: 'x' },
      rooms,
    }).doc;
    const now = lines(await geometryOf(added), added);
    expect(now.get('x')).toBe(y);
    for (const [k, v] of was) expect(now.get(k), k).toBe(v);
    undoable(LOOP, addMessage, {
      from: 'A',
      to: 'B',
      index: 1,
      edge: { id: 'x' },
      rooms: { x: 30, m1: -30 },
    });
  });
});
