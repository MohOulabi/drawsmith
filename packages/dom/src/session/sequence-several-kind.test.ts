// @vitest-environment happy-dom
/* Several things of a sequence diagram moved together by hand through the
   sequence kind: selected lifelines dragged as one, with the lifelines
   between them left where they are drawn, selected messages dragged as
   one, a fragment dragged with the messages it holds, each one undo step,
   by pointer, by finger and by keys. */

import type { DiagramDoc, NodeBox } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { sequence } from '@drawsmith/core/kinds';
import { describe, expect, it, vi } from 'vitest';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const s = setUpSessions();

const SEQ: DiagramDoc = {
  version: 1,
  groups: [{ id: 'seq', frame: false, layout: { name: 'sequence' } }],
  nodes: [
    { id: 'box', label: 'Box', x: -400, y: 0, w: 120, h: 60 },
    { id: 'a', label: 'Web app', shape: 'lifeline', group: 'seq' },
    { id: 'b', label: 'Orders', shape: 'lifeline', group: 'seq' },
    { id: 'c', label: 'Payments', shape: 'lifeline', group: 'seq' },
    { id: 'd', label: 'Bank', shape: 'lifeline', group: 'seq' },
    {
      id: 'loop',
      label: 'loop',
      shape: 'fragment',
      messageRange: { from: 0, to: 1 },
      group: 'seq',
    },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'order' },
    { id: 'm1', from: 'b', to: 'c', variant: 'message', label: 'charge' },
    { id: 'm2', from: 'c', to: 'd', variant: 'message', label: 'pay' },
    { id: 'm3', from: 'd', to: 'a', variant: 'message', label: 'done' },
  ],
};

function box(editor: EditorSession, id: string): NodeBox {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  return b;
}

const stem = (editor: EditorSession, id: string): number =>
  box(editor, id).x + box(editor, id).w / 2;

function line(editor: EditorSession, id: string): number {
  const y = editor.getGeometry()?.edges.find(e => e.id === id)?.points[0]?.y;
  if (y === undefined) throw new Error(`no ${id}`);
  return y;
}

const lifelines = (store: DiagramStore) =>
  store
    .getState()
    .doc.nodes.filter(n => n.shape === 'lifeline')
    .map(n => n.id);

const messages = (store: DiagramStore) =>
  store.getState().doc.edges.map(e => e.id);

const range = (store: DiagramStore, id: string) =>
  store.getState().doc.nodes.find(n => n.id === id)?.messageRange;

const steps = (store: DiagramStore) => store.getState().history.undo.length;

const middle = (b: NodeBox) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

async function open(doc: DiagramDoc = SEQ, options = {}) {
  const got = await s.open(doc, options);
  s.runFrames();
  return got;
}

/** Where the middle of message `id`'s line is. */
function onLine(editor: EditorSession, id: string) {
  const points = editor.getGeometry()?.edges.find(e => e.id === id)?.points;
  const a = points?.[0];
  const b = points?.at(-1);
  if (!a || !b) throw new Error(`no ${id}`);
  return { x: (a.x + b.x) / 2, y: a.y };
}

