// @vitest-environment happy-dom
import type { DiagramDoc, NodeBox, Point } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import type { EditorSession } from '../session';
import { setUpSessions } from '../test-session';

const sessions = setUpSessions();

/* Three lifelines and three messages, with a bar on B over the first two
   and a note tied to the last. */
const SEQ: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Web app', shape: 'lifeline' },
    { id: 'b', label: 'Orders', shape: 'lifeline' },
    { id: 'c', label: 'Payments', shape: 'lifeline' },
    {
      id: 'bar',
      shape: 'rect',
      lifeline: 'b',
      messageRange: { from: 0, to: 1 },
    },
    {
      id: 'note',
      shape: 'note',
      label: 'done',
      lifeline: 'a',
      messageRange: { from: 2, to: 2 },
    },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'order' },
    { id: 'm1', from: 'b', to: 'c', variant: 'message', label: 'charge' },
    { id: 'm2', from: 'b', to: 'a', variant: 'message', label: 'placed' },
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
  edges: [...SEQ.edges, { id: 'plain', from: 'box', to: 'a' }],
};

function head(editor: EditorSession, id: string): NodeBox {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  return b;
}

const stem = (editor: EditorSession, id: string): number => {
  const b = head(editor, id);
  return b.x + b.w / 2;
};

function line(editor: EditorSession, id: string): number {
  const y = editor.getGeometry()?.edges.find(e => e.id === id)?.points[0]?.y;
  if (y === undefined) throw new Error(`no ${id}`);
  return y;
}

const messages = (store: DiagramStore) =>
  store
    .getState()
    .doc.edges.filter(e => e.variant === 'message')
    .map(e => e.id);

const edge = (store: DiagramStore, id: string) =>
  store.getState().doc.edges.find(e => e.id === id);

/** Halfway between the lines of two messages. */
const between = (editor: EditorSession, a: string, b: string): number =>
  (line(editor, a) + line(editor, b)) / 2;

