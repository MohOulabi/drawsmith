/* The library's sequence diagram as a kind: it has nothing wrong under
   its own name, a kind of a host's own name started from it answers every
   move as it does, a kind started from it changes one move or takes one
   out and keeps the rest, and its order reads the diagram with and
   without a drawing. */

import { describe, expect, it } from 'vitest';

import type { Rect } from '../../geometry/types';
import type { DiagramDoc, Id, Point } from '../../model/types';
import { defineKind, type Kind } from '../kind';
import type { KindBox, KindContext, Landing, Pointer } from '../moves';
import { kindProblems } from '../problems';
import { kindUnit } from '../unit';
import { sequence } from './sequence';

const DOC: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Web app', shape: 'lifeline' },
    { id: 'b', label: 'Orders', shape: 'lifeline' },
    { id: 'c', label: 'Payments', shape: 'lifeline' },
    { id: 'n', label: 'Slow', shape: 'note', lifeline: 'b' },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', label: 'order', variant: 'message' },
    { id: 'm1', from: 'b', to: 'c', label: 'charge', variant: 'message' },
  ],
};

/** Where each lifeline's header stands, 200 apart, a tail under each. */
const HEADS: [Id, KindBox][] = ['a', 'b', 'c'].map((id, i) => [
  id,
  { x: i * 200, y: 0, w: 100, h: 40, stem: 300 },
]);
const NOTE: Rect = { x: 220, y: 150, w: 80, h: 30 };
const LINES: [Id, Point[]][] = [
  [
    'm0',
    [
      { x: 50, y: 100 },
      { x: 250, y: 100 },
    ],
  ],
  [
    'm1',
    [
      { x: 250, y: 200 },
      { x: 450, y: 200 },
    ],
  ],
];

/** `DOC` as a move reads it, drawn at the places above. */
function context(selection: Id[] = [], locked: Id[] = []): KindContext {
  const unit = kindUnit(DOC, null, { selection });
  if (!unit) throw new Error('no unit');
  const boxes = new Map<Id, KindBox>([...HEADS, ['n', NOTE]]);
  const lines = new Map<Id, readonly Point[]>(LINES);
  return {
    ...unit,
    boxes,
    lines,
    start: { doc: DOC, boxes, lines },
    memo: {},
    words: sequence.words ?? {},
    number: n => String(n),
    origin: null,
    hit: () => undefined,
    locked: id => locked.includes(id),
    layout: () => undefined,
    after: () => undefined,
    least: (_node, w) => ({ w, h: 0 }),
  };
}

function pointer(at: Point, by: Point = { x: 0, y: 0 }): Pointer {
  return { at, by, pull: true, reach: 6, px: 1 };
}

const movesOf = (kind: Kind) => kind.editing?.moves ?? {};

/** What every move of `kind` answers to the same drags and keys. */
function answers(kind: Kind): Record<string, (Landing | null | undefined)[]> {
  const out: Record<string, (Landing | null | undefined)[]> = {};
  const asks: [string, Id, Point, Point][] = [
    ['lifeline', 'a', { x: 480, y: 20 }, { x: 430, y: 0 }],
    ['lifeline', 'c', { x: 10, y: 20 }, { x: -440, y: 0 }],
    ['tail', 'b', { x: 250, y: 400 }, { x: 0, y: 60 }],
    ['tail', 'b', { x: 250, y: 120 }, { x: 0, y: -220 }],
    ['message', 'm0', { x: 150, y: 260 }, { x: 0, y: 160 }],
    ['draw', 'a', { x: 450, y: 150 }, { x: 400, y: 0 }],
    ['endTo', 'm0', { x: 450, y: 100 }, { x: 200, y: 0 }],
    ['endFrom', 'm1', { x: 50, y: 200 }, { x: -200, y: 0 }],
  ];
  for (const [name, id, at, by] of asks) {
    const move = movesOf(kind)[name];
    out[name] ??= [];
    out[name].push(move?.land(context([id]), [id], pointer(at, by)));
    for (const way of ['left', 'right', 'up', 'down'] as const)
      out[name].push(move?.step?.(context([id]), [id], way, false, 8));
  }
  return out;
}

