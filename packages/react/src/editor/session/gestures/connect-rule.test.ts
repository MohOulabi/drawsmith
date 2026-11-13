// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import { describe, expect, it, vi } from 'vitest';
import type { ConnectionQuestion, ConnectionRule } from '../connection-rule';
import type { EditorSession } from '../session';
import { setUpSessions } from '../test-session';
import { PORT_OFFSET } from './connect';

const s = setUpSessions();

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 300, y: 0 },
    { id: 'c', label: 'C', x: 0, y: 240 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

function box(editor: EditorSession, id: string) {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return b;
}

function center(editor: EditorSession, id: string): Point {
  const b = box(editor, id);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

function right(editor: EditorSession, id: string): Point {
  const b = box(editor, id);
  return {
    x: b.x + b.w + PORT_OFFSET / editor.viewport.get().zoom,
    y: b.y + b.h / 2,
  };
}

/** Presses on `from` and moves to `to` without letting go; with `node`
 *  given, that node is selected first so its points show. */
function hold(
  editor: EditorSession,
  from: Point,
  to: Point,
  node?: string
): void {
  if (node) {
    editor.store.select([node]);
    s.runFrames();
  }
  s.pointer(editor, s.svg(), 'pointerdown', from);
  for (const t of [0.5, 1]) {
    s.pointer(editor, window, 'pointermove', {
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t,
    });
    s.runFrames();
  }
}

function release(editor: EditorSession, at: Point): void {
  s.pointer(editor, window, 'pointerup', at);
  s.runFrames();
}

describe('a connection rule', () => {
  it('shows a refused node with its reason and changes nothing on the drop', async () => {
    const rule: ConnectionRule = q =>
      q.to.id === 'c' ? { allowed: false, reason: 'C takes no input' } : true;
    const { store, editor } = await s.open(DOC, { connectionRule: rule });
    const before = store.getState().doc;
    hold(editor, right(editor, 'a'), center(editor, 'c'), 'a');
    const marks = editor.getOverlay().connect;
    expect(marks?.refused).toMatchObject({
      id: 'c',
      reason: 'C takes no input',
    });
    expect(marks?.target).toBe(null);
    expect(marks?.ports.some(p => p.id === 'c')).toBe(false);
    release(editor, center(editor, 'c'));
    expect(store.getState().doc).toBe(before);
    expect(editor.getRefusal()).toMatchObject({
      from: { id: 'a', port: 'right' },
      to: { id: 'c' },
      reason: 'C takes no input',
    });
    expect(editor.getAnnouncement()).toBe('Not connected: C takes no input');
    // The next press clears it.
    s.pointer(editor, s.svg(), 'pointerdown', { x: 900, y: 700 });
    s.pointer(editor, window, 'pointerup', { x: 900, y: 700 });
    expect(editor.getRefusal()).toBe(null);
  });

  it('offers only the points it allows, and a body drop takes the nearest of them', async () => {
    const rule: ConnectionRule = q =>
      q.to.id !== 'c' || q.to.port === 'top' || q.to.port === 'left';
    const { store, editor } = await s.open(DOC, { connectionRule: rule });
    hold(editor, right(editor, 'a'), center(editor, 'c'), 'a');
    const marks = editor.getOverlay().connect;
    expect(marks?.ports.filter(p => p.id === 'c').map(p => p.port)).toEqual([
      'top',
      'left',
    ]);
    expect(marks?.refused).toBe(null);
    release(editor, center(editor, 'c'));
    const added = store.getState().doc.edges.find(e => e.to === 'c');
    expect(added).toMatchObject({ from: 'a', fromPort: 'right' });
    expect(['top', 'left']).toContain(added?.toPort);
  });

  it('is asked about each target at most once a frame', async () => {
    const asked: string[][] = [[]];
    const rule: ConnectionRule = q => {
      asked.at(-1)?.push(`${q.to.id}:${q.to.port ?? ''}`);
      return q.to.port !== undefined;
    };
    const { store, editor } = await s.open(DOC, { connectionRule: rule });
    store.select(['a']);
    s.runFrames();
    s.pointer(editor, s.svg(), 'pointerdown', right(editor, 'a'));
    for (const dx of [10, 20, 30]) {
      asked.push([]);
      const at = center(editor, 'c');
      s.pointer(editor, window, 'pointermove', { x: at.x + dx, y: at.y });
      s.pointer(editor, window, 'pointermove', { x: at.x - dx, y: at.y });
      s.runFrames();
      editor.getOverlay();
    }
    for (const frame of asked) expect(new Set(frame).size).toBe(frame.length);
    expect(asked.flat().length).toBeGreaterThan(0);
    release(editor, center(editor, 'c'));
  });

  it('guards moving an end, and tells it which end and which edge', async () => {
    const seen: ConnectionQuestion[] = [];
    const rule: ConnectionRule = q => {
      seen.push(q);
      return q.to.id !== 'c';
    };
    const { store, editor } = await s.open(DOC, { connectionRule: rule });
    store.select(['ab']);
    s.runFrames();
    const ends = editor.getOverlay().connect?.ends ?? [];
    const to = ends.find(e => e.end === 'to') as Point;
    const before = store.getState().doc;
    hold(editor, to, center(editor, 'c'));
    expect(editor.getOverlay().connect?.refused?.id).toBe('c');
    release(editor, center(editor, 'c'));
    expect(store.getState().doc).toBe(before);
    expect(seen.at(-1)).toMatchObject({
      dragging: 'to',
      from: { id: 'a' },
      edge: { id: 'ab' },
    });
  });

  it('guards connectSelected, and leaves the host’s own ops alone', async () => {
    const rule: ConnectionRule = () => ({ allowed: false, reason: 'no' });
    const { store, editor } = await s.open(DOC, { connectionRule: rule });
    store.select(['a', 'c']);
    const done = editor.perform({ type: 'command', name: 'connectSelected' });
    expect(done).toBe(false);
    expect(store.getState().doc.edges).toHaveLength(1);
    expect(editor.getRefusal()).toMatchObject({
      from: { id: 'a' },
      to: { id: 'c' },
      reason: 'no',
    });
    store.apply([{ op: 'add', edge: { id: 'ac', from: 'a', to: 'c' } }]);
    expect(store.getState().doc.edges).toHaveLength(2);
  });

  it('takes a rule that throws as yes, warning once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const rule: ConnectionRule = () => {
      throw new Error('broken');
    };
    const { store, editor } = await s.open(DOC, { connectionRule: rule });
    hold(editor, right(editor, 'a'), center(editor, 'c'), 'a');
    release(editor, center(editor, 'c'));
    expect(store.getState().doc.edges.some(e => e.to === 'c')).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('can be given and taken away while the session runs', async () => {
    const { store, editor } = await s.open(DOC);
    editor.setConnectionRule(() => false);
    hold(editor, right(editor, 'a'), center(editor, 'c'), 'a');
    release(editor, center(editor, 'c'));
    expect(store.getState().doc.edges).toHaveLength(1);
    expect(editor.getAnnouncement()).toBe('Not connected.');
    editor.setConnectionRule(undefined);
    hold(editor, right(editor, 'a'), center(editor, 'c'), 'a');
    release(editor, center(editor, 'c'));
    expect(store.getState().doc.edges).toHaveLength(2);
  });
});