describe.each([
  ['a sequence document', SEQ],
  ['a sequence region beside a box', CANVAS],
])('editing %s by hand', (_, doc) => {
  it('draws a message from a stem at the place in time it is let go', async () => {
    const { store, editor } = await sessions.open(doc);
    const y = between(editor, 'm0', 'm1');
    sessions.drag(
      editor,
      { x: stem(editor, 'a'), y },
      { x: stem(editor, 'c'), y }
    );
    const order = messages(store);
    expect(order).toHaveLength(4);
    const added = order[1] as string;
    expect(edge(store, added)).toMatchObject({ from: 'a', to: 'c' });
    expect(edge(store, added)?.messageType).toBeUndefined();
    expect(store.getState().selection).toEqual([added]);
    expect(editor.getAnnouncement()).toBe(
      'Added a message from Web app to Payments'
    );
    // One undo step.
    expect(store.undo()).toBe(true);
    expect(messages(store)).toEqual(['m0', 'm1', 'm2']);
  });

  it('draws a self message when the drag comes back to its lifeline', async () => {
    const { store, editor } = await sessions.open(doc);
    const x = stem(editor, 'b');
    const y = between(editor, 'm1', 'm2');
    const svg = sessions.svg();
    sessions.pointer(editor, svg, 'pointerdown', { x, y });
    for (const p of [
      { x: x + 30, y },
      { x: x + 160, y },
      { x: x + 30, y },
      { x, y },
    ]) {
      sessions.pointer(editor, window, 'pointermove', p);
      sessions.runFrames();
    }
    sessions.pointer(editor, window, 'pointerup', { x, y });
    sessions.runFrames();
    const added = messages(store)[2] as string;
    expect(edge(store, added)).toMatchObject({ from: 'b', to: 'b' });
  });

  it('draws nothing when let go on its own lifeline without leaving it, or on nothing', async () => {
    const { store, editor } = await sessions.open(doc);
    const x = stem(editor, 'a');
    const y = line(editor, 'm1');
    sessions.drag(editor, { x, y }, { x, y: y + 20 });
    sessions.drag(editor, { x, y }, { x: x - 300, y });
    expect(messages(store)).toEqual(['m0', 'm1', 'm2']);
  });

  it('draws with the connect tool from a header too', async () => {
    const { store, editor } = await sessions.open(doc);
    editor.setTool('connect');
    const a = head(editor, 'a');
    sessions.drag(
      editor,
      { x: a.x + a.w / 2, y: a.y + a.h / 2 },
      { x: stem(editor, 'b'), y: line(editor, 'm2') + 30 }
    );
    expect(messages(store)).toHaveLength(4);
    expect(editor.getTool()).toBe('select');
  });

  it('shows end handles on a selected message and moves an end to another lifeline', async () => {
    const { store, editor } = await sessions.open(doc);
    store.select(['m0']);
    sessions.runFrames();
    const ends = editor.getOverlay().connect?.ends ?? [];
    expect(ends.map(e => e.end)).toEqual(['from', 'to']);
    const to = ends[1] as { x: number; y: number };
    // Let go on nothing: the end goes back.
    sessions.drag(editor, to, { x: to.x, y: to.y - 400 });
    expect(edge(store, 'm0')?.to).toBe('b');
    sessions.drag(editor, to, { x: stem(editor, 'c'), y: to.y });
    expect(edge(store, 'm0')).toMatchObject({ from: 'a', to: 'c' });
  });

  it('moves a message in time by dragging its line', async () => {
    const { store, editor } = await sessions.open(doc);
    const x = (stem(editor, 'a') + stem(editor, 'b')) / 2;
    const y = line(editor, 'm2');
    sessions.drag(editor, { x, y }, { x, y: line(editor, 'm0') - 10 });
    expect(messages(store)).toEqual(['m2', 'm0', 'm1']);
    // The note tied to it alone goes with it.
    const note = store.getState().doc.nodes.find(n => n.id === 'note');
    expect(note?.messageRange).toEqual({ from: 0, to: 0 });
    expect(store.undo()).toBe(true);
    expect(messages(store)).toEqual(['m0', 'm1', 'm2']);
  });

  it('moves a lifeline by dragging its header sideways', async () => {
    const { store, editor } = await sessions.open(doc);
    const c = head(editor, 'c');
    const from: Point = { x: c.x + c.w / 2, y: c.y + c.h / 2 };
    sessions.drag(editor, from, { x: head(editor, 'a').x - 30, y: from.y });
    const order = store
      .getState()
      .doc.nodes.filter(n => n.shape === 'lifeline')
      .map(n => n.id);
    expect(order).toEqual(['c', 'a', 'b']);
    expect(editor.getAnnouncement()).toBe('Moved Payments to another place');
  });

  it('moves the selected message and lifeline a place by the arrow keys', async () => {
    const { store, editor } = await sessions.open(doc);
    store.select(['m1']);
    sessions.key('ArrowUp');
    sessions.runFrames();
    expect(messages(store)).toEqual(['m1', 'm0', 'm2']);
    expect(editor.getAnnouncement()).toBe(
      'Moved charge to another place in time'
    );
    store.select(['a']);
    sessions.key('ArrowRight');
    sessions.runFrames();
    expect(
      store
        .getState()
        .doc.nodes.filter(n => n.shape === 'lifeline')
        .map(n => n.id)
    ).toEqual(['b', 'a', 'c']);
    // Nothing past the ends.
    store.select(['m1']);
    sessions.key('ArrowUp');
    expect(messages(store)).toEqual(['m1', 'm0', 'm2']);
  });

  it('moves a message’s ends to the next lifeline by Left and Right, Shift for the end it starts from', async () => {
    const { store, editor } = await sessions.open(doc);
    store.select(['m0']);
    sessions.key('ArrowRight');
    sessions.runFrames();
    expect(edge(store, 'm0')).toMatchObject({ from: 'a', to: 'c' });
    expect(editor.getAnnouncement()).toBe('order now goes to Payments');
    // Past the last lifeline: nothing.
    sessions.key('ArrowRight');
    sessions.runFrames();
    expect(edge(store, 'm0')).toMatchObject({ to: 'c' });
    sessions.key('ArrowRight', { shiftKey: true });
    sessions.runFrames();
    expect(edge(store, 'm0')).toMatchObject({ from: 'b', to: 'c' });
    expect(editor.getAnnouncement()).toBe('order now comes from Orders');
    // Each press is one step.
    expect(store.undo()).toBe(true);
    expect(edge(store, 'm0')).toMatchObject({ from: 'a', to: 'c' });
    expect(store.getState().doc.edges.map(e => e.id)).toContain('m0');
  });

  it('changes nothing at a locked lifeline, and says so', async () => {
    const locked: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map(n => (n.id === 'c' ? { ...n, locked: true } : n)),
    };
    const { store, editor } = await sessions.open(locked);
    const y = between(editor, 'm0', 'm1');
    sessions.drag(
      editor,
      { x: stem(editor, 'a'), y },
      { x: stem(editor, 'c'), y }
    );
    expect(messages(store)).toEqual(['m0', 'm1', 'm2']);
    expect(editor.getAnnouncement()).toBe(
      'Locked, so the sequence diagram did not change.'
    );
  });

  it('keeps to the policy: no message with connecting off, and the host is asked', async () => {
    const { store, editor } = await sessions.open(doc, {
      abilities: { connect: false },
    });
    const y = between(editor, 'm0', 'm1');
    sessions.drag(
      editor,
      { x: stem(editor, 'a'), y },
      { x: stem(editor, 'c'), y }
    );
    expect(messages(store)).toEqual(['m0', 'm1', 'm2']);
    const asked = await sessions.open(doc, {
      canConnect: q =>
        q.to.id === 'c'
          ? { allowed: false, reason: 'Payments is closed' }
          : true,
    });
    const y2 = between(asked.editor, 'm0', 'm1');
    sessions.drag(
      asked.editor,
      { x: stem(asked.editor, 'a'), y: y2 },
      { x: stem(asked.editor, 'c'), y: y2 }
    );
    expect(messages(asked.store)).toEqual(['m0', 'm1', 'm2']);
    expect(asked.editor.getAnnouncement()).toBe(
      'Not connected: Payments is closed'
    );
  });
});

describe('a selected sequence region', () => {
  it('moves whole by a drag on a lifeline, keeping its order', async () => {
    const { store, editor } = await sessions.open(CANVAS);
    store.select(['seq']);
    sessions.runFrames();
    const c = head(editor, 'c');
    const was = store.getState().doc.groups?.find(g => g.id === 'seq')?.x;
    sessions.drag(
      editor,
      { x: c.x + c.w / 2, y: c.y + c.h / 2 },
      { x: c.x + c.w / 2 + 80, y: c.y + c.h / 2 + 40 }
    );
    const now = store.getState().doc.groups?.find(g => g.id === 'seq')?.x;
    expect(now).not.toBe(was);
    expect(
      store
        .getState()
        .doc.nodes.filter(n => n.shape === 'lifeline')
        .map(n => n.id)
    ).toEqual(['a', 'b', 'c']);
  });
});