describe('the sequence kind', () => {
  it('is a kind with nothing wrong, under the library’s own name', () => {
    expect(kindProblems(sequence)).toEqual([]);
    expect(sequence.name).toBe('sequence');
    expect(Object.keys(movesOf(sequence))).toEqual(
      expect.arrayContaining([
        'draw',
        'endFrom',
        'endTo',
        'lifeline',
        'message',
        'tail',
      ])
    );
  });

  it('answers every move the same under a host’s own name', () => {
    const mine = defineKind({ extends: sequence, name: 'custom:flow' });
    expect(kindProblems(mine)).toEqual([]);
    const ours = answers(sequence);
    expect(answers(mine)).toEqual(ours);
    // The answers are real ones: a lifeline takes another turn, a tail
    // another length, and a key takes a message's end along.
    expect(ours.lifeline?.[0]).toMatchObject({
      run: { command: 'moveLifeline', args: { id: 'a', index: 2 } },
    });
    expect(ours.tail?.[0]).toMatchObject({
      run: { command: 'resize', args: { id: 'b', stem: 360 } },
      word: 'The tail of Orders is 360 long.',
    });
    expect(ours.endTo?.some(l => l?.run !== undefined)).toBe(true);
    expect(mine.editing?.add).toBe(sequence.editing?.add);
    expect(mine.editing?.connect).toBe(sequence.editing?.connect);
    expect(mine.handles).toBe(sequence.handles);
    expect(mine.words).toEqual(sequence.words);
  });

  it('lets a kind started from it change one move and keep the rest', () => {
    const tail = movesOf(sequence).tail;
    if (!tail) throw new Error('no tail move');
    const mine = defineKind({
      extends: sequence,
      name: 'sequence',
      editing: {
        moves: {
          // A tail that only grows in steps of fifty.
          tail: {
            ...tail,
            land(ctx, ids, p) {
              const by = { x: 0, y: Math.round(p.by.y / 50) * 50 };
              return tail.land(ctx, ids, { ...p, by });
            },
          },
        },
      },
    });
    expect(kindProblems(mine)).toEqual([]);
    const theirs = answers(mine);
    const ours = answers(sequence);
    expect(theirs.tail?.[0]).toMatchObject({
      run: { command: 'resize', args: { id: 'b', stem: 350 } },
    });
    for (const name of Object.keys(ours))
      if (name !== 'tail') expect(theirs[name], name).toEqual(ours[name]);
  });

  it('lets a kind started from it take one move out', () => {
    const mine = defineKind({
      extends: sequence,
      name: 'sequence',
      editing: { moves: { lifeline: null } },
    });
    expect(kindProblems(mine)).toEqual([]);
    expect(Object.keys(movesOf(mine))).not.toContain('lifeline');
    expect(Object.keys(movesOf(mine))).toHaveLength(
      Object.keys(movesOf(sequence)).length - 1
    );
    expect(movesOf(mine).message).toBe(movesOf(sequence).message);
  });

  it('keeps a locked tail as long as it is, and says its length', () => {
    const tail = movesOf(sequence).tail;
    const held = tail?.land(
      context(['b'], ['b']),
      ['b'],
      pointer({ x: 250, y: 400 }, { x: 0, y: 60 })
    );
    expect(held?.word).toBe('The tail of Orders is 300 long.');
  });

  it('holds the first message dragged up under the headers where it is not moved live, and says why', () => {
    const message = movesOf(sequence).message;
    const ctx = context(['m0']);
    const live = message?.live;
    expect(typeof live === 'function' && live(ctx, ['m0'])).toBe(false);
    const up = message?.land(
      ctx,
      ['m0'],
      pointer({ x: 150, y: 50 }, { x: 0, y: -50 })
    );
    const words = 'A message cannot go above the first row.';
    expect(up?.stop).toEqual({
      at: { x: 150, y: 100 },
      word: words,
      axis: 'y',
    });
    expect(up?.word).toBe(words);
    expect(up?.line).toBeUndefined();
    // Another message taken above it goes first, the bar shown, nothing
    // said at the drop since it moved.
    const other = message?.land(
      context(['m1']),
      ['m1'],
      pointer({ x: 350, y: 50 }, { x: 0, y: -150 })
    );
    expect(other?.stop).toEqual({
      at: { x: 350, y: 100 },
      word: words,
      axis: 'y',
    });
    expect(other?.word).toBeUndefined();
    expect(other?.run).toEqual({
      command: 'moveMessage',
      args: { id: 'm1', index: 0 },
    });
    // Below the first row nothing stops it.
    const down = message?.land(
      ctx,
      ['m0'],
      pointer({ x: 150, y: 260 }, { x: 0, y: 160 })
    );
    expect(down?.stop).toBeUndefined();
  });

  it('shows a tail’s square by the one lifeline selected, and a message’s ends', () => {
    const at = (id: Id, selection: Id[]) => {
      const ctx = context(selection);
      const box = ctx.boxes.get(id);
      const points = ctx.lines.get(id);
      return (
        sequence.handles?.(ctx, {
          id,
          box: box ?? { x: 50, y: 100, w: 200, h: 0 },
          ...(points ? { points } : {}),
          selected: selection.includes(id),
          hovered: false,
        }) ?? []
      ).map(h => [h.name, h.glyph, h.at]);
    };
    expect(at('b', ['b'])).toEqual([
      ['tail', 'square', { x: 250, y: 340 }],
      ['addActivation', 'plus', { x: 250, y: 40 }],
    ]);
    expect(at('b', ['a', 'b'])).toEqual([]);
    expect(at('b', [])).toEqual([]);
    expect(at('m0', ['m0'])).toEqual([
      ['to', 'end', { x: 250, y: 100 }],
      ['from', 'end', { x: 50, y: 100 }],
      ['wrap', 'plus', { x: 50, y: 100 }],
    ]);
  });

  it('reads the lifelines first, then the rest in rows from the top', () => {
    const order = sequence.editing?.order;
    const ctx = context();
    expect(order?.(DOC, { boxes: ctx.boxes, lines: ctx.lines })).toEqual([
      'a',
      'b',
      'c',
      'm0',
      'n',
      'm1',
    ]);
    // Read the other way round, the lifelines are met from the right.
    expect(
      order?.(
        { ...DOC, direction: 'RL' },
        { boxes: ctx.boxes, lines: ctx.lines }
      )?.slice(0, 3)
    ).toEqual(['c', 'b', 'a']);
  });

  it('with nothing drawn, reads the lifelines, the messages in time, then the rest', () => {
    expect(sequence.editing?.order?.(DOC)).toEqual([
      'a',
      'b',
      'c',
      'm0',
      'm1',
      'n',
    ]);
  });
});
