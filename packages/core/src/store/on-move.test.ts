import { afterEach, describe, expect, it, vi } from 'vitest';

import { moveBy, resize } from '../commands/geometry';
import type { MoveQuestion, OnMove } from '../commands/policy';
import { doc } from '../commands/test-commands';
import { createDiagramStore } from './store';

/* The host's `onMove` on the store's side: `moveBy` run through the store
   is asked about, moved to the place it answers or refused, and a host
   that throws or answers nonsense leaves the editor's own place. */

const PICTURE = doc({
  nodes: [
    { id: 'a', x: 0, y: 0, w: 100, h: 40, label: 'A' },
    { id: 'b', x: 200, y: 0, w: 100, h: 40, label: 'B' },
    { id: 'c', x: 420, y: 20, w: 100, h: 40, label: 'C', group: 'g' },
    { id: 'x', label: 'X' },
  ],
  edges: [],
  groups: [{ id: 'g', label: 'G', x: 400, y: 0, w: 160, h: 100 }],
});

function storeWith(onMove: OnMove) {
  return createDiagramStore({ doc: PICTURE, onMove });
}

const place = (store: ReturnType<typeof storeWith>, id: string) => {
  const n = store.getState().doc.nodes.find(m => m.id === id);
  return { x: n?.x, y: n?.y };
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('onMove on moveBy', () => {
  it('is asked with what moves, where it starts and where it would go', () => {
    const asked: MoveQuestion[] = [];
    const store = storeWith(q => {
      asked.push(q);
      return q.to;
    });
    store.run(moveBy, { ids: ['a', 'b'], by: { x: 10, y: 5 } });
    expect(asked).toHaveLength(1);
    const q = asked[0] as MoveQuestion;
    expect(q.ids).toEqual(['a', 'b']);
    expect(q.from).toEqual({ x: 0, y: 0, w: 300, h: 40 });
    expect(q.to).toEqual({ x: 10, y: 5, w: 300, h: 40 });
    expect(q.via).toBe('command');
    expect(q.doc).toBe(PICTURE);
    expect(place(store, 'a')).toEqual({ x: 10, y: 5 });
    expect(place(store, 'b')).toEqual({ x: 210, y: 5 });
  });

  it('counts what a moving group holds among what moves', () => {
    const asked: MoveQuestion[] = [];
    const store = storeWith(q => {
      asked.push(q);
      return q.to;
    });
    store.run(moveBy, { ids: ['g'], by: { x: 0, y: 30 } });
    expect(asked[0]?.ids).toEqual(['g', 'c']);
    expect(asked[0]?.from).toEqual({ x: 400, y: 0, w: 160, h: 100 });
  });

  it('moves everything by the offset to the place it answers, in whole units', () => {
    // Along x only, and inside the box 0, 0 to 500, 400.
    const store = storeWith(q => ({
      x: Math.min(Math.max(q.to.x, 0), 500 - q.to.w) + 0.4,
      y: q.from.y,
    }));
    store.run(moveBy, { ids: ['a', 'b'], by: { x: 900, y: 90 } });
    expect(place(store, 'a')).toEqual({ x: 200, y: 0 });
    expect(place(store, 'b')).toEqual({ x: 400, y: 0 });
  });

  it('counts grid cells before asking, and moves by units after', () => {
    const grid = doc({
      ...PICTURE,
      meta: { editor: { grid: 'dots', gridSize: 20 } },
    });
    const asked: MoveQuestion[] = [];
    const store = createDiagramStore({
      doc: grid,
      onMove: q => {
        asked.push(q);
        return { x: Math.round(q.to.x / 40) * 40, y: q.to.y };
      },
    });
    store.run(moveBy, { ids: ['a'], by: { x: 3, y: 0 }, grid: true });
    expect(asked[0]?.to.x).toBe(60);
    expect(place(store, 'a')).toEqual({ x: 80, y: 0 });
  });

  it('refuses the whole move when it answers false, and the policy says so', () => {
    const store = storeWith(q => (q.ids.includes('b') ? false : q.to));
    const before = store.getState().doc;
    const out = store.run(moveBy, { ids: ['a', 'b'], by: { x: 10, y: 0 } });
    expect(out.ok && out.changed).toBe(false);
    // The result says why, for a control that ran it to say so.
    expect(out.ok && out.refusal).toEqual({ by: 'onMove' });
    expect(store.getState().doc).toBe(before);
    expect(store.getState().canUndo).toBe(false);
    store.run(moveBy, { ids: ['a'], by: { x: 10, y: 0 } });
    expect(place(store, 'a')).toEqual({ x: 10, y: 0 });
  });

  it('tells an arrow key from a command, and a drag is not asked again', () => {
    const asked: string[] = [];
    const store = storeWith(q => {
      asked.push(q.via);
      return q.to;
    });
    store.run(moveBy, { ids: ['a'], by: { x: 1, y: 0 }, source: 'keys' });
    store.run(moveBy, { ids: ['a'], by: { x: 7, y: 0 }, source: 'pointer' });
    expect(asked).toEqual(['keys']);
    expect(place(store, 'a')).toEqual({ x: 8, y: 0 });
  });

  it('is not asked when nothing would move', () => {
    const onMove = vi.fn<OnMove>(q => q.to);
    const store = storeWith(onMove);
    store.run(moveBy, { ids: ['a'], by: { x: 0, y: 0 } });
    // A node with no place, which a move leaves to the layout.
    store.run(moveBy, { ids: ['x'], by: { x: 5, y: 0 } });
    store.run(resize, { id: 'a', box: { x: 0, y: 0, w: 120, h: 40 } });
    expect(onMove).not.toHaveBeenCalled();
  });

  it('is not asked with the policy stepped round, nor while move is off', () => {
    const onMove = vi.fn<OnMove>(() => false);
    const store = storeWith(onMove);
    store.run(
      moveBy,
      { ids: ['a'], by: { x: 5, y: 0 } },
      { ignorePolicy: true }
    );
    expect(place(store, 'a')).toEqual({ x: 5, y: 0 });
    store.setPolicy({ onMove, abilities: { move: false } });
    store.run(moveBy, { ids: ['a'], by: { x: 5, y: 0 } });
    expect(onMove).not.toHaveBeenCalled();
  });

  it('takes the editor own place when it throws or answers nonsense, warning once each', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const throwing = storeWith(() => {
      throw new Error('broken');
    });
    throwing.run(moveBy, { ids: ['a'], by: { x: 5, y: 0 } });
    throwing.run(moveBy, { ids: ['a'], by: { x: 5, y: 0 } });
    expect(place(throwing, 'a')).toEqual({ x: 10, y: 0 });
    expect(warn).toHaveBeenCalledTimes(1);
    const odd = storeWith(() => ({ x: Number.NaN, y: 0 }));
    odd.run(moveBy, { ids: ['a'], by: { x: 3, y: 4 } });
    expect(place(odd, 'a')).toEqual({ x: 3, y: 4 });
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('keeps the policy object shared when none is given', () => {
    const store = createDiagramStore({ doc: PICTURE });
    expect(store.getState().policy.onMove).toBeUndefined();
  });
});
