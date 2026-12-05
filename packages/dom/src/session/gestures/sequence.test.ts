// @vitest-environment happy-dom
import type { DiagramDoc, NodeBox, Point } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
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

  it('lands a copy of a message or a lifeline with Alt held, the original staying', async () => {
    const { store, editor } = await sessions.open(doc);
    const x = (stem(editor, 'a') + stem(editor, 'b')) / 2;
    const y = line(editor, 'm0');
    sessions.drag(
      editor,
      { x, y },
      { x, y: line(editor, 'm2') + 20 },
      { init: { altKey: true } }
    );
    const made = store.getState().selection[0] as string;
    expect(messages(store)).toEqual(['m0', 'm1', 'm2', made]);
    expect(edge(store, made)).toMatchObject({ from: 'a', to: 'b' });
    const c = head(editor, 'c');
    const from: Point = { x: c.x + c.w / 2, y: c.y + c.h / 2 };
    sessions.drag(
      editor,
      from,
      { x: head(editor, 'a').x - 30, y: from.y },
      { init: { altKey: true } }
    );
    const copy = store.getState().selection[0] as string;
    const order = store
      .getState()
      .doc.nodes.filter(n => n.shape === 'lifeline')
      .map(n => n.id);
    expect(order).toEqual([copy, 'a', 'b', 'c']);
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

describe.each([
  ['a sequence document', SEQ],
  ['a sequence region beside a box', CANVAS],
])('a lifeline moved anywhere in %s', (_, doc) => {
  /** Each lifeline's tail across and header top, and the box's place. */
  const places = (editor: EditorSession) =>
    Object.fromEntries(
      ['a', 'b', 'c', 'box']
        .filter(id => editor.getGeometry()?.nodes.some(n => n.id === id))
        .map(id => [id, { x: stem(editor, id), y: head(editor, id).y }])
    );

  it('follows the pointer on both axes while the others stay', async () => {
    const { store, editor } = await sessions.open(doc);
    const before = places(editor);
    const b = head(editor, 'b');
    const from = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    sessions.drag(
      editor,
      from,
      { x: from.x + 50, y: from.y + 20 },
      {
        release: false,
      }
    );
    // Live: drawn where the pointer is before the drop.
    expect(stem(editor, 'b')).toBeCloseTo(before.b.x + 50, 0);
    sessions.pointer(editor, window, 'pointerup', {
      x: from.x + 50,
      y: from.y + 20,
    });
    sessions.runFrames();
    const after = places(editor);
    for (const [id, p] of Object.entries(before)) {
      if (id === 'b') continue;
      expect(after[id], id).toEqual(p);
    }
    expect(after.b?.x).toBeCloseTo(before.b.x + 50, 0);
    expect(after.b?.y).toBeCloseTo(before.b.y + 20, 0);
    expect(store.getState().doc.nodes.find(n => n.id === 'b')?.drop).toBe(20);
    expect(editor.getAnnouncement()).toBe('Moved Orders');
    // One step.
    expect(store.undo()).toBe(true);
    await vi.waitFor(() => {
      sessions.runFrames();
      expect(places(editor)).toEqual(before);
    });
  });

  it('keeps the rest still when the first lifeline moves', async () => {
    const { editor } = await sessions.open(doc);
    const before = places(editor);
    const a = head(editor, 'a');
    const from = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
    sessions.drag(editor, from, { x: from.x - 60, y: from.y });
    const after = places(editor);
    for (const [id, p] of Object.entries(before)) {
      if (id === 'a') continue;
      expect(after[id], id).toEqual(p);
    }
    expect(after.a?.x).toBeCloseTo(before.a.x - 60, 0);
    expect(after.a?.y).toBe(before.a.y);
  });

  it('takes its automatic place and the top row when near them', async () => {
    const { store, editor } = await sessions.open(doc);
    const b = head(editor, 'b');
    const from = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    sessions.drag(editor, from, { x: from.x + 3, y: from.y + 3 });
    const node = store.getState().doc.nodes.find(n => n.id === 'b');
    expect(node?.room).toBeUndefined();
    expect(node?.drop).toBeUndefined();
    // Cmd (Ctrl) lets it stand where it is let go.
    sessions.drag(
      editor,
      from,
      { x: from.x + 3, y: from.y + 3 },
      { mod: true }
    );
    const held = store.getState().doc.nodes.find(n => n.id === 'b');
    expect(held?.room).toBe(3);
    expect(held?.drop).toBe(3);
  });

  it('stops its header above the first thing on its lifeline, and says so', async () => {
    const { store, editor } = await sessions.open(doc);
    const c = head(editor, 'c');
    const from = { x: c.x + c.w / 2, y: c.y + c.h / 2 };
    const first = line(editor, 'm1');
    sessions.drag(editor, from, { x: from.x, y: from.y + 2000 });
    const drop = store.getState().doc.nodes.find(n => n.id === 'c')?.drop;
    expect(drop).toBeGreaterThan(0);
    expect(head(editor, 'c').y + c.h).toBeLessThan(first);
    expect(editor.getAnnouncement()).toBe('Stops at charge');
  });

  it('puts everything back on Escape', async () => {
    const { store, editor } = await sessions.open(doc);
    const before = places(editor);
    const b = head(editor, 'b');
    const from = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    sessions.drag(
      editor,
      from,
      { x: from.x + 70, y: from.y + 40 },
      {
        release: false,
      }
    );
    sessions.key('Escape');
    sessions.runFrames();
    expect(places(editor)).toEqual(before);
    expect(store.getState().canUndo).toBe(false);
  });

  it('changes nothing at a locked lifeline, and a click stays a click with moving off', async () => {
    const locked: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map(n => (n.id === 'b' ? { ...n, locked: true } : n)),
    };
    const { store, editor } = await sessions.open(locked);
    const b = head(editor, 'b');
    const from = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    sessions.drag(editor, from, { x: from.x + 60, y: from.y + 30 });
    expect(store.getState().doc.nodes.find(n => n.id === 'b')).toMatchObject({
      locked: true,
    });
    expect(store.getState().canUndo).toBe(false);
    expect(editor.getAnnouncement()).toBe(
      'Locked, so the sequence diagram did not change.'
    );
    const still = await sessions.open(doc, { abilities: { move: false } });
    const b2 = head(still.editor, 'b');
    const at = { x: b2.x + b2.w / 2, y: b2.y + b2.h / 2 };
    sessions.drag(still.editor, at, { x: at.x + 60, y: at.y });
    expect(still.store.getState().canUndo).toBe(false);
  });
});

describe.each([
  ['a sequence document', SEQ],
  ['a sequence region beside a box', CANVAS],
])('a message moved to any height in %s', (_, doc) => {
  const lines = (editor: EditorSession) =>
    Object.fromEntries(['m0', 'm1', 'm2'].map(id => [id, line(editor, id)]));
  /** A point on a message's line, between its ends. */
  const on = (editor: EditorSession, id: string): Point => {
    const p = editor.getGeometry()?.edges.find(e => e.id === id)?.points;
    const a = p?.[0] as Point;
    const b = p?.at(-1) as Point;
    return { x: (a.x + b.x) / 2, y: a.y };
  };

  it('follows the pointer down while the others stay, as one step', async () => {
    const { store, editor } = await sessions.open(doc);
    const before = lines(editor);
    const from = on(editor, 'm1');
    sessions.drag(
      editor,
      from,
      { x: from.x + 40, y: from.y + 30 },
      {
        release: false,
      }
    );
    // Live, and sideways is ignored.
    expect(line(editor, 'm1')).toBeCloseTo(before.m1 + 30, 0);
    sessions.pointer(editor, window, 'pointerup', {
      x: from.x + 40,
      y: from.y + 30,
    });
    sessions.runFrames();
    expect(lines(editor)).toEqual({ ...before, m1: before.m1 + 30 });
    expect(messages(store)).toEqual(['m0', 'm1', 'm2']);
    expect(edge(store, 'm1')?.room).toBe(30);
    expect(editor.getAnnouncement()).toBe('Moved charge');
    expect(store.undo()).toBe(true);
    await vi.waitFor(() => {
      sessions.runFrames();
      expect(lines(editor)).toEqual(before);
    });
  });

  it('takes another place in time only past another line, never level with it', async () => {
    const { store, editor } = await sessions.open(doc);
    const before = lines(editor);
    const from = on(editor, 'm1');
    sessions.drag(editor, from, { x: from.x, y: before.m0 + 2 });
    expect(messages(store)).toEqual(['m0', 'm1', 'm2']);
    expect(lines(editor)).toEqual({ ...before, m1: before.m0 });
    sessions.drag(editor, on(editor, 'm1'), { x: from.x, y: before.m0 - 20 });
    expect(messages(store)).toEqual(['m1', 'm0', 'm2']);
    expect(editor.getAnnouncement()).toBe(
      'Moved charge to another place in time'
    );
  });

  it('takes its automatic place near it, and stands where it is let go with Cmd', async () => {
    const { store, editor } = await sessions.open(doc);
    const from = on(editor, 'm2');
    sessions.drag(editor, from, { x: from.x, y: from.y + 5 });
    expect(edge(store, 'm2')?.room).toBeUndefined();
    sessions.drag(
      editor,
      on(editor, 'm2'),
      { x: from.x, y: from.y + 5 },
      { mod: true }
    );
    expect(edge(store, 'm2')?.room).toBe(5);
  });

  it('moves the selected messages together', async () => {
    const { store, editor } = await sessions.open(doc);
    const before = lines(editor);
    store.select(['m0', 'm1']);
    sessions.runFrames();
    const from = on(editor, 'm0');
    sessions.drag(editor, from, { x: from.x, y: from.y + 25 });
    expect(lines(editor)).toEqual({
      m0: before.m0 + 25,
      m1: before.m1 + 25,
      m2: before.m2,
    });
    expect(editor.getAnnouncement()).toBe('Moved 2 elements');
    expect(store.undo()).toBe(true);
  });

  it('puts everything back on Escape', async () => {
    const { store, editor } = await sessions.open(doc);
    const before = lines(editor);
    const from = on(editor, 'm0');
    sessions.drag(
      editor,
      from,
      { x: from.x, y: from.y + 50 },
      {
        release: false,
      }
    );
    sessions.key('Escape');
    sessions.runFrames();
    expect(lines(editor)).toEqual(before);
    expect(store.getState().canUndo).toBe(false);
  });

  it('draws a message at the height it is let go, the rest staying', async () => {
    const { store, editor } = await sessions.open(doc);
    // Room below the second message first.
    const from = on(editor, 'm2');
    sessions.drag(editor, from, { x: from.x, y: from.y + 150 });
    const before = lines(editor);
    const y = before.m1 + 80;
    sessions.drag(
      editor,
      { x: stem(editor, 'a'), y },
      { x: stem(editor, 'c'), y }
    );
    const added = messages(store)[2] as string;
    await vi.waitFor(() => {
      sessions.runFrames();
      expect(line(editor, added)).toBeCloseTo(y, 0);
    });
    for (const [id, v] of Object.entries(before))
      expect(line(editor, id)).toBe(v);
    expect(store.undo()).toBe(true);
    expect(messages(store)).toEqual(['m0', 'm1', 'm2']);
  });

  it('draws a self message to the side the pointer went', async () => {
    const { store, editor } = await sessions.open(doc);
    const x = stem(editor, 'b');
    const y = between(editor, 'm1', 'm2');
    const svg = sessions.svg();
    sessions.pointer(editor, svg, 'pointerdown', { x, y });
    for (const p of [
      { x: x - 30, y },
      { x: x - 120, y },
      { x, y },
    ]) {
      sessions.pointer(editor, window, 'pointermove', p);
      sessions.runFrames();
    }
    sessions.pointer(editor, window, 'pointerup', { x, y });
    sessions.runFrames();
    const added = messages(store)[2] as string;
    expect(edge(store, added)).toMatchObject({
      from: 'b',
      to: 'b',
      loopSide: 'left',
    });
  });
});

describe('a message at the edge of a loop', () => {
  const LOOP: DiagramDoc = {
    version: 1,
    kind: 'sequence',
    nodes: [
      { id: 'a', label: 'Shop', shape: 'lifeline' },
      { id: 'b', label: 'Store', shape: 'lifeline' },
      {
        id: 'loop',
        label: 'loop',
        shape: 'fragment',
        messageRange: { from: 1, to: 2 },
      },
    ],
    edges: [
      { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'Order' },
      { id: 'm1', from: 'b', to: 'a', variant: 'message', label: 'Poll' },
      { id: 'm2', from: 'a', to: 'b', variant: 'message', label: 'Answer' },
      { id: 'm3', from: 'b', to: 'a', variant: 'message', label: 'Ship' },
    ],
  };

  it('joins the loop inside its box and leaves it below, and says so', async () => {
    const { store, editor } = await sessions.open(LOOP);
    const box = head(editor, 'loop');
    const bottom = box.y + box.h;
    const p = editor.getGeometry()?.edges.find(e => e.id === 'm3')?.points;
    const x = ((p?.[0]?.x ?? 0) + (p?.at(-1)?.x ?? 0)) / 2;
    const into = Math.round((line(editor, 'm2') + bottom) / 2);
    sessions.drag(
      editor,
      { x, y: line(editor, 'm3') },
      { x, y: into },
      { mod: true }
    );
    const range = () =>
      store.getState().doc.nodes.find(n => n.id === 'loop')?.messageRange;
    expect(range()).toEqual({ from: 1, to: 3 });
    expect(line(editor, 'm3')).toBe(into);
    expect(editor.getAnnouncement()).toBe('Moved Ship. It joined loop.');
    sessions.drag(editor, { x, y: line(editor, 'm3') }, { x, y: bottom + 40 });
    expect(range()).toEqual({ from: 1, to: 2 });
    expect(editor.getAnnouncement()).toBe('Moved Ship. It left loop.');
  });
});

describe('a sequence diagram that holds every place', () => {
  const PLACED: DiagramDoc = {
    version: 1,
    kind: 'sequence',
    nodes: [
      { id: 'a', label: 'Web app', shape: 'lifeline', x: 0, y: 0 },
      { id: 'b', label: 'Orders', shape: 'lifeline', x: 260, y: 30 },
      { id: 'c', label: 'Payments', shape: 'lifeline', x: 700, y: 0 },
    ],
    edges: [
      {
        id: 'm0',
        from: 'a',
        to: 'b',
        variant: 'message',
        label: 'order',
        y: 120,
      },
      {
        id: 'm1',
        from: 'b',
        to: 'c',
        variant: 'message',
        label: 'charge',
        y: 260,
      },
      {
        id: 'm2',
        from: 'b',
        to: 'a',
        variant: 'message',
        label: 'placed',
        y: 300,
      },
    ],
  };

  it('is spaced by room at its first hand move, nothing else moving, in one step', async () => {
    const { store, editor } = await sessions.open(PLACED);
    const tops = () =>
      Object.fromEntries(
        ['a', 'b', 'c'].map(id => [
          id,
          { x: stem(editor, id), y: head(editor, id).y },
        ])
      );
    const lines = () => ['m0', 'm1', 'm2'].map(id => line(editor, id));
    const before = tops();
    const was = lines();
    const c = head(editor, 'c');
    const from = { x: c.x + c.w / 2, y: c.y + c.h / 2 };
    sessions.drag(editor, from, { x: from.x + 40, y: from.y }, { mod: true });
    const doc = store.getState().doc;
    for (const n of doc.nodes) {
      expect(n.x, n.id).toBeUndefined();
      expect(n.y, n.id).toBeUndefined();
    }
    for (const e of doc.edges) expect(e.y, e.id).toBeUndefined();
    const after = tops();
    expect(after.a).toEqual(before.a);
    expect(after.b).toEqual(before.b);
    expect(after.c).toEqual({ x: (before.c?.x ?? 0) + 40, y: before.c?.y });
    expect(lines()).toEqual(was);
    expect(editor.getAnnouncement()).toBe('Moved Payments');
    expect(store.undo()).toBe(true);
    expect(store.getState().doc.nodes.find(n => n.id === 'b')).toMatchObject({
      x: 260,
      y: 30,
    });
  });

  it('names the step by the move that turned it, a lifeline or a message', async () => {
    const { store, editor } = await sessions.open(PLACED);
    const c = head(editor, 'c');
    const from = { x: c.x + c.w / 2, y: c.y + c.h / 2 };
    sessions.drag(editor, from, { x: from.x + 40, y: from.y }, { mod: true });
    expect(store.getState().history.undo[0]?.name.command).toBe('moveLifeline');
    expect(store.undo()).toBe(true);
    sessions.runFrames();
    const p = editor.getGeometry()?.edges.find(e => e.id === 'm1')?.points;
    const a = p?.[0] as Point;
    const b = p?.at(-1) as Point;
    const at = { x: (a.x + b.x) / 2, y: a.y };
    sessions.drag(editor, at, { x: at.x, y: at.y + 20 }, { mod: true });
    const doc = store.getState().doc;
    for (const e of doc.edges) expect(e.y, e.id).toBeUndefined();
    expect(store.getState().history.undo[0]?.name.command).toBe('moveMessage');
    expect(store.getState().history.undo).toHaveLength(1);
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
