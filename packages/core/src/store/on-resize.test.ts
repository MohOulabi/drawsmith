import { afterEach, describe, expect, it, vi } from 'vitest';

import { matchSize, moveBy, resize, resizeBy } from '../commands/geometry';
import { contextFor } from '../commands/model';
import type { OnResize, ResizeQuestion } from '../commands/policy';
import { resizeSelection } from '../commands/resize-selection';
import { doc } from '../commands/test-commands';
import type { DiagramDoc } from '../model/types';
import { policyRefusal } from './gate';
import { createDiagramStore } from './store';

/* The host's `onResize` on the store's side: every resize command run
   through the store is asked about, written with the boxes it answers or
   refused, and a host that throws or answers nonsense leaves the
   editor's own boxes. */

const PICTURE = doc({
  nodes: [
    { id: 'a', x: 0, y: 0, w: 100, h: 40, label: 'A' },
    { id: 'b', x: 200, y: 0, w: 60, h: 60, label: 'B' },
  ],
  edges: [],
  groups: [{ id: 'g', label: 'G', x: 400, y: 0, w: 160, h: 100 }],
});

function storeWith(onResize: OnResize, d: DiagramDoc = PICTURE) {
  return createDiagramStore({ doc: d, onResize });
}

const box = (store: ReturnType<typeof storeWith>, id: string) => {
  const d = store.getState().doc;
  const el = d.nodes.find(n => n.id === id) ?? d.groups?.find(g => g.id === id);
  return { x: el?.x, y: el?.y, w: el?.w, h: el?.h };
};

/** A rule a host might hold: at least 40 by 40, at most 200 wide. */
const bounded: OnResize = q =>
  Object.fromEntries(
    q.ids.map(id => {
      const b = q.to[id] as { x: number; y: number; w: number; h: number };
      return [
        id,
        { ...b, w: Math.min(200, Math.max(40, b.w)), h: Math.max(40, b.h) },
      ];
    })
  );

afterEach(() => {
  vi.restoreAllMocks();
});

