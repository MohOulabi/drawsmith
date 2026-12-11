// @vitest-environment happy-dom
/* The fragments of a sequence diagram edited by hand through the sequence
   kind: a fragment's top and bottom edges dragged past messages, the
   fragment slid over other messages, a section's rule dragged between its
   messages, a fragment drawn round the messages selected and round the
   message it is put down on, each one undo step, by pointer, by finger
   and by keys. */

import type { DiagramDoc, DiagramNode, NodeBox, Point } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { sequence } from '@drawsmith/core/kinds';
import { describe, expect, it } from 'vitest';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const s = setUpSessions();

const SEQ: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Web app', shape: 'lifeline' },
    { id: 'b', label: 'Orders', shape: 'lifeline' },
    {
      id: 'frag',
      label: 'alt',
      guard: 'in stock',
      shape: 'fragment',
      messageRange: { from: 1, to: 3 },
      branches: [{ at: 3, label: 'else' }],
    },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'order' },
    { id: 'm1', from: 'b', to: 'a', variant: 'message', label: 'reserve' },
    { id: 'm2', from: 'a', to: 'b', variant: 'message', label: 'pay' },
    { id: 'm3', from: 'b', to: 'a', variant: 'message', label: 'sorry' },
    { id: 'm4', from: 'a', to: 'b', variant: 'message', label: 'bye' },
  ],
};

function box(editor: EditorSession, id: string): NodeBox {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  return b;
}

function line(editor: EditorSession, id: string): number {
  const y = editor.getGeometry()?.edges.find(e => e.id === id)?.points[0]?.y;
  if (y === undefined) throw new Error(`no ${id}`);
  return y;
}

function frag(store: DiagramStore): DiagramNode {
  const n = store.getState().doc.nodes.find(x => x.id === 'frag');
  if (!n) throw new Error('no fragment');
  return n;
}

const steps = (store: DiagramStore) => store.getState().history.undo.length;
const last = (store: DiagramStore) =>
  store.getState().history.undo[0]?.name.command;

function click(editor: EditorSession, at: Point) {
  s.pointer(editor, s.svg(), 'pointerdown', at);
  s.pointer(editor, window, 'pointerup', at);
  s.runFrames();
}

async function open(doc: DiagramDoc = SEQ, options = {}) {
  const got = await s.open(doc, options);
  s.runFrames();
  return got;
}

function selected(store: DiagramStore, ids: string[]) {
  store.select(ids);
  s.runFrames();
}

