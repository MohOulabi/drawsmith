// @vitest-environment happy-dom
/* A lifeline taken into a frame round lifelines (a Mermaid `box`) and out
   of one by hand, through the sequence kind: the frame it would land in
   outlined while it is dragged, one undo step named for the frame, and
   the arrow keys taking it in or out first where a step crosses the
   frame's edge. */

import type { DiagramDoc, NodeBox } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { describe, expect, it } from 'vitest';
import { corpusFile } from '../test-files';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const s = setUpSessions();

const DOC: DiagramDoc = {
  version: 1,
  groups: [
    { id: 'seq', frame: false, layout: { name: 'sequence' } },
    { id: 'shop', label: 'Shop', group: 'seq' },
  ],
  nodes: [
    { id: 'box', label: 'Box', x: -400, y: 0, w: 120, h: 60 },
    { id: 'a', label: 'Web app', shape: 'lifeline', group: 'seq' },
    { id: 'b', label: 'Orders', shape: 'lifeline', group: 'shop' },
    { id: 'c', label: 'Payments', shape: 'lifeline', group: 'shop' },
    { id: 'd', label: 'Bank', shape: 'lifeline', group: 'seq' },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'order' },
    { id: 'm1', from: 'c', to: 'd', variant: 'message', label: 'pay' },
  ],
};

function box(editor: EditorSession, id: string): NodeBox {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  return b;
}

const middle = (b: NodeBox) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const stem = (editor: EditorSession, id: string) => middle(box(editor, id)).x;

const lifelines = (store: DiagramStore) =>
  store
    .getState()
    .doc.nodes.filter(n => n.shape === 'lifeline')
    .map(n => n.id);
const frameOf = (store: DiagramStore, id: string) =>
  store.getState().doc.nodes.find(n => n.id === id)?.group;

async function open(doc: DiagramDoc = DOC) {
  const got = await s.open(doc);
  s.runFrames();
  return got;
}

describe('a lifeline dragged into or out of a frame', () => {
  it('joins the frame it is dropped in, outlined meanwhile, as one step named for it', async () => {
    const { store, editor } = await open();
    const before = store.getState().history.undo.length;
    const at = middle(box(editor, 'd'));
    const to = { x: (stem(editor, 'b') + stem(editor, 'c')) / 2, y: at.y };
    s.drag(editor, at, to, { release: false });
    s.runFrames();
    expect(editor.getOverlay().drop).toMatchObject({
      type: 'group',
      id: 'shop',
    });
    s.pointer(editor, window, 'pointerup', to);
    s.runFrames();
    expect(lifelines(store)).toEqual(['a', 'b', 'd', 'c']);
    expect(frameOf(store, 'd')).toBe('shop');
    expect(store.getState().history.undo.length).toBe(before + 1);
    expect(store.getState().history.undo[0]?.name).toMatchObject({
      command: 'moveLifeline',
      value: 'joined',
      names: ['Bank', 'Shop'],
    });
    expect(editor.getAnnouncement()).toBe('Moved Bank into Shop');
    store.undo();
    s.runFrames();
    expect(lifelines(store)).toEqual(['a', 'b', 'c', 'd']);
    expect(frameOf(store, 'd')).toBe('seq');
    editor.destroy();
  });

  it('joins a frame through a gap narrower than its header, clear of the headers beside it', async () => {
    const wide: DiagramDoc = {
      ...DOC,
      nodes: DOC.nodes.map(n => (n.id === 'd' ? { ...n, w: 240 } : n)),
    };
    const { store, editor } = await open(wide);
    const b = stem(editor, 'b');
    const c = stem(editor, 'c');
    expect(c - b).toBeLessThan(box(editor, 'd').w);
    const at = middle(box(editor, 'd'));
    s.drag(editor, at, { x: (b + c) / 2, y: at.y });
    s.runFrames();
    expect(lifelines(store)).toEqual(['a', 'b', 'd', 'c']);
    expect(frameOf(store, 'd')).toBe('shop');
    const heads = ['a', 'b', 'd', 'c'].map(id => box(editor, id));
    for (let k = 1; k < heads.length; k++) {
      const p = heads[k - 1] as NodeBox;
      const q = heads[k] as NodeBox;
      expect(p.x + p.w).toBeLessThanOrEqual(q.x);
    }
    // The frame still holds its lifelines, the one taken in among them.
    const frame = editor.getGeometry()?.groups.find(g => g.id === 'shop');
    if (!frame) throw new Error('no frame');
    for (const id of ['b', 'd', 'c']) {
      const h = box(editor, id);
      expect(h.x).toBeGreaterThanOrEqual(frame.x);
      expect(h.x + h.w).toBeLessThanOrEqual(frame.x + frame.w);
    }
    editor.destroy();
  });

  it('leaves the frame it is dragged out of, with no outline', async () => {
    const { store, editor } = await open();
    const at = middle(box(editor, 'b'));
    const to = { x: box(editor, 'a').x - 60, y: at.y };
    s.drag(editor, at, to, { release: false });
    s.runFrames();
    expect(editor.getOverlay().drop).toBeNull();
    s.pointer(editor, window, 'pointerup', to);
    s.runFrames();
    expect(lifelines(store)).toEqual(['b', 'a', 'c', 'd']);
    expect(frameOf(store, 'b')).toBe('seq');
    expect(frameOf(store, 'c')).toBe('shop');
    expect(editor.getAnnouncement()).toBe('Moved Orders out of Shop');
    editor.destroy();
  });
});