describe('several lifelines dragged as one', () => {
  it('go across together, and those between them stay where they are', async () => {
    const { store, editor } = await open();
    store.select(['a', 'c']);
    s.runFrames();
    const was = Object.fromEntries(
      ['a', 'b', 'c', 'd'].map(id => [id, stem(editor, id)])
    );
    const before = steps(store);
    const at = middle(box(editor, 'a'));
    s.drag(editor, at, { x: at.x + 60, y: at.y });
    s.runFrames();
    expect(stem(editor, 'a')).toBe((was.a as number) + 60);
    expect(stem(editor, 'c')).toBe((was.c as number) + 60);
    expect(stem(editor, 'b')).toBe(was.b);
    expect(stem(editor, 'd')).toBe(was.d);
    expect(lifelines(store)).toEqual(['a', 'b', 'c', 'd']);
    expect(steps(store)).toBe(before + 1);
    expect(store.getState().history.undo[0]?.name).toMatchObject({
      command: 'moveLifeline',
      ids: ['a', 'c'],
    });
    expect(editor.getAnnouncement()).toBe('Moved 2 elements');
    store.undo();
    await vi.waitFor(() => {
      s.runFrames();
      expect(stem(editor, 'a')).toBe(was.a);
      expect(stem(editor, 'c')).toBe(was.c);
    });
    editor.destroy();
  });

  it('each take the turn its own tail lands at', async () => {
    const { store, editor } = await open();
    store.select(['a', 'b']);
    s.runFrames();
    const was = { c: stem(editor, 'c'), d: stem(editor, 'd') };
    const far = stem(editor, 'd') - stem(editor, 'a') + 60;
    const at = middle(box(editor, 'b'));
    s.drag(editor, at, { x: at.x + far, y: at.y });
    s.runFrames();
    expect(lifelines(store)).toEqual(['c', 'd', 'a', 'b']);
    expect(stem(editor, 'c')).toBe(was.c);
    expect(stem(editor, 'd')).toBe(was.d);
    // Asked 60 past d, a lands over d's header: it stands as far from it
    // as the layout stands two headers, 40 apart, instead.
    const clear = box(editor, 'a').w / 2 + box(editor, 'd').w / 2 + 40;
    expect(stem(editor, 'a')).toBe(was.d + clear);
    expect(box(editor, 'b').x).toBeGreaterThan(
      box(editor, 'a').x + box(editor, 'a').w
    );
    // Escape takes the whole drag back.
    const order = lifelines(store);
    const from = middle(box(editor, 'a'));
    s.drag(editor, from, { x: from.x - 200, y: from.y }, { release: false });
    s.key('Escape');
    s.pointer(editor, window, 'pointerup', from);
    s.runFrames();
    expect(lifelines(store)).toEqual(order);
    editor.destroy();
  });

  it('drop their headers together, each no lower than its first message', async () => {
    const { store, editor } = await open();
    store.select(['a', 'd']);
    s.runFrames();
    const at = middle(box(editor, 'a'));
    s.drag(editor, at, { x: at.x, y: at.y + 30 });
    s.runFrames();
    const drop = (id: string) =>
      store.getState().doc.nodes.find(n => n.id === id)?.drop;
    expect(drop('a')).toBe(30);
    expect(drop('d')).toBe(30);
    expect(drop('b')).toBeUndefined();
    // Further than the first message allows, each stops above its own.
    const again = middle(box(editor, 'a'));
    s.drag(editor, again, { x: again.x, y: again.y + 400 });
    s.runFrames();
    for (const id of ['a', 'd']) {
      const b = box(editor, id);
      const first = id === 'a' ? line(editor, 'm0') : line(editor, 'm2');
      expect(b.y + b.h).toBeLessThan(first);
    }
    editor.destroy();
  });

  it('leave a locked one of them where it is', async () => {
    const { store, editor } = await open({
      ...SEQ,
      nodes: SEQ.nodes.map(n => (n.id === 'c' ? { ...n, locked: true } : n)),
    });
    store.select(['a', 'c']);
    s.runFrames();
    const was = { a: stem(editor, 'a'), c: stem(editor, 'c') };
    const at = middle(box(editor, 'a'));
    s.drag(editor, at, { x: at.x + 60, y: at.y });
    s.runFrames();
    expect(stem(editor, 'a')).toBe(was.a + 60);
    expect(stem(editor, 'c')).toBe(was.c);
    editor.destroy();
  });

  it('move under a finger as under the pointer', async () => {
    const { store, editor } = await open();
    store.select(['a', 'c']);
    s.runFrames();
    const was = { a: stem(editor, 'a'), c: stem(editor, 'c') };
    const at = middle(box(editor, 'a'));
    s.drag(
      editor,
      at,
      { x: at.x + 60, y: at.y },
      { init: { pointerType: 'touch' } }
    );
    s.runFrames();
    expect(stem(editor, 'a')).toBe(was.a + 60);
    expect(stem(editor, 'c')).toBe(was.c + 60);
    editor.destroy();
  });

  it('step a place along by the arrow keys, as one undo step', async () => {
    const { store, editor } = await open();
    store.select(['a', 'b']);
    s.runFrames();
    const before = steps(store);
    s.key('ArrowRight');
    s.runFrames();
    expect(lifelines(store)).toEqual(['c', 'a', 'b', 'd']);
    expect(steps(store)).toBe(before + 1);
    expect(editor.getAnnouncement()).toBe('Moved 2 elements');
    s.key('ArrowLeft');
    s.runFrames();
    expect(lifelines(store)).toEqual(['a', 'b', 'c', 'd']);
    editor.destroy();
  });

  it('are the ones moved when a message is selected with them', async () => {
    const { store, editor } = await open();
    store.select(['a', 'c', 'm3']);
    s.runFrames();
    const was = { a: stem(editor, 'a'), c: stem(editor, 'c') };
    const at = middle(box(editor, 'a'));
    s.drag(editor, at, { x: at.x + 60, y: at.y });
    s.runFrames();
    expect(stem(editor, 'a')).toBe(was.a + 60);
    expect(stem(editor, 'c')).toBe(was.c + 60);
    expect(messages(store)).toEqual(['m0', 'm1', 'm2', 'm3']);
    editor.destroy();
  });
});

