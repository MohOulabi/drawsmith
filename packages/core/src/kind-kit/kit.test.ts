/* The helpers a kind's moves are written with: each gives a move, asked
   here as an editor asks it, with a unit drawn at places given by hand. */

import { describe, expect, it } from 'vitest';
import type { Rect } from '../geometry/types';
import type { KindContext, Landing, Pointer } from '../kinds/moves';
import { kindUnit } from '../kinds/unit';
import type { DiagramDoc, Id, Point } from '../model/types';
import { between, type Gap, slide } from './index';

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A' },
    { id: 'b', label: 'B' },
    { id: 'c', label: 'C' },
  ],
  edges: [],
};

/** `DOC` drawn as a row of boxes 100 apart, as a move reads it. */
function context(direction?: 'RL'): KindContext {
  const doc = direction ? { ...DOC, direction } : DOC;
  const unit = kindUnit(doc, null);
  if (!unit) throw new Error('no unit');
  const boxes = new Map<Id, Rect>(
    doc.nodes.map((n, i) => [n.id, { x: i * 100, y: 0, w: 40, h: 20 }])
  );
  return {
    ...unit,
    boxes,
    lines: new Map(),
    start: { doc, boxes, lines: new Map() },
    memo: {},
    words: {},
    number: n => String(n),
    origin: null,
    hit: () => undefined,
    locked: () => false,
    layout: () => undefined,
    after: () => undefined,
    least: (_node, w) => ({ w, h: 0 }),
  };
}

function pointer(at: Point, by: Point = { x: 0, y: 0 }, reach = 6): Pointer {
  return { at, by, pull: reach > 0, reach, px: 1 };
}

interface Turn extends Gap {
  readonly index: number;
}

/** The gaps round the nodes that stay, `here` where the moved one is. */
function turns(area: boolean) {
  return (ctx: KindContext, ids: readonly Id[]): Turn[] => {
    const all = ctx.nodes.map(n => n.id);
    const here = all.indexOf(ids[0] as Id);
    return [0, 1, 2].map(index => ({
      index,
      line: {
        from: { x: index * 100 + 20, y: -5 },
        to: { x: index * 100 + 20, y: 25 },
      },
      ...(area ? { area: { x: index * 100, y: -5, w: 40, h: 30 } } : {}),
      word: `Turn ${index}`,
      here: index === here,
    }));
  };
}

const apply = (gap: Turn, _ctx: KindContext, ids: readonly Id[]) => ({
  command: 'put',
  args: { id: ids[0], index: gap.index },
});

describe('between', () => {
  it('lands in the gap whose line is nearest the pointer', () => {
    const move = between({ gaps: turns(false), apply });
    const ctx = context();
    expect(move.land(ctx, ['a'], pointer({ x: 190, y: 400 }))).toEqual({
      run: { command: 'put', args: { id: 'a', index: 2 } },
      line: { from: { x: 220, y: -5 }, to: { x: 220, y: 25 } },
      word: 'Turn 2',
    });
    // Its own gap changes nothing.
    expect(move.land(ctx, ['a'], pointer({ x: 30, y: 0 }))).toBeNull();
  });

  it('asks for the gaps once a drag', () => {
    let asked = 0;
    const gaps = turns(false);
    const move = between({
      gaps: (ctx, ids) => {
        asked++;
        return gaps(ctx, ids);
      },
      apply,
    });
    const ctx = context();
    move.land(ctx, ['a'], pointer({ x: 190, y: 0 }));
    move.land(ctx, ['a'], pointer({ x: 110, y: 0 }));
    expect(asked).toBe(1);
    // Another drag has a memo of its own.
    move.land(context(), ['a'], pointer({ x: 110, y: 0 }));
    expect(asked).toBe(2);
  });

  it('lands nowhere outside every area, when gaps have areas', () => {
    const move = between({ gaps: turns(true), apply });
    const ctx = context();
    expect(move.land(ctx, ['a'], pointer({ x: 110, y: 10 }))).toMatchObject({
      run: { args: { index: 1 } },
    });
    expect(move.land(ctx, ['a'], pointer({ x: 160, y: 10 }))).toBeNull();
  });

  it('passes on what a gap lights', () => {
    const move = between<Gap>({
      gaps: () => [
        { line: { from: { x: 0, y: 0 }, to: { x: 0, y: 9 } }, into: 'b' },
      ],
      apply: () => 'join',
    });
    expect(move.land(context(), ['a'], pointer({ x: 0, y: 0 }))).toEqual({
      run: 'join',
      line: { from: { x: 0, y: 0 }, to: { x: 0, y: 9 } },
      into: 'b',
    });
  });

  it('steps to the gap before or after, mirrored right to left', () => {
    const move = between({ gaps: turns(false), apply });
    const index = (l: Landing | null | undefined) =>
      (l?.run as { args: { index: number } } | undefined)?.args.index;
    expect(index(move.step?.(context(), ['b'], 'right', false, 1))).toBe(2);
    expect(index(move.step?.(context(), ['b'], 'down', false, 1))).toBe(2);
    expect(index(move.step?.(context(), ['b'], 'left', false, 1))).toBe(0);
    expect(move.step?.(context(), ['a'], 'left', false, 1)).toBeNull();
    expect(move.step?.(context(), ['c'], 'right', false, 1)).toBeNull();
    expect(index(move.step?.(context('RL'), ['b'], 'right', false, 1))).toBe(0);
    expect(index(move.step?.(context('RL'), ['b'], 'down', false, 1))).toBe(2);
  });

  it('keeps the grip, the keys and what it is for', () => {
    const of = () => true;
    const move = between({
      gaps: turns(false),
      apply,
      of,
      grip: 'stem',
      keys: 'move',
    });
    expect(move).toMatchObject({ of, grip: 'stem', keys: 'move' });
    expect(move.live).toBeUndefined();
  });
});

