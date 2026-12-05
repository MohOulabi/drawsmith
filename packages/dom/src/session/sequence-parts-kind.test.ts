// @vitest-environment happy-dom
/* The parts of a sequence diagram pinned to a lifeline, edited by hand
   through the sequence kind: an activation bar's ends and body dragged
   from message to message and onto another lifeline, a bar added by the
   button beside a lifeline, and a note dragged to another lifeline, side
   and place in time and sized by its squares, each one undo step, by
   pointer, by finger and by keys. */

import type { DiagramDoc, DiagramNode, NodeBox, Point } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { sequence } from '@drawsmith/core/kinds';
import { describe, expect, it, vi } from 'vitest';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const s = setUpSessions();

const SEQ: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Web app', shape: 'lifeline' },
    { id: 'b', label: 'Orders', shape: 'lifeline' },
    { id: 'c', label: 'Payments', shape: 'lifeline' },
    {
      id: 'bar',
      label: '',
      shape: 'rect',
      lifeline: 'b',
      messageRange: { from: 0, to: 1 },
    },
    {
      id: 'note',
      label: 'Check stock',
      shape: 'note',
      lifeline: 'c',
      noteSide: 'right',
      messageRange: { from: 1, to: 2 },
    },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'order' },
    { id: 'm1', from: 'b', to: 'c', variant: 'message', label: 'charge' },
    { id: 'm2', from: 'c', to: 'b', variant: 'message', label: 'paid' },
    { id: 'm3', from: 'b', to: 'a', variant: 'message', label: 'done' },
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

function node(store: DiagramStore, id: string): DiagramNode {
  const n = store.getState().doc.nodes.find(x => x.id === id);
  if (!n) throw new Error(`no ${id}`);
  return n;
}

const steps = (store: DiagramStore) => store.getState().history.undo.length;

const middle = (b: NodeBox) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

function click(editor: EditorSession, at: Point) {
  s.pointer(editor, s.svg(), 'pointerdown', at);
  s.pointer(editor, window, 'pointerup', at);
  s.runFrames();
}

/** Waits until `id` is drawn with its top at `y`. */
async function drawnAt(editor: EditorSession, id: string, y: number) {
  await vi.waitFor(() => {
    s.runFrames();
    expect(box(editor, id).y).toBe(y);
  });
}

async function open(doc: DiagramDoc = SEQ, options = {}) {
  const got = await s.open(doc, options);
  s.runFrames();
  return got;
}

