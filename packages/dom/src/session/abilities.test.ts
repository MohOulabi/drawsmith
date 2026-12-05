// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import type { Abilities, DiagramStore, EditPolicy } from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import { DEFAULT_FEEL } from './feel';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

// What a person may do, as the store's policy says it, through real
// pointer and key events on a session: each switch keeps its gesture and
// its keys from starting, and leaves everything else working.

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
    x: b.x + b.w + DEFAULT_FEEL.connect.offset / editor.viewport.get().zoom,
    y: b.y + b.h / 2,
  };
}

function dblclick(editor: EditorSession, at: Point): void {
  const p = editor.viewport.toClient(at.x, at.y);
  s.svg().dispatchEvent(
    new MouseEvent('dblclick', {
      bubbles: true,
      cancelable: true,
      clientX: p.x,
      clientY: p.y,
      button: 0,
    })
  );
}

/** A paste of one node as JSON text, as the browser hands it over. */
function pasteNode(): void {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  const text = JSON.stringify({
    version: 1,
    nodes: [{ id: 'p', label: 'P', x: 600, y: 600 }],
    edges: [],
  });
  const data = {
    getData: (type: string) => (type === 'text/plain' ? text : ''),
    setData: () => {},
  };
  Object.defineProperty(event, 'clipboardData', { value: data });
  s.svg().dispatchEvent(event);
}

const text = (store: DiagramStore) => JSON.stringify(store.getState().doc);

/** A session whose store has `policy`, once drawn. */
async function open(policy: EditPolicy) {
  return s.open(DOC, policy);
}

function off(...names: (keyof Abilities)[]): EditPolicy {
  return { abilities: Object.fromEntries(names.map(n => [n, false])) };
}

describe('a switch turned off', () => {
  it('resize: no handles are drawn, and none is hit', async () => {
    const { store, editor } = await open(off('resize'));
    store.select(['a']);
    s.runFrames();
    expect(editor.getOverlay().handles).toEqual([]);
    // Everything else still answers: the node moves.
    const before = box(editor, 'a');
    s.drag(editor, center(editor, 'a'), {
      x: center(editor, 'a').x + 40,
      y: center(editor, 'a').y,
    });
    expect(box(editor, 'a').x).not.toBe(before.x);
    // Turned on in place, the handles come back.
    store.setPolicy({});
    store.select([]);
    store.select(['a']);
    s.runFrames();
    expect(editor.getOverlay().handles.length).toBe(8);
  });

  it('connect: no connection points, and a drag from where one was draws nothing', async () => {
    const { store, editor } = await open(off('connect'));
    store.select(['a']);
    s.runFrames();
    expect(editor.getOverlay().connect?.ports ?? []).toEqual([]);
    const before = text(store);
    s.drag(editor, right(editor, 'a'), center(editor, 'c'));
    expect(store.getState().doc.edges).toHaveLength(1);
    // The press on empty canvas there took nothing either.
    expect(text(store)).toBe(before);
    // Ends of a selected edge show no handles to move them.
    store.select(['ab']);
    s.runFrames();
    expect(editor.getOverlay().connect?.ends ?? []).toEqual([]);
    expect(editor.perform({ type: 'command', name: 'connectSelected' })).toBe(
      false
    );
  });

  it('move: a press selects, a drag moves nothing, and the arrows do nothing', async () => {
    const { store, editor } = await open(off('move'));
    const before = text(store);
    const from = center(editor, 'b');
    s.drag(editor, from, { x: from.x + 80, y: from.y + 40 });
    expect(store.getState().selection).toEqual(['b']);
    expect(text(store)).toBe(before);
    expect(store.getState().canUndo).toBe(false);
    s.key('ArrowRight');
    s.key('ArrowDown', { shiftKey: true });
    s.runFrames();
    expect(text(store)).toBe(before);
    // Selecting an edge shows no bends to drag.
    store.select(['ab']);
    s.runFrames();
    expect(editor.getOverlay().bends).toEqual([]);
  });

  it('editText: no text field opens, by double click, Enter or typing', async () => {
    const { store, editor } = await open(off('editText'));
    dblclick(editor, center(editor, 'a'));
    expect(editor.getOverlay().field).toBe(null);
    store.select(['a']);
    s.key('Enter');
    s.key('F2');
    s.key('x');
    expect(editor.getOverlay().field).toBe(null);
    expect(store.getState().doc.nodes[0]?.label).toBe('A');
  });

  it('delete: Delete and Backspace change nothing, and selection stays', async () => {
    const { store, editor } = await open(off('delete'));
    store.select(['a']);
    const before = text(store);
    s.key('Delete');
    s.key('Backspace');
    expect(text(store)).toBe(before);
    expect(store.getState().selection).toEqual(['a']);
    expect(editor.perform({ type: 'command', name: 'deleteElements' })).toBe(
      false
    );
  });
});