describe('a lifeline stepped across a frame edge by the arrow keys', () => {
  it('goes out of its frame at its edge, and in again', async () => {
    const { store, editor } = await open();
    store.select(['c']);
    s.runFrames();
    s.key('ArrowRight');
    s.runFrames();
    expect(lifelines(store)).toEqual(['a', 'b', 'c', 'd']);
    expect(frameOf(store, 'c')).toBe('seq');
    expect(editor.getAnnouncement()).toBe('Moved Payments out of Shop');
    s.key('ArrowLeft');
    s.runFrames();
    expect(frameOf(store, 'c')).toBe('shop');
    expect(editor.getAnnouncement()).toBe('Moved Payments into Shop');
    s.key('ArrowLeft');
    s.runFrames();
    expect(lifelines(store)).toEqual(['a', 'c', 'b', 'd']);
    expect(frameOf(store, 'c')).toBe('shop');
    editor.destroy();
  });
});

describe('a frame dragged by its title past a lifeline outside it', () => {
  /** The checkout of the corpus with the order and payment services in a
   *  frame. */
  function checkout(): DiagramDoc {
    const text = corpusFile('mermaid/sequence/checkout-payment.mmd').replace(
      /( {4}participant O as Order service\n {4}participant P as Payment service\n)/,
      '    box Shop\n$1    end\n'
    );
    const read = fromMermaid(text);
    if (read.status !== 'ok') throw new Error(read.status);
    return read.doc;
  }

  const shopOf = (doc: DiagramDoc) =>
    doc.groups?.find(g => g.label === 'Shop')?.id as string;

  /** A point on the title of frame `id`. */
  function onTitle(editor: EditorSession, id: string) {
    const f = editor.getGeometry()?.groups.find(g => g.id === id);
    if (!f) throw new Error(`no ${id}`);
    return { x: f.x + 24, y: f.y + 10 };
  }

  /** Whether the headers of `a` and `b` overlap as drawn. */
  const overlap = (editor: EditorSession, a: string, b: string) => {
    const p = box(editor, a);
    const q = box(editor, b);
    return (
      p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h
    );
  };

  /** Whether any header of the frame's lifelines overlaps one outside. */
  const overlaps = (editor: EditorSession) =>
    ['O', 'P'].some(inside =>
      ['C', 'W', 'S', 'K'].some(outside => overlap(editor, inside, outside))
    );

  it('stops clear of the header beside it until it passes that lifeline', async () => {
    const doc = checkout();
    const shop = shopOf(doc);
    const { store, editor } = await open(doc);
    const at = onTitle(editor, shop);
    s.drag(editor, at, { x: at.x - 200, y: at.y });
    s.runFrames();
    expect(lifelines(store)).toEqual(['C', 'W', 'O', 'P', 'S', 'K']);
    expect(overlaps(editor)).toBe(false);
    editor.destroy();
  });

  it('takes its turn before it once past it, those after it moving along, as one step named for it', async () => {
    const doc = checkout();
    const shop = shopOf(doc);
    const { store, editor } = await open(doc);
    const before = store.getState().history.undo.length;
    const at = onTitle(editor, shop);
    s.drag(editor, at, { x: at.x - 240, y: at.y });
    s.runFrames();
    expect(lifelines(store)).toEqual(['C', 'O', 'P', 'W', 'S', 'K']);
    expect(overlaps(editor)).toBe(false);
    expect(store.getState().history.undo.length).toBe(before + 1);
    expect(store.getState().history.undo[0]?.name).toMatchObject({
      ids: [shop],
      names: ['Shop'],
    });
    expect(editor.getAnnouncement()).toBe('Moved Shop');
    store.undo();
    s.runFrames();
    expect(lifelines(store)).toEqual(['C', 'W', 'O', 'P', 'S', 'K']);
    editor.destroy();
  });

  it('takes its turn by the arrow keys clear of the headers beside it', async () => {
    const doc = checkout();
    const shop = shopOf(doc);
    const { store, editor } = await open(doc);
    store.select([shop]);
    s.runFrames();
    s.key('ArrowLeft');
    s.runFrames();
    expect(lifelines(store)).toEqual(['C', 'O', 'P', 'W', 'S', 'K']);
    expect(overlaps(editor)).toBe(false);
    s.key('ArrowRight');
    s.key('ArrowRight');
    s.runFrames();
    expect(lifelines(store)).toEqual(['C', 'W', 'S', 'O', 'P', 'K']);
    expect(overlaps(editor)).toBe(false);
    editor.destroy();
  });
});