describe('onResize', () => {
  it('is asked about resize with the ids, the boxes before and after, who asks and the document', () => {
    const asked: ResizeQuestion[] = [];
    const store = storeWith(q => {
      asked.push(q);
      return q.to;
    });
    store.run(resize, { id: 'a', box: { x: 0, y: 0, w: 140, h: 50 } });
    expect(asked).toEqual([
      {
        ids: ['a'],
        from: { a: { x: 0, y: 0, w: 100, h: 40 } },
        to: { a: { x: 0, y: 0, w: 140, h: 50 } },
        via: 'command',
        doc: PICTURE,
      },
    ]);
    expect(box(store, 'a')).toEqual({ x: 0, y: 0, w: 140, h: 50 });
  });

  it('holds a least and a most size, in whole units', () => {
    const store = storeWith(bounded);
    store.run(resize, { id: 'a', box: { x: 0, y: 0, w: 900, h: 10 } });
    expect(box(store, 'a')).toEqual({ x: 0, y: 0, w: 200, h: 40 });
    const odd = storeWith(() => ({ a: { x: 0.4, y: 0, w: 50.6, h: 0.2 } }));
    odd.run(resize, { id: 'a', box: { x: 0, y: 0, w: 90, h: 30 } });
    expect(box(odd, 'a')).toEqual({ x: 0, y: 0, w: 51, h: 1 });
  });

  it('sizes a frame as a node', () => {
    const store = storeWith(bounded);
    store.run(resize, { id: 'g', box: { x: 400, y: 0, w: 600, h: 100 } });
    expect(box(store, 'g')).toEqual({ x: 400, y: 0, w: 200, h: 100 });
  });

  it('refuses the whole resize when it answers false, and the policy says so', () => {
    const store = storeWith(q => (q.ids.includes('b') ? false : q.to));
    const before = store.getState().doc;
    const out = store.run(resizeBy, { ids: ['a', 'b'], by: { x: 10, y: 0 } });
    expect(out.ok && out.changed).toBe(false);
    expect(out.ok && out.refusal).toEqual({ by: 'onResize' });
    expect(store.getState().doc).toBe(before);
    const ctx = contextFor(before, { policy: store.getState().policy });
    expect(
      policyRefusal(ctx, resizeBy, { ids: ['a', 'b'], by: { x: 10, y: 0 } })
    ).toEqual({ by: 'onResize' });
    store.run(resizeBy, { ids: ['a'], by: { x: 10, y: 0 } });
    expect(box(store, 'a').w).toBe(110);
  });

  it('is asked by resizeBy as keys, and lands a run of presses on a grid of its own', () => {
    const via: string[] = [];
    const store = storeWith(q => {
      via.push(q.via);
      return Object.fromEntries(
        q.ids.map(id => {
          const b = q.to[id] as { x: number; y: number; w: number; h: number };
          return [
            id,
            { ...b, w: Math.ceil(b.w / 25) * 25, h: Math.ceil(b.h / 25) * 25 },
          ];
        })
      );
    });
    store.run(resizeBy, { ids: ['a'], by: { x: 1, y: 1 }, source: 'keys' });
    expect(box(store, 'a')).toEqual({ x: 0, y: 0, w: 125, h: 50 });
    store.run(resizeBy, { ids: ['a'], by: { x: 1, y: 1 }, source: 'keys' });
    expect(box(store, 'a')).toEqual({ x: 0, y: 0, w: 150, h: 75 });
    expect(via).toEqual(['keys', 'keys']);
  });

  it('is asked by matchSize and resizeSelection, and keeps a fixed aspect', () => {
    const square: OnResize = q =>
      Object.fromEntries(
        q.ids.map(id => {
          const b = q.to[id] as { x: number; y: number; w: number; h: number };
          return [id, { ...b, h: b.w }];
        })
      );
    const store = storeWith(square);
    store.run(matchSize, { ids: ['a', 'b'] });
    expect(box(store, 'b')).toEqual({ x: 200, y: 0, w: 100, h: 100 });
    store.run(resizeSelection, {
      ids: ['a', 'b'],
      to: { x: 0, y: 0, w: 600, h: 100 },
    });
    const a = box(store, 'a');
    expect(a.w).toBe(a.h);
  });

  it('is not asked again for a drag, which asked itself', () => {
    const onResize = vi.fn<OnResize>(() => false);
    const store = storeWith(onResize);
    store.run(resize, {
      id: 'a',
      box: { x: 0, y: 0, w: 140, h: 40 },
      source: 'pointer',
    });
    expect(onResize).not.toHaveBeenCalled();
    expect(box(store, 'a').w).toBe(140);
  });

  it('is not asked by moves, with the policy stepped round, nor while resize is off', () => {
    const onResize = vi.fn<OnResize>(() => false);
    const store = storeWith(onResize);
    store.run(moveBy, { ids: ['a'], by: { x: 5, y: 0 } });
    store.run(
      resize,
      { id: 'a', box: { x: 5, y: 0, w: 50, h: 40 } },
      { ignorePolicy: true }
    );
    expect(box(store, 'a').w).toBe(50);
    store.setPolicy({ onResize, abilities: { resize: false } });
    store.run(resize, { id: 'a', box: { x: 5, y: 0, w: 70, h: 40 } });
    expect(onResize).not.toHaveBeenCalled();
  });

  it('is not asked about a lifeline header, which the sequence layout places', () => {
    const onResize = vi.fn<OnResize>(() => false);
    const seq = doc({
      kind: 'sequence',
      nodes: [
        { id: 'p', shape: 'lifeline', label: 'P' },
        { id: 'q', shape: 'lifeline', label: 'Q' },
      ],
      edges: [{ id: 'm', from: 'p', to: 'q', label: 'hi' }],
    });
    const store = storeWith(onResize, seq);
    store.run(resize, { id: 'p', box: { x: 0, y: 0, w: 160, h: 50 } });
    expect(onResize).not.toHaveBeenCalled();
    expect(box(store, 'p').w).toBe(160);
  });

  it('takes the editor own boxes when it throws or answers nonsense, warning once each', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const throwing = storeWith(() => {
      throw new Error('broken');
    });
    throwing.run(resize, { id: 'a', box: { x: 0, y: 0, w: 120, h: 40 } });
    throwing.run(resize, { id: 'a', box: { x: 0, y: 0, w: 130, h: 40 } });
    expect(box(throwing, 'a').w).toBe(130);
    expect(warn).toHaveBeenCalledTimes(1);
    const odd = storeWith(() => ({ a: { x: 0, y: 0, w: Number.NaN, h: 1 } }));
    odd.run(resize, { id: 'a', box: { x: 0, y: 0, w: 90, h: 40 } });
    expect(box(odd, 'a').w).toBe(90);
    const stray = storeWith((() => 7) as unknown as OnResize);
    stray.run(resize, { id: 'a', box: { x: 0, y: 0, w: 80, h: 40 } });
    expect(box(stray, 'a').w).toBe(80);
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it('keeps the policy object shared when none is given', () => {
    const store = createDiagramStore({ doc: PICTURE });
    expect(store.getState().policy.onResize).toBeUndefined();
  });
});