describe('an activation bar edited by hand', () => {
  it('has a square at each end, which steps from message to message', async () => {
    const { store, editor } = await open();
    store.select(['bar']);
    s.runFrames();
    const b = box(editor, 'bar');
    const x = b.x + b.w / 2;
    expect(editor.getOverlay().handles?.map(h => [h.handle, h.x, h.y])).toEqual(
      [
        ['barTop', x, b.y],
        ['barBottom', x, b.y + b.h],
      ]
    );
    const before = steps(store);
    // The bottom end to the last message, live.
    s.drag(editor, { x, y: b.y + b.h }, { x, y: line(editor, 'm3') + 3 });
    s.runFrames();
    expect(node(store, 'bar').messageRange).toEqual({ from: 0, to: 3 });
    expect(steps(store)).toBe(before + 1);
    expect(store.getState().history.undo[0]?.name.command).toBe(
      'resizeActivation'
    );
    // The top end past the bottom stops at it.
    const t = box(editor, 'bar');
    s.drag(editor, { x, y: t.y }, { x, y: line(editor, 'm3') + 80 });
    s.runFrames();
    expect(node(store, 'bar').messageRange).toEqual({ from: 3, to: 3 });
    store.undo();
    store.undo();
    expect(node(store, 'bar').messageRange).toEqual({ from: 0, to: 1 });
    editor.destroy();
  });

  it('is dragged along its lifeline keeping what it covers, and onto another', async () => {
    const { store, editor } = await open();
    const b = box(editor, 'bar');
    const at = middle(b);
    const down = line(editor, 'm2') - line(editor, 'm0');
    s.drag(editor, at, { x: at.x, y: at.y + down });
    s.runFrames();
    expect(node(store, 'bar')).toMatchObject({
      lifeline: 'b',
      messageRange: { from: 2, to: 3 },
    });
    expect(store.getState().history.undo[0]?.name.command).toBe(
      'moveActivation'
    );
    store.undo();
    await drawnAt(editor, 'bar', b.y);
    // Onto another lifeline's tail.
    s.drag(editor, at, { x: stem(editor, 'c'), y: at.y });
    s.runFrames();
    expect(node(store, 'bar')).toMatchObject({
      lifeline: 'c',
      messageRange: { from: 0, to: 1 },
    });
    store.undo();
    await drawnAt(editor, 'bar', b.y);
    // Let go off every lifeline, it goes back.
    const off = (stem(editor, 'b') + stem(editor, 'c')) / 2;
    const before = store.getState().doc;
    s.drag(editor, at, { x: off, y: at.y + down });
    s.runFrames();
    expect(store.getState().doc).toBe(before);
    editor.destroy();
  });

  it('steps by the arrow keys, and its bottom end with Shift', async () => {
    const { store, editor } = await open();
    store.select(['bar']);
    s.runFrames();
    s.key('ArrowDown');
    expect(node(store, 'bar').messageRange).toEqual({ from: 1, to: 2 });
    s.key('ArrowDown', { shiftKey: true });
    expect(node(store, 'bar').messageRange).toEqual({ from: 1, to: 3 });
    s.key('ArrowUp', { shiftKey: true });
    s.key('ArrowUp');
    expect(node(store, 'bar').messageRange).toEqual({ from: 0, to: 1 });
    // Up from the first message goes nowhere.
    const doc = store.getState().doc;
    s.key('ArrowUp');
    expect(store.getState().doc).toBe(doc);
    editor.destroy();
  });

  it('is added by the button beside a lifeline, where the host gives the kind', async () => {
    const { store, editor } = await open(SEQ, { kinds: [sequence] });
    store.select(['a']);
    s.runFrames();
    const plus = editor
      .getOverlay()
      .kindHandles?.find(h => h.name === 'addActivation');
    expect(plus?.word).toBe('Add an activation');
    if (!plus) throw new Error('no button');
    const count = store.getState().doc.nodes.length;
    click(editor, { x: plus.x, y: plus.y });
    s.runFrames();
    const added = store.getState().doc.nodes.at(-1);
    expect(store.getState().doc.nodes).toHaveLength(count + 1);
    expect(added).toMatchObject({
      lifeline: 'a',
      messageRange: { from: 0, to: 0 },
    });
    expect(store.getState().selection).toEqual([added?.id]);
    editor.destroy();
  });

  it('keeps a locked bar, and says so', async () => {
    const doc = {
      ...SEQ,
      nodes: SEQ.nodes.map(n => (n.id === 'bar' ? { ...n, locked: true } : n)),
    };
    const { store, editor } = await open(doc);
    const at = middle(box(editor, 'bar'));
    const before = store.getState().doc;
    s.drag(editor, at, { x: at.x, y: at.y + 150 });
    s.runFrames();
    expect(store.getState().doc).toBe(before);
    expect(editor.getAnnouncement()).toBe(
      'Locked, so the sequence diagram did not change.'
    );
    editor.destroy();
  });
});