describe('lifelines kept clear by their columns, whatever their drop', () => {
  const RAISED: DiagramDoc = {
    version: 1,
    kind: 'sequence',
    groups: [{ id: 'shop', label: 'Shop' }],
    nodes: [
      { id: 'client', label: 'Client', shape: 'lifeline' },
      { id: 'service', label: 'Service', shape: 'lifeline', group: 'shop' },
      { id: 'store', label: 'Store', shape: 'lifeline', group: 'shop' },
      { id: 'kafka', label: 'Kafka', shape: 'lifeline' },
    ],
    edges: [
      {
        id: 'm0',
        from: 'client',
        to: 'service',
        variant: 'message',
        label: 'order',
      },
      {
        id: 'm1',
        from: 'service',
        to: 'store',
        variant: 'message',
        label: 'save',
      },
      {
        id: 'm2',
        from: 'store',
        to: 'service',
        variant: 'message',
        label: 'saved',
      },
      {
        id: 'm3',
        from: 'service',
        to: 'kafka',
        variant: 'message',
        label: 'event',
      },
      {
        id: 'm4',
        from: 'service',
        to: 'client',
        variant: 'message',
        label: 'done',
      },
    ],
  };

  /** Whether the columns of `a` and `b`, their headers' extents across,
   *  overlap or come nearer than the room between headers. */
  const tooNear = (editor: EditorSession, a: string, b: string) => {
    const p = box(editor, a);
    const q = box(editor, b);
    return p.x < q.x + q.w + 8 && q.x < p.x + p.w + 8;
  };

  /** Drags the header of `id` by `by`. */
  const dragHead = (
    editor: EditorSession,
    id: string,
    by: { x: number; y: number }
  ) => {
    const at = middle(box(editor, id));
    s.drag(editor, at, { x: at.x + by.x, y: at.y + by.y });
    s.runFrames();
  };

  it('keeps a raised lifeline out of a frame dragged past it', async () => {
    const { store, editor } = await open(RAISED);
    dragHead(editor, 'client', { x: 0, y: -120 });
    expect(
      store.getState().doc.nodes.find(n => n.id === 'client')?.drop
    ).toBeLessThan(0);
    const f = editor.getGeometry()?.groups.find(g => g.id === 'shop');
    if (!f) throw new Error('no frame');
    const at = { x: f.x + 24, y: f.y + 10 };
    s.drag(editor, at, { x: at.x - 190, y: at.y });
    s.runFrames();
    expect(lifelines(store)).toEqual(['service', 'store', 'client', 'kafka']);
    for (const inside of ['service', 'store'])
      for (const outside of ['client', 'kafka'])
        expect(tooNear(editor, inside, outside)).toBe(false);
    const frame = editor.getGeometry()?.groups.find(g => g.id === 'shop');
    if (!frame) throw new Error('no frame');
    expect(stem(editor, 'client')).toBeGreaterThan(frame.x + frame.w);
    editor.destroy();
  });

  it('keeps a lifeline dropped beside a raised or lowered one clear of its column', async () => {
    for (const dy of [-120, 120]) {
      const plain: DiagramDoc = {
        ...RAISED,
        groups: [],
        nodes: RAISED.nodes.map(({ group: _g, ...n }) => n),
      };
      const { store, editor } = await open(plain);
      store.select(['store']);
      s.runFrames();
      // Store's header raised above the row, or lowered below it.
      for (let k = 0; k < 40; k++) {
        const d = store.getState().doc.nodes.find(n => n.id === 'store')?.drop;
        if (d !== undefined && Math.abs(d) >= 100) break;
        s.key(dy < 0 ? 'ArrowUp' : 'ArrowDown', { shiftKey: true });
        s.runFrames();
      }
      expect(
        store.getState().doc.nodes.find(n => n.id === 'store')?.drop
      ).not.toBeUndefined();
      // Kafka let go just past Store's tail, between Service and Store.
      const x = stem(editor, 'store') - 10;
      dragHead(editor, 'kafka', { x: x - stem(editor, 'kafka'), y: 0 });
      expect(lifelines(store)).toEqual(['client', 'service', 'kafka', 'store']);
      for (const [a, b] of [
        ['service', 'kafka'],
        ['kafka', 'store'],
      ] as const)
        expect(tooNear(editor, a, b)).toBe(false);
      editor.destroy();
    }
  });
});