describe('every switch on', () => {
  it('Delete and the arrows run their commands, a run of arrows one undo step, by grid cells with a grid shown', async () => {
    const grid: DiagramDoc = {
      ...DOC,
      meta: { editor: { grid: 'dots', gridSize: 20 } },
    };
    const { store } = await s.open(grid);
    store.select(['a']);
    const x = store.getState().doc.nodes[0]?.x as number;
    s.key('ArrowRight');
    s.key('ArrowRight', { repeat: true });
    s.key('ArrowRight', { shiftKey: true });
    s.runFrames();
    expect(store.getState().doc.nodes[0]?.x).toBe(x + 20 * 12);
    // Another key ends the run.
    s.key('Escape');
    store.select(['a']);
    store.undo();
    expect(store.getState().doc.nodes[0]?.x).toBe(x);
    store.select(['c']);
    s.key('Delete');
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual(['a', 'b']);
  });

  it('keeps a locked element as it was', async () => {
    const locked: DiagramDoc = {
      ...DOC,
      nodes: DOC.nodes.map(n => (n.id === 'a' ? { ...n, locked: true } : n)),
    };
    // The rectangle a drag on it draws takes only what lies wholly
    // inside, so the Delete after it finds nothing unlocked.
    const { store, editor } = await s.open(locked, {
      feel: { marquee: { rule: 'inside' } },
    });
    store.select(['a']);
    s.runFrames();
    expect(editor.getOverlay().handles).toEqual([]);
    const before = text(store);
    s.drag(editor, center(editor, 'a'), { x: 400, y: 400 });
    s.key('Delete');
    dblclick(editor, center(editor, 'a'));
    expect(editor.getOverlay().field).toBe(null);
    expect(text(store)).toBe(before);
  });
});

describe('read-only', () => {
  it('changes nothing by any route a person has, and still selects and pans', async () => {
    const { store, editor } = await s.open(DOC);
    // A step to undo from before, which read-only keeps.
    store.select(['c']);
    s.key('ArrowRight');
    s.key('Escape');
    editor.setCanConnect(() => true);
    store.setPolicy({ readOnly: true });
    const before = text(store);
    store.select(['a']);
    s.runFrames();
    const o = editor.getOverlay();
    expect(o.handles).toEqual([]);
    expect(o.connect?.ports ?? []).toEqual([]);
    s.drag(editor, center(editor, 'b'), { x: 600, y: 400 });
    expect(store.getState().selection).toEqual(['b']);
    dblclick(editor, center(editor, 'b'));
    expect(editor.getOverlay().field).toBe(null);
    for (const k of ['Delete', 'Backspace', 'ArrowLeft', 'x']) s.key(k);
    s.key('z', { metaKey: true });
    s.key('z', { ctrlKey: true });
    s.key('d', { metaKey: true });
    s.key('d', { ctrlKey: true });
    pasteNode();
    await new Promise(r => setTimeout(r, 0));
    s.runFrames();
    for (const name of ['duplicate', 'group', 'styleSelection', 'tidy'])
      editor.perform({
        type: 'command',
        name,
        args: { style: { color: 'red' } },
      });
    expect(editor.perform({ type: 'undo' })).toBe(false);
    expect(text(store)).toBe(before);
    // Selection and the view still answer.
    store.selectAll();
    expect(store.getState().selection.length).toBeGreaterThan(1);
    const view = editor.viewport.get();
    editor.viewport.panBy(30, 20);
    expect(editor.viewport.get().x).not.toBe(view.x);
    // A program's own edit still goes through.
    store.apply([{ op: 'update', id: 'a', set: { label: 'Program' } }]);
    expect(store.getState().doc.nodes[0]?.label).toBe('Program');
  });
});