describe('a note edited by hand', () => {
  it('is dragged over a lifeline, beside another and between other messages', async () => {
    const { store, editor } = await open();
    const b = box(editor, 'note');
    const at = middle(b);
    const before = steps(store);
    // Its middle onto the tail of Orders: over it.
    s.drag(editor, at, { x: at.x + stem(editor, 'b') - at.x, y: at.y });
    s.runFrames();
    expect(node(store, 'note')).toMatchObject({ lifeline: 'b' });
    expect(node(store, 'note').noteSide).toBeUndefined();
    expect(steps(store)).toBe(before + 1);
    expect(editor.getAnnouncement()).toBe(
      'Moved Check stock. It is now over Orders.'
    );
    // To the left of Web app, and up before the first message.
    const n = middle(box(editor, 'note'));
    s.drag(editor, n, {
      x: stem(editor, 'a') - 120,
      y: line(editor, 'm0') - 20,
    });
    s.runFrames();
    expect(node(store, 'note')).toMatchObject({
      lifeline: 'a',
      noteSide: 'left',
      messageRange: { from: 0, to: 0 },
    });
    expect(editor.getAnnouncement()).toBe(
      'Moved Check stock. It is now to the left of Web app. It is now before order.'
    );
    store.undo();
    store.undo();
    expect(node(store, 'note')).toMatchObject({ ...SEQ.nodes[4] });
    editor.destroy();
  });

  it('moves by the arrow keys: across the places a note can take, and in time', async () => {
    const { store, editor } = await open();
    store.select(['note']);
    s.runFrames();
    s.key('ArrowLeft');
    expect(node(store, 'note').noteSide).toBeUndefined();
    expect(editor.getAnnouncement()).toBe('It is now over Payments.');
    s.key('ArrowLeft');
    expect(node(store, 'note')).toMatchObject({
      lifeline: 'c',
      noteSide: 'left',
    });
    s.key('ArrowLeft');
    expect(node(store, 'note')).toMatchObject({
      lifeline: 'b',
      noteSide: 'right',
    });
    s.key('ArrowDown');
    expect(node(store, 'note').messageRange).toEqual({ from: 2, to: 3 });
    s.key('ArrowUp');
    s.key('ArrowUp');
    expect(node(store, 'note').messageRange).toEqual({ from: 0, to: 1 });
    editor.destroy();
  });

  it('is sized by its squares, never smaller than its words, and by the keys', async () => {
    const { store, editor } = await open();
    store.select(['note']);
    s.runFrames();
    const b = box(editor, 'note');
    expect(editor.getOverlay().handles?.map(h => h.handle)).toEqual([
      'e',
      'se',
      's',
    ]);
    const before = steps(store);
    const corner = { x: b.x + b.w, y: b.y + b.h };
    s.drag(editor, corner, { x: corner.x + 40, y: corner.y + 30 });
    s.runFrames();
    expect(node(store, 'note')).toMatchObject({ w: b.w + 40, h: b.h + 30 });
    expect(node(store, 'note').x).toBeUndefined();
    expect(steps(store)).toBe(before + 1);
    const after = box(editor, 'note');
    expect([after.x, after.w, after.h]).toEqual([b.x, b.w + 40, b.h + 30]);
    // Pulled far in, it stops at what its words need.
    s.drag(
      editor,
      { x: after.x + after.w, y: after.y + after.h / 2 },
      { x: after.x - 200, y: after.y + after.h / 2 }
    );
    s.runFrames();
    const least = node(store, 'note').w ?? 0;
    expect(least).toBeGreaterThan(10);
    expect(least).toBeLessThan(b.w);
    editor.destroy();
  });

  it('keeps a note over two lifelines over both, and moves it in time', async () => {
    const doc: DiagramDoc = {
      ...SEQ,
      nodes: SEQ.nodes.map(n =>
        n.id === 'note'
          ? {
              id: 'note',
              label: 'Both',
              shape: 'note',
              lifeline: 'b',
              lifelineTo: 'c',
              messageRange: { from: 1, to: 2 },
            }
          : n
      ),
    };
    const { store, editor } = await open(doc);
    const at = middle(box(editor, 'note'));
    s.drag(editor, at, { x: at.x - 200, y: line(editor, 'm3') + 30 });
    s.runFrames();
    expect(node(store, 'note')).toMatchObject({
      lifeline: 'b',
      lifelineTo: 'c',
      messageRange: { from: 3, to: 4 },
    });
    editor.destroy();
  });

  it('is put down as a note where a note is placed', async () => {
    const { store, editor } = await open();
    const at = { x: stem(editor, 'a'), y: line(editor, 'm1') + 10 };
    editor.place.arm({ shape: 'note', label: 'Later' });
    click(editor, at);
    s.runFrames();
    const added = store.getState().doc.nodes.at(-1);
    expect(added).toMatchObject({
      shape: 'note',
      label: 'Later',
      lifeline: 'a',
      messageRange: { from: 1, to: 2 },
    });
    editor.destroy();
  });

  it('moves under a finger as under the pointer', async () => {
    const { store, editor } = await open();
    const at = middle(box(editor, 'bar'));
    const down = line(editor, 'm2') - line(editor, 'm0');
    store.select(['bar']);
    s.runFrames();
    s.drag(
      editor,
      at,
      { x: at.x, y: at.y + down },
      { init: { pointerType: 'touch' } }
    );
    s.runFrames();
    expect(node(store, 'bar').messageRange).toEqual({ from: 2, to: 3 });
    editor.destroy();
  });
});