describe('a frame round lifelines dragged by its title', () => {
  const FRAMED: DiagramDoc = {
    ...SEQ,
    groups: [
      ...(SEQ.groups ?? []),
      { id: 'shop', label: 'Shop', group: 'seq' },
    ],
    nodes: SEQ.nodes.map(n =>
      n.id === 'b' || n.id === 'c' ? { ...n, group: 'shop' } : n
    ),
  };

  /** A point on the title of frame `id`. */
  function onTitle(editor: EditorSession, id: string) {
    const f = editor.getGeometry()?.groups.find(g => g.id === id);
    if (!f) throw new Error(`no ${id}`);
    return { x: f.x + 24, y: f.y + 10 };
  }

  it('takes its lifelines across together, as one step named for it', async () => {
    const { store, editor } = await open(FRAMED);
    const was = Object.fromEntries(
      ['a', 'b', 'c', 'd'].map(id => [id, stem(editor, id)])
    );
    const tops = { b: box(editor, 'b').y, c: box(editor, 'c').y };
    const before = steps(store);
    const at = onTitle(editor, 'shop');
    // Across and down: a frame only goes across.
    s.drag(editor, at, { x: at.x + 60, y: at.y + 50 });
    s.runFrames();
    expect(stem(editor, 'b')).toBe((was.b as number) + 60);
    expect(stem(editor, 'c')).toBe((was.c as number) + 60);
    expect(stem(editor, 'a')).toBe(was.a);
    // The lifeline after it moves along just enough to stay clear of its
    // headers.
    expect(stem(editor, 'd')).toBeGreaterThan(was.d as number);
    expect(box(editor, 'd').x - box(editor, 'c').x - box(editor, 'c').w).toBe(
      8
    );
    expect(box(editor, 'b').y).toBe(tops.b);
    expect(box(editor, 'c').y).toBe(tops.c);
    expect(steps(store)).toBe(before + 1);
    expect(store.getState().history.undo[0]?.name).toMatchObject({
      command: 'moveLifeline',
      ids: ['shop'],
      names: ['Shop'],
    });
    expect(editor.getAnnouncement()).toBe('Moved Shop');
    editor.destroy();
  });

  it('keeps them side by side past a lifeline outside it', async () => {
    const { store, editor } = await open(FRAMED);
    const at = onTitle(editor, 'shop');
    // Far enough for the first of them alone to pass the last lifeline.
    const far = stem(editor, 'd') - stem(editor, 'c') + 30;
    s.drag(editor, at, { x: at.x + far, y: at.y });
    s.runFrames();
    const order = lifelines(store);
    expect(Math.abs(order.indexOf('b') - order.indexOf('c'))).toBe(1);
    expect(order.indexOf('b')).toBeLessThan(order.indexOf('c'));
    const from = onTitle(editor, 'shop');
    s.drag(editor, from, { x: from.x + 2000, y: from.y });
    s.runFrames();
    expect(lifelines(store)).toEqual(['a', 'd', 'b', 'c']);
    for (const id of ['b', 'c'])
      expect(store.getState().doc.nodes.find(n => n.id === id)?.group).toBe(
        'shop'
      );
    editor.destroy();
  });

  it('leaves a locked lifeline of it where it is', async () => {
    const { editor } = await open({
      ...FRAMED,
      nodes: FRAMED.nodes.map(n => (n.id === 'c' ? { ...n, locked: true } : n)),
    });
    const was = { b: stem(editor, 'b'), c: stem(editor, 'c') };
    const at = onTitle(editor, 'shop');
    s.drag(editor, at, { x: at.x - 40, y: at.y });
    s.runFrames();
    expect(stem(editor, 'b')).toBe(was.b - 40);
    expect(stem(editor, 'c')).toBe(was.c);
    editor.destroy();
  });

  it('moves under a finger as under the pointer', async () => {
    const { editor } = await open(FRAMED);
    const was = { b: stem(editor, 'b'), c: stem(editor, 'c') };
    const at = onTitle(editor, 'shop');
    s.drag(
      editor,
      at,
      { x: at.x + 60, y: at.y },
      { init: { pointerType: 'touch' } }
    );
    s.runFrames();
    expect(stem(editor, 'b')).toBe(was.b + 60);
    expect(stem(editor, 'c')).toBe(was.c + 60);
    editor.destroy();
  });

  it('steps a place along by the arrow keys', async () => {
    const { store, editor } = await open(FRAMED);
    store.select(['shop']);
    s.runFrames();
    s.key('ArrowRight');
    s.runFrames();
    expect(lifelines(store)).toEqual(['a', 'd', 'b', 'c']);
    expect(editor.getAnnouncement()).toBe('Moved Shop');
    s.key('ArrowLeft');
    s.key('ArrowLeft');
    s.runFrames();
    expect(lifelines(store)).toEqual(['b', 'c', 'a', 'd']);
    editor.destroy();
  });
});