describe('a fragment edited by hand', () => {
  it('has a square on its top and bottom edges, which take messages in and let them go', async () => {
    const { store, editor } = await open();
    selected(store, ['frag']);
    const b = box(editor, 'frag');
    const x = b.x + b.w / 2;
    expect(editor.getOverlay().handles?.map(h => [h.handle, h.x, h.y])).toEqual(
      [
        ['fragmentTop', x, b.y],
        ['fragmentBottom', x, b.y + b.h],
      ]
    );
    const before = steps(store);
    s.drag(editor, { x, y: b.y + b.h }, { x, y: line(editor, 'm4') + 4 });
    s.runFrames();
    expect(frag(store).messageRange).toEqual({ from: 1, to: 4 });
    expect(steps(store)).toBe(before + 1);
    expect(last(store)).toBe('setFragmentRange');
    expect(editor.getAnnouncement()).toContain('alt now holds 4 messages.');
    // The top edge past the bottom stops at it, and its section goes
    // empty after the one message left.
    const t = box(editor, 'frag');
    s.drag(editor, { x, y: t.y }, { x, y: line(editor, 'm4') + 90 });
    s.runFrames();
    expect(frag(store).messageRange).toEqual({ from: 4, to: 4 });
    store.undo();
    store.undo();
    expect(frag(store).messageRange).toEqual({ from: 1, to: 3 });
    expect(frag(store).branches).toEqual([{ at: 3, label: 'else' }]);
    editor.destroy();
  });

  it('slides over the messages by its tab, its section with it', async () => {
    const { store, editor } = await open();
    const b = box(editor, 'frag');
    const at = { x: b.x + 8, y: b.y + 8 };
    const up = line(editor, 'm0') - line(editor, 'm1');
    const before = steps(store);
    s.drag(editor, at, { x: at.x, y: at.y + up });
    s.runFrames();
    expect(frag(store)).toMatchObject({
      messageRange: { from: 0, to: 2 },
      branches: [{ at: 2, label: 'else' }],
    });
    expect(steps(store)).toBe(before + 1);
    expect(last(store)).toBe('moveFragment');
    editor.destroy();
  });

  it('slides over the messages by any part of its border, away from its tab', async () => {
    const up = (editor: EditorSession) =>
      line(editor, 'm0') - line(editor, 'm1');
    const presses = (b: NodeBox) => [
      { x: b.x + b.w * 0.75, y: b.y },
      { x: b.x + b.w, y: b.y + b.h / 2 },
      { x: b.x, y: b.y + b.h * 0.6 },
    ];
    for (const pick of [0, 1, 2]) {
      const { store, editor } = await open();
      const b = box(editor, 'frag');
      const at = presses(b)[pick] as Point;
      s.drag(editor, at, { x: at.x, y: at.y + up(editor) });
      s.runFrames();
      expect(frag(store).messageRange).toEqual({ from: 0, to: 2 });
      expect(last(store)).toBe('moveFragment');
      editor.destroy();
    }
  });

  it('moves a section’s rule by its grip, and stops short of the first message', async () => {
    const { store, editor } = await open();
    selected(store, ['frag']);
    const grip = editor
      .getOverlay()
      .kindHandles?.find(h => h.name === 'section:0');
    expect(grip?.word).toBe('Section line');
    if (!grip) throw new Error('no grip');
    const from = { x: grip.x, y: grip.y };
    s.drag(editor, from, { x: from.x, y: line(editor, 'm2') - 6 });
    s.runFrames();
    expect(frag(store).branches).toEqual([{ at: 2, label: 'else' }]);
    expect(last(store)).toBe('moveSection');
    expect(editor.getAnnouncement()).toContain(
      'The section now starts at pay.'
    );
    store.undo();
    // Above the fragment the first section keeps its message.
    s.drag(editor, from, { x: from.x, y: line(editor, 'm0') - 20 });
    s.runFrames();
    expect(frag(store).branches).toEqual([{ at: 2, label: 'else' }]);
    editor.destroy();
  });

  it('steps by the keys: the fragment, its bottom edge with Shift, a rule from its grip', async () => {
    const { store, editor } = await open();
    selected(store, ['frag']);
    s.key('ArrowUp');
    expect(frag(store).messageRange).toEqual({ from: 0, to: 2 });
    expect(editor.getAnnouncement()).toContain('It now covers order to pay.');
    s.key('ArrowDown');
    s.key('ArrowDown', { shiftKey: true });
    expect(frag(store).messageRange).toEqual({ from: 1, to: 4 });
    s.key('ArrowUp', { shiftKey: true });
    expect(frag(store).messageRange).toEqual({ from: 1, to: 3 });
    // Left and right are not the fragment's.
    const doc = store.getState().doc;
    s.key('ArrowLeft');
    expect(store.getState().doc).toBe(doc);
    // The keys reach the rule's grip, and the arrows then move the rule.
    s.key('k', { altKey: true });
    expect(editor.getAnnouncement()).toContain('Section line');
    s.key('ArrowUp');
    expect(frag(store).branches).toEqual([{ at: 2, label: 'else' }]);
    s.key('ArrowDown');
    s.key('ArrowDown');
    expect(frag(store).branches).toEqual([{ at: 4, label: 'else' }]);
    expect(editor.getAnnouncement()).toContain(
      'The section is now empty, after the last message.'
    );
    editor.destroy();
  });

  it('is drawn round the messages selected by the button beside the first', async () => {
    const { store, editor } = await open(SEQ, { kinds: [sequence] });
    selected(store, ['m0', 'm1']);
    const plus = editor.getOverlay().kindHandles?.find(h => h.name === 'wrap');
    expect(plus?.word).toBe('Wrap in a fragment');
    if (!plus) throw new Error('no button');
    const before = steps(store);
    click(editor, { x: plus.x, y: plus.y });
    const added = store.getState().doc.nodes.at(-1);
    expect(added).toMatchObject({
      shape: 'fragment',
      label: 'loop',
      messageRange: { from: 0, to: 1 },
    });
    expect(steps(store)).toBe(before + 1);
    expect(store.getState().selection).toEqual([added?.id]);
    editor.destroy();
  });

  it('is put down round the message nearest where it is placed', async () => {
    const { store, editor } = await open();
    const at = { x: box(editor, 'a').x + 150, y: line(editor, 'm4') + 6 };
    editor.place.arm({ shape: 'fragment', label: 'opt' });
    click(editor, at);
    const added = store.getState().doc.nodes.at(-1);
    expect(added).toMatchObject({
      shape: 'fragment',
      label: 'opt',
      messageRange: { from: 4, to: 4 },
    });
    editor.destroy();
  });

  it('keeps a locked fragment, and says so', async () => {
    const doc = {
      ...SEQ,
      nodes: SEQ.nodes.map(n => (n.id === 'frag' ? { ...n, locked: true } : n)),
    };
    const { store, editor } = await open(doc);
    const b = box(editor, 'frag');
    const at = { x: b.x + 8, y: b.y + 8 };
    const before = store.getState().doc;
    s.drag(editor, at, { x: at.x, y: at.y - 80 });
    s.runFrames();
    expect(store.getState().doc).toBe(before);
    expect(editor.getAnnouncement()).toBe(
      'Locked, so the sequence diagram did not change.'
    );
    editor.destroy();
  });

  it('takes a message in under a finger as under the pointer', async () => {
    const { store, editor } = await open();
    selected(store, ['frag']);
    const b = box(editor, 'frag');
    const x = b.x + b.w / 2;
    s.drag(
      editor,
      { x, y: b.y + b.h },
      { x, y: line(editor, 'm4') + 4 },
      { init: { pointerType: 'touch' } }
    );
    s.runFrames();
    expect(frag(store).messageRange).toEqual({ from: 1, to: 4 });
    editor.destroy();
  });
});
