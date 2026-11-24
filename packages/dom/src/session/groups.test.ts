// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import { group } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

/* Working with a group that is not drawn as people know it from other
   editors: a click selects the group, a drag moves it whole, a double
   click enters it at the member under the pointer, Escape goes out one
   level; and a frame's title is reached even when it has none. */

const { open, drag, pointer, svg, key, runFrames } = setUpSessions();

/** A background box behind the lines and three boxes on it. */
const BOARD: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'back', label: 'Area', x: 0, y: 0, w: 700, h: 300, backdrop: true },
    { id: 'a', label: 'A', x: 40, y: 120, w: 120, h: 60 },
    { id: 'b', label: 'B', x: 290, y: 120, w: 120, h: 60 },
    { id: 'c', label: 'C', x: 540, y: 120, w: 120, h: 60 },
    { id: 'out', label: 'Out', x: 0, y: 500, w: 120, h: 60 },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'bc', from: 'b', to: 'c' },
  ],
};

function box(editor: EditorSession, id: string) {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return b;
}

function mid(editor: EditorSession, id: string): Point {
  const b = box(editor, id);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

function click(editor: EditorSession, at: Point): void {
  pointer(editor, svg(), 'pointerdown', at);
  pointer(editor, window, 'pointerup', at);
  runFrames();
}

function dblclick(editor: EditorSession, at: Point): void {
  click(editor, at);
  click(editor, at);
  const p = editor.viewport.toClient(at.x, at.y);
  svg().dispatchEvent(
    new MouseEvent('dblclick', {
      bubbles: true,
      cancelable: true,
      clientX: p.x,
      clientY: p.y,
      button: 0,
    })
  );
  runFrames();
}

async function grouped() {
  const opened = await open(BOARD);
  opened.store.select(['back', 'a', 'b', 'c']);
  opened.store.run(group, {});
  // The picture is drawn again from the document, then the overlay.
  await vi.waitFor(() =>
    expect(opened.editor.getOverlay().selection).toHaveLength(1)
  );
  runFrames();
  return opened;
}

const where = (doc: DiagramDoc, id: string) => {
  const n = doc.nodes.find(m => m.id === id);
  return { x: n?.x, y: n?.y };
};

describe('a group that is not drawn', () => {
  it('draws nothing new, and shows as one outline with handles round what it holds', async () => {
    const { store, editor } = await grouped();
    expect(store.getState().selection).toEqual(['g1']);
    expect(editor.getGeometry()?.groups).toEqual([]);
    expect(editor.getScene()?.items.filter(it => it.kind === 'group')).toEqual(
      []
    );
    const o = editor.getOverlay();
    expect(o.selection).toEqual([
      { kind: 'group', id: 'g1', box: { x: 0, y: 0, w: 700, h: 300 } },
    ]);
    // It stands for its members, which its handles resize together.
    expect(o.handles.length).toBe(8);
    expect(o.resizeBox).toEqual({ x: 0, y: 0, w: 700, h: 300 });
    expect(editor.getAnnouncement()).toBe('Group of 4 elements selected');
  });

  it('is selected by a click on any member and moved whole by a drag on the backdrop', async () => {
    const { store, editor } = await grouped();
    store.clearSelection();
    click(editor, { x: 20, y: 20 });
    expect(store.getState().selection).toEqual(['g1']);
    drag(editor, { x: 20, y: 20 }, { x: 60, y: 50 });
    const doc = store.getState().doc;
    expect(where(doc, 'back')).toEqual({ x: 40, y: 30 });
    expect(where(doc, 'a')).toEqual({ x: 80, y: 150 });
    expect(where(doc, 'c')).toEqual({ x: 580, y: 150 });
    expect(where(doc, 'out')).toEqual({ x: 0, y: 500 });
    // Nothing joined or left the group, the backdrop is still one, and it
    // is still drawn beneath the lines.
    expect(doc.nodes.map(n => n.group)).toEqual([
      'g1',
      'g1',
      'g1',
      'g1',
      undefined,
    ]);
    expect(doc.nodes[0]?.backdrop).toBe(true);
    const items = editor.getScene()?.items ?? [];
    const at = (id: string, part: string) =>
      items.findIndex(it => it.id === id && it.part === part);
    expect(at('back', 'node')).toBeLessThan(at('ab', 'edge'));
    expect(at('a', 'node')).toBeGreaterThan(at('ab', 'edge'));
  });

  it('enters at the member under the pointer, which then moves alone and stays in', async () => {
    const { store, editor } = await grouped();
    dblclick(editor, mid(editor, 'b'));
    expect(store.getState()).toMatchObject({
      selection: ['b'],
      entered: 'g1',
    });
    expect(editor.getOverlay().entered).toMatchObject({
      id: 'g1',
      box: { x: 0, y: 0, w: 700, h: 300 },
    });
    expect(editor.getAnnouncement()).toBe(
      'Inside a group of 4 elements: 1 node selected'
    );
    const from = mid(editor, 'b');
    drag(editor, from, { x: from.x + 30, y: from.y + 400 });
    const doc = store.getState().doc;
    expect(where(doc, 'b')).toEqual({ x: 320, y: 520 });
    expect(where(doc, 'a')).toEqual({ x: 40, y: 120 });
    expect(doc.nodes.find(n => n.id === 'b')?.group).toBe('g1');
    // A second double click on it edits its text.
    dblclick(editor, mid(editor, 'b'));
    expect(editor.getOverlay().field?.id).toBe('b');
  });

  it('moves a backdrop alone inside the entered group', async () => {
    const { store, editor } = await grouped();
    dblclick(editor, { x: 20, y: 20 });
    expect(store.getState().selection).toEqual(['back']);
    drag(editor, { x: 20, y: 20 }, { x: 30, y: 25 }, { mod: true });
    const doc = store.getState().doc;
    expect(where(doc, 'back')).toEqual({ x: 10, y: 5 });
    expect(where(doc, 'a')).toEqual({ x: 40, y: 120 });
    expect(doc.nodes[0]).toMatchObject({ group: 'g1', backdrop: true });
  });

  it('selects members one by one while entered, and leaves on a click outside', async () => {
    const { store, editor } = await grouped();
    dblclick(editor, mid(editor, 'a'));
    click(editor, mid(editor, 'c'));
    expect(store.getState()).toMatchObject({ selection: ['c'], entered: 'g1' });
    click(editor, mid(editor, 'out'));
    expect(store.getState()).toMatchObject({
      selection: ['out'],
      entered: null,
    });
    expect(editor.getOverlay().entered).toBeNull();
  });

  it('goes one level deeper on each double click, and out one level on Escape', async () => {
    const nested: DiagramDoc = {
      ...BOARD,
      groups: [
        { id: 'outer', frame: false },
        { id: 'inner', frame: false, group: 'outer' },
      ],
      nodes: BOARD.nodes.map(n =>
        n.id === 'a' || n.id === 'b'
          ? { ...n, group: 'inner' }
          : n.id === 'c'
            ? { ...n, group: 'outer' }
            : n
      ),
    };
    const { store, editor } = await open(nested);
    click(editor, mid(editor, 'a'));
    expect(store.getState().selection).toEqual(['outer']);
    dblclick(editor, mid(editor, 'a'));
    expect(store.getState()).toMatchObject({
      selection: ['inner'],
      entered: 'outer',
    });
    dblclick(editor, mid(editor, 'a'));
    expect(store.getState()).toMatchObject({
      selection: ['a'],
      entered: 'inner',
    });
    key('Escape');
    expect(store.getState()).toMatchObject({
      selection: ['inner'],
      entered: 'outer',
    });
    key('Escape');
    expect(store.getState()).toMatchObject({
      selection: ['outer'],
      entered: null,
    });
    key('Escape');
    expect(store.getState().selection).toEqual([]);
    // The keyboard agrees: in, in, out, out.
    store.select(['outer']);
    key('Enter', { altKey: true });
    expect(store.getState().entered).toBe('outer');
    key('Enter', { altKey: true, shiftKey: true });
    expect(store.getState()).toMatchObject({
      selection: ['outer'],
      entered: null,
    });
  });

  it('selects its contents in one step, entering it', async () => {
    const { store, editor } = await grouped();
    expect(editor.perform({ type: 'selectContents' })).toBe(true);
    expect(store.getState().entered).toBe('g1');
    expect([...store.getState().selection].sort()).toEqual([
      'a',
      'b',
      'back',
      'c',
    ]);
  });
});

describe('a frame', () => {
  const FRAMED: DiagramDoc = {
    ...BOARD,
    groups: [{ id: 'f' }],
    nodes: BOARD.nodes.map(n =>
      n.id === 'a' || n.id === 'b' ? { ...n, group: 'f' } : n
    ),
  };

  it('opens its empty title from its title strip, and keeps it empty', async () => {
    const { store, editor } = await open(FRAMED);
    const f = editor.getGeometry()?.groups.find(g => g.id === 'f');
    if (!f) throw new Error('no frame');
    // Open canvas inside the strip, away from every member.
    const at = { x: f.x + f.w / 2, y: f.y + 6 };
    dblclick(editor, at);
    expect(editor.getOverlay().field).toMatchObject({
      id: 'f',
      part: 'frame-title',
      initial: '',
      name: 'Edit title of f',
    });
    editor.field({
      type: 'key',
      key: 'Enter',
      shift: false,
      alt: false,
      mod: false,
      composing: false,
    });
    expect(store.getState().doc.groups).toEqual([{ id: 'f' }]);
    expect(store.getState().canUndo).toBe(false);
    // Below the strip, open canvas inside the frame is not its title.
    dblclick(editor, { x: f.x + f.w / 2, y: f.y + f.h - 4 });
    expect(editor.getOverlay().field).toBeNull();
    // A member in the strip keeps its own double click.
    store.select(['a']);
    dblclick(editor, mid(editor, 'a'));
    expect(editor.getOverlay().field?.id).toBe('a');
  });

  it('selects what it holds in one step', async () => {
    const { store, editor } = await open(FRAMED);
    store.select(['f']);
    expect(editor.perform({ type: 'selectContents' })).toBe(true);
    expect(store.getState()).toMatchObject({
      selection: ['a', 'b'],
      entered: null,
    });
    expect(editor.getAnnouncement()).toBe('2 nodes selected');
  });
});