describe('slide', () => {
  const to = (value: number) => ({ command: 'set', args: { value } });

  it('follows the pointer along its axis from where the thing stood', () => {
    const move = slide({ axis: 'x', apply: to });
    expect(move.live).toBe(true);
    // b's middle is at 120.
    expect(
      move.land(context(), ['b'], pointer({ x: 0, y: 0 }, { x: 15, y: 90 }))
    ).toEqual({
      run: to(135),
    });
    const down = slide({ axis: 'y', apply: to, live: false });
    expect(down.live).toBe(false);
    expect(
      down.land(context(), ['b'], pointer({ x: 0, y: 0 }, { x: 15, y: 90 }))
    ).toEqual({
      run: to(100),
    });
  });

  it('measures every frame from the value at the press', () => {
    const move = slide({
      axis: 'x',
      apply: to,
      value: ctx => ctx.boxes.get('b')?.x ?? 0,
    });
    const ctx = context();
    expect(
      move.land(ctx, ['b'], pointer({ x: 0, y: 0 }, { x: 10, y: 0 }))?.run
    ).toEqual(to(110));
    // The picture has moved on, as in a live move; the start has not.
    (ctx.boxes as Map<Id, Rect>).set('b', { x: 110, y: 0, w: 40, h: 20 });
    expect(
      move.land(ctx, ['b'], pointer({ x: 0, y: 0 }, { x: 25, y: 0 }))?.run
    ).toEqual(to(125));
  });

  it('keeps within its range', () => {
    const move = slide({
      axis: 'x',
      apply: to,
      range: () => ({ from: 100, to: 150 }),
    });
    expect(
      move.land(context(), ['b'], pointer({ x: 0, y: 0 }, { x: 90, y: 0 }))
    ).toEqual({
      run: to(150),
    });
    expect(
      move.land(context(), ['b'], pointer({ x: 0, y: 0 }, { x: -90, y: 0 }))
        ?.run
    ).toEqual(to(100));
  });

  it('stops where it is told, with the words and the place of the stop', () => {
    const move = slide({
      axis: 'x',
      apply: to,
      stops: () => [
        { at: 160, word: 'Stops at C' },
        { at: 80, word: 'Stops at A' },
      ],
      word: value => `At ${value}`,
    });
    expect(
      move.land(context(), ['b'], pointer({ x: 0, y: 0 }, { x: 70, y: 0 }))
    ).toEqual({
      run: to(160),
      stop: { at: { x: 160, y: 10 }, word: 'Stops at C' },
      word: 'Stops at C',
    });
    expect(
      move.land(context(), ['b'], pointer({ x: 0, y: 0 }, { x: -70, y: 0 }))
    ).toMatchObject({
      run: to(80),
      stop: { word: 'Stops at A' },
    });
    expect(
      move.land(context(), ['b'], pointer({ x: 0, y: 0 }, { x: 30, y: 0 }))
    ).toEqual({
      run: to(150),
      word: 'At 150',
    });
  });

  it('takes a place that pulls within reach, with a guide', () => {
    const move = slide({ axis: 'x', apply: to, snaps: () => [140] });
    expect(
      move.land(context(), ['b'], pointer({ x: 0, y: 0 }, { x: 16, y: 0 }))
    ).toEqual({
      run: to(140),
      guides: [{ axis: 'x', at: 140, from: -12, to: 32 }],
    });
    expect(
      move.land(context(), ['b'], pointer({ x: 0, y: 0 }, { x: 10, y: 0 }))
    ).toEqual({
      run: to(130),
    });
    // Nothing pulls while the pointer says so.
    expect(
      move.land(context(), ['b'], pointer({ x: 0, y: 0 }, { x: 16, y: 0 }, 0))
    ).toEqual({
      run: to(136),
    });
  });

  it('steps along its axis, and far to the next place', () => {
    const move = slide({
      axis: 'x',
      apply: to,
      step: 5,
      snaps: () => [140],
      stops: () => [{ at: 160, word: 'Stops at C' }],
      range: () => ({ from: 90 }),
    });
    expect(move.step?.(context(), ['b'], 'right', false, 1)).toEqual({
      run: to(125),
    });
    expect(move.step?.(context(), ['b'], 'left', false, 1)).toEqual({
      run: to(115),
    });
    expect(move.step?.(context(), ['b'], 'up', false, 1)).toBeNull();
    expect(move.step?.(context(), ['b'], 'right', true, 10)).toEqual({
      run: to(140),
    });
    expect(move.step?.(context(), ['b'], 'left', true, 10)).toEqual({
      run: to(90),
    });
    const at140 = slide({
      axis: 'x',
      apply: to,
      value: () => 140,
      stops: () => [{ at: 160, word: 'Stops at C' }],
    });
    expect(at140.step?.(context(), ['b'], 'right', true, 10)).toMatchObject({
      run: to(160),
      stop: { word: 'Stops at C' },
    });
    const free = slide({ axis: 'y', apply: to });
    expect(free.step?.(context(), ['b'], 'down', false, 1)).toEqual({
      run: to(20),
    });
    expect(free.step?.(context(), ['b'], 'down', true, 10)).toBeNull();
  });
});