describe('several messages dragged as one', () => {
  it('go down together, each to the place its own line lands at, and what held them goes with them', async () => {
    const { store, editor } = await open();
    store.select(['m0', 'm1']);
    s.runFrames();
    const before = steps(store);
    const gap = line(editor, 'm1') - line(editor, 'm0');
    const at = onLine(editor, 'm0');
    const down = line(editor, 'm2') - line(editor, 'm0') + 20;
    s.drag(editor, at, { x: at.x, y: at.y + down });
    s.runFrames();
    // The rows are evenly apart, so the second of them passes the last
    // message as the first passes the third.
    expect(messages(store)).toEqual(['m2', 'm0', 'm3', 'm1']);
    expect(line(editor, 'm1') - line(editor, 'm0')).toBeGreaterThanOrEqual(gap);
    expect(range(store, 'loop')).toEqual({ from: 1, to: 3 });
    expect(steps(store)).toBe(before + 1);
    expect(editor.getAnnouncement()).toBe('Moved 2 elements');
    store.undo();
    expect(messages(store)).toEqual(['m0', 'm1', 'm2', 'm3']);
    expect(range(store, 'loop')).toEqual({ from: 0, to: 1 });
    editor.destroy();
  });

  it('step a place later and earlier by the arrow keys', async () => {
    const { store, editor } = await open();
    store.select(['m0', 'm1']);
    s.runFrames();
    s.key('ArrowDown');
    s.runFrames();
    expect(messages(store)).toEqual(['m2', 'm0', 'm1', 'm3']);
    expect(range(store, 'loop')).toEqual({ from: 1, to: 2 });
    expect(editor.getAnnouncement()).toBe('Moved 2 elements');
    s.key('ArrowUp');
    s.runFrames();
    expect(messages(store)).toEqual(['m0', 'm1', 'm2', 'm3']);
    editor.destroy();
  });
});

describe('a fragment dragged with the messages it holds', () => {
  it('takes them along once Select contents has picked them', async () => {
    const { store, editor } = await open();
    store.select(['loop']);
    s.runFrames();
    editor.perform({ type: 'selectContents' });
    s.runFrames();
    expect(store.getState().selection).toEqual(['loop', 'm0', 'm1']);
    const b = box(editor, 'loop');
    const down = line(editor, 'm2') - line(editor, 'm0') + 20;
    // By its border, on the left.
    s.drag(
      editor,
      { x: b.x, y: b.y + b.h / 2 },
      { x: b.x, y: b.y + b.h / 2 + down }
    );
    s.runFrames();
    expect(messages(store)).toEqual(['m2', 'm0', 'm3', 'm1']);
    expect(range(store, 'loop')).toEqual({ from: 1, to: 3 });
    expect(store.getState().history.undo[0]?.name.command).toBe('moveMessage');
    editor.destroy();
  });

  it('slides over the messages when it alone is selected', async () => {
    const { store, editor } = await open();
    const b = box(editor, 'loop');
    const down = line(editor, 'm1') - line(editor, 'm0');
    s.drag(
      editor,
      { x: b.x, y: b.y + b.h / 2 },
      { x: b.x, y: b.y + b.h / 2 + down }
    );
    s.runFrames();
    expect(messages(store)).toEqual(['m0', 'm1', 'm2', 'm3']);
    expect(range(store, 'loop')).toEqual({ from: 1, to: 2 });
    expect(store.getState().history.undo[0]?.name.command).toBe('moveFragment');
    editor.destroy();
  });
});

