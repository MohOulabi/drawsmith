// @vitest-environment happy-dom
// A part of a sequence diagram dragged one unit at a time past another:
// its turn changes once, where the pointer crosses, it never goes back
// while the pointer goes on, and nothing else moves but the lifelines a
// lifeline held in a narrow gap moves along.
import type { DiagramDoc, Point } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import type { EditorSession } from '../session';
import { setUpSessions } from '../test-session';

const sessions = setUpSessions();

/* Two messages on the same lifelines, one on two others, and a loop round
   the third and fourth. */
const SEQ: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Web app', shape: 'lifeline' },
    { id: 'b', label: 'Orders', shape: 'lifeline' },
    { id: 'c', label: 'Payments', shape: 'lifeline' },
    { id: 'd', label: 'Bank', shape: 'lifeline' },
    {
      id: 'loop',
      label: 'loop',
      shape: 'fragment',
      messageRange: { from: 3, to: 4 },
    },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'order' },
    { id: 'm1', from: 'a', to: 'b', variant: 'message', label: 'again' },
    { id: 'm2', from: 'c', to: 'd', variant: 'message', label: 'charge' },
    { id: 'm3', from: 'b', to: 'c', variant: 'message', label: 'poll' },
    { id: 'm4', from: 'c', to: 'b', variant: 'message', label: 'answer' },
    { id: 'm5', from: 'b', to: 'a', variant: 'message', label: 'placed' },
  ],
};

/* The same diagram as a region beside a box. */
const CANVAS: DiagramDoc = {
  version: 1,
  groups: [{ id: 'seq', frame: false, layout: { name: 'sequence' } }],
  nodes: [
    { id: 'box', label: 'Box', x: -400, y: 0, w: 120, h: 60 },
    ...SEQ.nodes.map(n => ({ ...n, group: 'seq' })),
  ],
  edges: [...SEQ.edges],
};

const MESSAGES = ['m0', 'm1', 'm2', 'm3', 'm4', 'm5'];
const LIFELINES = ['a', 'b', 'c', 'd'];

function line(editor: EditorSession, id: string): number {
  const y = editor.getGeometry()?.edges.find(e => e.id === id)?.points[0]?.y;
  if (y === undefined) throw new Error(`no ${id}`);
  return y;
}

function stem(editor: EditorSession, id: string): number {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  return b.x + b.w / 2;
}

/** A point on a message's line, between its ends. */
function on(editor: EditorSession, id: string): Point {
  const p = editor.getGeometry()?.edges.find(e => e.id === id)?.points;
  const a = p?.[0] as Point;
  const b = p?.at(-1) as Point;
  return { x: (a.x + b.x) / 2, y: a.y };
}

/** The messages in time order and what the loop holds. */
function turns(store: DiagramStore): string {
  const doc = store.getState().doc;
  const order = doc.edges
    .filter(e => e.variant === 'message')
    .map(e => e.id)
    .join(' ');
  const r = doc.nodes.find(n => n.id === 'loop')?.messageRange;
  return r ? `${order} | loop ${r.from}-${r.to}` : order;
}

/** The lifelines in drawing order. */
function lifelineOrder(store: DiagramStore): string {
  return store
    .getState()
    .doc.nodes.filter(n => n.shape === 'lifeline')
    .map(n => n.id)
    .join(' ');
}

interface Step {
  pointer: number;
  turn: string;
  at: Record<string, number>;
}

/** Presses at `from`, moves one unit at a time along `axis` to `to` and
 *  back, and reads after every frame. */
function walk(
  editor: EditorSession,
  from: Point,
  to: number,
  axis: 'x' | 'y',
  read: () => Omit<Step, 'pointer'>,
  mod: boolean
): { out: Step[]; back: Step[] } {
  const init = { ctrlKey: mod };
  sessions.pointer(editor, sessions.svg(), 'pointerdown', from, init);
  const start = from[axis];
  const sign = Math.sign(to - start);
  const move = (v: number) => {
    sessions.pointer(
      editor,
      window,
      'pointermove',
      axis === 'y' ? { x: from.x, y: v } : { x: v, y: from.y },
      init
    );
    sessions.runFrames();
    return read();
  };
  // Each place is asked twice: a pointer that rests gets the same picture.
  const go = (v: number): Step => {
    const first = move(v);
    const again = move(v);
    expect(again, `a second frame at ${v} differs`).toEqual(first);
    return { pointer: v, ...again };
  };
  const out: Step[] = [];
  for (let v = start + sign; sign * v <= sign * to; v += sign) out.push(go(v));
  const back: Step[] = [];
  for (let v = to - sign; sign * v >= sign * start; v -= sign) back.push(go(v));
  sessions.pointer(editor, window, 'pointerup', from, init);
  sessions.runFrames();
  return { out, back };
}

/** Holds a walk to the rules: the turn changes at most once per part
 *  passed and never comes back, the dragged part never goes back while
 *  the pointer goes on (and follows it exactly with snapping off), and
 *  every other part stays within a rounding unit of where it was. With
 *  `along`, for a lifeline, the parts drawn after it may instead move
 *  along together by one amount, never back. */