describe('the sequence kind’s menu rows, run as the menu runs them', () => {
  /** Runs the row of the kind's menu that shows the word under `label`. */
  function runRow(editor: EditorSession, label: string): boolean {
    const row = sequence.menu?.find(r => r.label === label);
    if (!row?.command) throw new Error(`no command row ${label}`);
    return editor.perform({
      type: 'command',
      name: row.command,
      args: row.args ?? {},
    });
  }

  const SPACED: DiagramDoc = {
    ...SEQ,
    nodes: SEQ.nodes.map(n =>
      n.id === 'b'
        ? { ...n, room: 60, drop: 3 }
        : n.id === 'd'
          ? { ...n, drop: 3 }
          : n
    ),
  };
  const node = (store: DiagramStore, id: string) =>
    store.getState().doc.nodes.find(n => n.id === id);

  it('space the selected lifelines evenly', async () => {
    const { store, editor } = await open(SPACED);
    store.select(['a', 'b', 'c', 'd']);
    s.runFrames();
    expect(stem(editor, 'b') - stem(editor, 'a')).not.toBe(
      stem(editor, 'c') - stem(editor, 'b')
    );
    const before = steps(store);
    expect(runRow(editor, 'spaceEvenly')).toBe(true);
    await vi.waitFor(() => {
      s.runFrames();
      const gaps = [
        stem(editor, 'b') - stem(editor, 'a'),
        stem(editor, 'c') - stem(editor, 'b'),
        stem(editor, 'd') - stem(editor, 'c'),
      ];
      expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1);
    });
    expect(steps(store)).toBe(before + 1);
    expect(lifelines(store)).toEqual(['a', 'b', 'c', 'd']);
    editor.destroy();
  });

  it('put the selected headers on one row', async () => {
    const { store, editor } = await open({
      ...SEQ,
      nodes: SEQ.nodes.map(n => (n.id === 'c' ? { ...n, drop: 40 } : n)),
    });
    store.select(['a', 'c']);
    s.runFrames();
    expect(box(editor, 'c').y).not.toBe(box(editor, 'a').y);
    expect(runRow(editor, 'alignTops')).toBe(true);
    await vi.waitFor(() => {
      s.runFrames();
      expect(box(editor, 'c').y).toBe(box(editor, 'a').y);
    });
    editor.destroy();
  });

  it('tidy the whole diagram where it is the only thing drawn, once', async () => {
    const { store, editor } = await open({
      ...SPACED,
      nodes: SPACED.nodes.filter(n => n.id !== 'box'),
    });
    const before = steps(store);
    expect(runRow(editor, 'tidyAll')).toBe(true);
    s.runFrames();
    expect(node(store, 'b')).not.toHaveProperty('drop');
    expect(node(store, 'd')).not.toHaveProperty('drop');
    expect(node(store, 'b')?.room).toBe(60);
    expect(steps(store)).toBe(before + 1);
    expect(store.getState().history.undo[0]?.name.command).toBe('tidy');
    expect(lifelines(store)).toEqual(['a', 'b', 'c', 'd']);
    expect(messages(store)).toEqual(['m0', 'm1', 'm2', 'm3']);
    // Tidy already: nothing to do.
    expect(runRow(editor, 'tidyAll')).toBe(false);
    expect(steps(store)).toBe(before + 1);
    editor.destroy();
  });

  it('tidy only what is selected, and leave a locked lifeline as it is', async () => {
    const { store, editor } = await open({
      ...SPACED,
      nodes: SPACED.nodes.map(n => (n.id === 'd' ? { ...n, locked: true } : n)),
    });
    store.select(['b']);
    s.runFrames();
    expect(runRow(editor, 'tidyParts')).toBe(true);
    s.runFrames();
    expect(node(store, 'b')).not.toHaveProperty('drop');
    expect(node(store, 'd')?.drop).toBe(3);
    store.select([]);
    runRow(editor, 'tidyAll');
    s.runFrames();
    expect(node(store, 'd')?.drop).toBe(3);
    editor.destroy();
  });
});