function hold(
  steps: Step[],
  moved: string,
  before: Record<string, number>,
  sign: number,
  exact: boolean,
  along = false
): void {
  const seen: string[] = [];
  for (const s of steps) {
    if (seen.at(-1) !== s.turn) {
      expect(seen, `turn at ${s.pointer} comes back`).not.toContain(s.turn);
      seen.push(s.turn);
    }
  }
  let last: number | undefined;
  // A press moves nothing until the pointer has gone a few pixels.
  let engaged = false;
  const held = new Map<number, number>();
  for (const s of steps) {
    const v = s.at[moved] as number;
    engaged ||= v !== before[moved];
    if (last !== undefined)
      expect(
        sign * v,
        `${moved} goes back at ${s.pointer}`
      ).toBeGreaterThanOrEqual(sign * last - 0.5);
    // With snapping off it is on the pointer, or held at one height
    // where it cannot be drawn (above the first row, or in a fragment's
    // top band), jumping across that once.
    if (exact && engaged && Math.abs(v - s.pointer) >= 0.5) {
      held.set(v, (held.get(v) ?? 0) + 1);
      expect(held.size, `${moved} off the pointer at ${s.pointer}`).toBe(1);
    } else held.clear();
    last = v;
    // A lifeline held between others stands clear of their headers, and
    // those after it move along by one amount, as room before them does.
    const after = along
      ? Object.keys(before).filter(
          id => id !== moved && (s.at[id] as number) > v
        )
      : [];
    const by =
      after.length > 0
        ? Math.min(
            ...after.map(id => (s.at[id] as number) - (before[id] as number))
          )
        : 0;
    for (const [id, was] of Object.entries(before)) {
      if (id === moved) continue;
      const shift = after.includes(id) ? by : 0;
      expect(
        Math.abs((s.at[id] as number) - was - shift),
        `${id} moved at ${s.pointer}`
      ).toBeLessThanOrEqual(1);
    }
    expect(by, `the lifelines after ${moved} went back`).toBeGreaterThanOrEqual(
      -1
    );
  }
}

describe.each([
  ['a sequence document', SEQ],
  ['a sequence region beside a box', CANVAS],
])('a message dragged a unit at a time in %s', (_, doc) => {
  const lines = (editor: EditorSession) =>
    Object.fromEntries(MESSAGES.map(id => [id, line(editor, id)]));

  /** Drags `id` from its line to `past` units beyond `to`'s line and back. */
  async function messageWalk(
    id: string,
    to: (lines: Record<string, number>) => number,
    mod: boolean
  ) {
    const { store, editor } = await sessions.open(doc);
    const before = lines(editor);
    const end = to(before);
    const sign = Math.sign(end - (before[id] as number));
    const { out, back } = walk(
      editor,
      on(editor, id),
      end,
      'y',
      () => ({ turn: turns(store), at: lines(editor) }),
      mod
    );
    hold(out, id, before, sign, mod);
    hold(back, id, before, -sign, mod);
    return { out, back, before };
  }

  for (const mod of [false, true]) {
    const snapping = mod ? 'snapping off' : 'snapping on';

    it(`passes a message on the same lifelines once, ${snapping}`, async () => {
      const { out } = await messageWalk('m0', l => (l.m1 as number) + 40, mod);
      expect(out[0]?.turn).toMatch(/^m0 m1/);
      expect(out.at(-1)?.turn).toMatch(/^m1 m0/);
    });

    it(`passes a message on other lifelines once, ${snapping}`, async () => {
      const { out } = await messageWalk('m1', l => (l.m2 as number) + 40, mod);
      expect(out.at(-1)?.turn).toMatch(/^m0 m2 m1/);
    });

    it(`passes a message upwards once, ${snapping}`, async () => {
      const { out } = await messageWalk('m2', l => (l.m0 as number) - 40, mod);
      expect(out.at(-1)?.turn).toMatch(/^m2 m0 m1/);
    });

    it(`crosses a loop's top edge once each way, ${snapping}`, async () => {
      await messageWalk('m2', l => (l.m3 as number) + 20, mod);
    });

    it(`crosses a loop's bottom edge once each way, ${snapping}`, async () => {
      await messageWalk('m5', l => (l.m4 as number) - 20, mod);
    });
  }
});

describe.each([
  ['a sequence document', SEQ],
  ['a sequence region beside a box', CANVAS],
])('a lifeline dragged a unit at a time in %s', (_, doc) => {
  const stems = (editor: EditorSession) =>
    Object.fromEntries(LIFELINES.map(id => [id, stem(editor, id)]));

  for (const mod of [false, true]) {
    const snapping = mod ? 'snapping off' : 'snapping on';
    for (const [id, other, way] of [
      ['b', 'c', 1],
      ['c', 'a', -1],
    ] as const)
      it(`passes ${other}'s tail once, ${snapping}`, async () => {
        const { store, editor } = await sessions.open(doc);
        const before = stems(editor);
        const b = editor.getGeometry()?.nodes.find(n => n.id === id);
        if (!b) throw new Error(`no ${id}`);
        const from = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
        const end = (before[other] as number) + way * 80;
        const { out, back } = walk(
          editor,
          from,
          end,
          'x',
          () => ({ turn: lifelineOrder(store), at: stems(editor) }),
          mod
        );
        hold(out, id, before, way, false, true);
        hold(back, id, before, -way, false, true);
        expect(out[0]?.turn).toBe('a b c d');
        expect(out.at(-1)?.turn).not.toBe('a b c d');
      });
  }
});
