// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import {
  align,
  type Command,
  type CommandContext,
  createDiagramStore,
  type DiagramStore,
  moveBy,
} from '@drawsmith/core/edit';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { createTheme } from '@drawsmith/core/theme';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attachClipboard } from '../clipboard';
import { DEFAULT_LABELS } from '../labels';
import type { ExtensionContext } from './extension';
import { createEditor, type EditorSession } from './session';

// happy-dom lays nothing out, so the canvas is given a size by hand, and
// animation frames are run by the tests.

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [{ id: 'g', label: 'Group' }],
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 300, y: 0 },
    { id: 'c', label: 'C', x: 0, y: 200, group: 'g' },
    { id: 'd', label: 'D', x: 300, y: 200, group: 'g' },
    { id: 'lock', label: 'Locked', x: 600, y: 0, locked: true },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'ac', from: 'a', to: 'c' },
    { id: 'bd', from: 'b', to: 'd' },
    { id: 'cd', from: 'c', to: 'd' },
  ],
};

let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;
let svg: SVGSVGElement;
let editors: EditorSession[];

function runFrames(): void {
  for (let i = 0; i < 100 && frames.size > 0; i++) {
    const batch = [...frames.values()];
    frames.clear();
    for (const fn of batch) fn(performance.now());
  }
}

beforeEach(() => {
  frames = new Map();
  nextFrame = 1;
  editors = [];
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(fn => {
    const id = nextFrame++;
    frames.set(id, fn);
    return id;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => {
    frames.delete(id);
  });
  svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  document.body.append(svg);
  svg.getBoundingClientRect = () =>
    ({ left: 0, top: 0, x: 0, y: 0, width: 1000, height: 800 }) as DOMRect;
  Object.defineProperty(svg, 'clientWidth', { value: 1000 });
  Object.defineProperty(svg, 'clientHeight', { value: 800 });
  Object.defineProperty(svg, 'clientLeft', { value: 0 });
  Object.defineProperty(svg, 'clientTop', { value: 0 });
});

afterEach(() => {
  for (const e of editors) e.destroy();
  svg.remove();
  vi.restoreAllMocks();
});

async function open(doc: DiagramDoc = DOC): Promise<{
  store: DiagramStore;
  editor: EditorSession;
}> {
  const store = createDiagramStore({ doc });
  const editor = createEditor(svg, { store, worker: false });
  editors.push(editor);
  await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
  runFrames();
  return { store, editor };
}

/** Where a canvas point is on screen. */
function screen(editor: EditorSession, p: Point): Point {
  return editor.viewport.toClient(p.x, p.y);
}

function pointer(
  target: EventTarget,
  type: string,
  at: Point,
  init: PointerEventInit = {}
): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: at.x,
      clientY: at.y,
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      ...init,
    })
  );
}

/** A press at `from` in canvas units, moved in `steps` frames to `to`,
 *  and let go unless `release` is false. */
function drag(
  editor: EditorSession,
  from: Point,
  to: Point,
  { steps = 5, shift = false, release = true, mod = false } = {}
): void {
  pointer(svg, 'pointerdown', screen(editor, from), {
    shiftKey: shift,
    ctrlKey: mod,
  });
  for (let i = 1; i <= steps; i++) {
    const p = {
      x: from.x + ((to.x - from.x) * i) / steps,
      y: from.y + ((to.y - from.y) * i) / steps,
    };
    pointer(window, 'pointermove', screen(editor, p), {
      shiftKey: shift,
      ctrlKey: mod,
    });
    runFrames();
  }
  if (release) pointer(window, 'pointerup', screen(editor, to));
}

function click(editor: EditorSession, at: Point, shift = false): void {
  pointer(svg, 'pointerdown', screen(editor, at), { shiftKey: shift });
  pointer(window, 'pointerup', screen(editor, at), { shiftKey: shift });
}

function key(target: EventTarget, k: string, init: KeyboardEventInit = {}) {
  target.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: k,
      bubbles: true,
      cancelable: true,
      ...init,
    })
  );
}

function center(editor: EditorSession, id: string): Point {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

function nodeAt(store: DiagramStore, id: string): Point {
  const n = store.getState().doc.nodes.find(m => m.id === id);
  return { x: n?.x ?? Number.NaN, y: n?.y ?? Number.NaN };
}

/** A point well clear of everything. */
const EMPTY: Point = { x: 900, y: 500 };

describe('selecting with the pointer', () => {
  it('selects what is on top, adds with Shift and clears on empty canvas', async () => {
    const { store, editor } = await open();
    click(editor, center(editor, 'a'));
    expect(store.getState().selection).toEqual(['a']);
    click(editor, center(editor, 'b'), true);
    expect(store.getState().selection).toEqual(['a', 'b']);
    click(editor, center(editor, 'a'), true);
    expect(store.getState().selection).toEqual(['b']);
    click(editor, EMPTY);
    expect(store.getState().selection).toEqual([]);
  });

  it('selects a member of a frame as itself, and the frame by its title', async () => {
    const { store, editor } = await open();
    click(editor, center(editor, 'c'));
    expect(store.getState().selection).toEqual(['c']);
    const frame = editor.getGeometry()?.groups.find(g => g.id === 'g');
    if (!frame) throw new Error('no frame');
    // The title sits at the top left, inside the border.
    click(editor, { x: frame.x + 16, y: frame.y + 10 });
    expect(store.getState().selection).toEqual(['g']);
  });

  it('selects an undrawn group as one, and enters it on a double click', async () => {
    const { store, editor } = await open({
      ...DOC,
      groups: [{ id: 'g', frame: false }],
    });
    click(editor, center(editor, 'c'));
    expect(store.getState().selection).toEqual(['g']);
    const at = screen(editor, center(editor, 'c'));
    svg.dispatchEvent(
      new MouseEvent('dblclick', {
        bubbles: true,
        cancelable: true,
        clientX: at.x,
        clientY: at.y,
      })
    );
    expect(store.getState()).toMatchObject({
      selection: ['c'],
      entered: 'g',
    });
  });

  it('moves a frame and a member of it together once', async () => {
    const { store, editor } = await open();
    store.select(['g', 'c']);
    const c = center(editor, 'c');
    drag(editor, c, { x: c.x + 30, y: c.y + 10 });
    expect(nodeAt(store, 'c')).toEqual({ x: 30, y: 210 });
    expect(nodeAt(store, 'd')).toEqual({ x: 330, y: 210 });
    const box = editor.getGeometry()?.nodes.find(n => n.id === 'c');
    expect({ x: box?.x, y: box?.y }).toEqual({ x: 30, y: 210 });
  });

  it('selects an edge by its line', async () => {
    const { store, editor } = await open();
    const ab = editor.getGeometry()?.edges.find(e => e.id === 'ab');
    const [p, q] = ab?.points ?? [];
    if (!p || !q) throw new Error('no path');
    click(editor, { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
    expect(store.getState().selection).toEqual(['ab']);
  });

  it('picks one element out of a selection with a plain click', async () => {
    const { store, editor } = await open();
    store.select(['a', 'b']);
    click(editor, center(editor, 'b'));
    expect(store.getState().selection).toEqual(['b']);
  });

  it('selects what lies wholly inside a rectangle', async () => {
    const { store, editor } = await open();
    const a = editor.getGeometry()?.nodes.find(n => n.id === 'a');
    const b = editor.getGeometry()?.nodes.find(n => n.id === 'b');
    if (!a || !b) throw new Error('no boxes');
    drag(
      editor,
      { x: a.x - 20, y: a.y - 20 },
      { x: b.x + b.w + 20, y: b.y + b.h + 20 }
    );
    expect([...store.getState().selection].sort()).toEqual(['a', 'ab', 'b']);
    expect(editor.getOverlay().marquee).toBeNull();
  });

  it('shows the rectangle while it is drawn', async () => {
    const { editor } = await open();
    drag(editor, { x: -40, y: -40 }, { x: 100, y: 100 }, { release: false });
    const m = editor.getOverlay().marquee;
    expect(m?.w).toBeCloseTo(140);
    expect(m?.h).toBeCloseTo(140);
  });

  it('announces the selection in words', async () => {
    const { store, editor } = await open();
    store.select(['a', 'b', 'ab']);
    expect(editor.getAnnouncement()).toBe('2 nodes and 1 edge selected');
    store.clearSelection();
    expect(editor.getAnnouncement()).toBe('Nothing selected');
  });
});

describe('dragging', () => {
  it('stays a click until the pointer has gone a few pixels', async () => {
    const { store, editor } = await open();
    const c = center(editor, 'a');
    const zoom = editor.viewport.get().zoom;
    drag(editor, c, { x: c.x + 2 / zoom, y: c.y });
    expect(nodeAt(store, 'a')).toEqual({ x: 0, y: 0 });
    expect(store.getState().canUndo).toBe(false);
    expect(store.getState().selection).toEqual(['a']);
  });

  it('moves the node, its edges and the frames round it, as one undo step', async () => {
    const { store, editor } = await open();
    const before = JSON.stringify(store.getState().doc);
    const frame = editor.getGeometry()?.groups.find(g => g.id === 'g');
    // Inside the group, so the node moves on its own and the frame grows;
    // not so far that the node's centre leaves the frame.
    store.enter('c');
    const c = center(editor, 'c');
    const pathBefore = editor.getGeometry()?.edges.find(e => e.id === 'ac');
    // Alt held, so nothing snaps.
    drag(editor, c, { x: c.x - 40, y: c.y + 30 }, { mod: true });
    expect(nodeAt(store, 'c')).toEqual({ x: -40, y: 230 });
    const after = editor.getGeometry();
    const frameAfter = after?.groups.find(g => g.id === 'g');
    expect(frameAfter?.x).toBe((frame?.x ?? 0) - 40);
    expect(frameAfter?.w).toBe((frame?.w ?? 0) + 40);
    expect(frameAfter?.h).toBe((frame?.h ?? 0) + 30);
    const ac = after?.edges.find(e => e.id === 'ac');
    expect(ac?.points).not.toEqual(pathBefore?.points);
    // Its end is on the moved node's box.
    const end = ac?.points.at(-1);
    const box = after?.nodes.find(n => n.id === 'c');
    if (!end || !box) throw new Error('missing');
    expect(end.x).toBeGreaterThanOrEqual(box.x - 1);
    expect(end.x).toBeLessThanOrEqual(box.x + box.w + 1);
    expect(end.y).toBeGreaterThanOrEqual(box.y - 1);
    expect(end.y).toBeLessThanOrEqual(box.y + box.h + 1);

    expect(store.undo()).toBe(true);
    expect(JSON.stringify(store.getState().doc)).toBe(before);
    expect(store.getState().canUndo).toBe(false);
    expect(store.redo()).toBe(true);
    expect(nodeAt(store, 'c')).toEqual({ x: -40, y: 230 });
  });

  it('redraws only the items of what moved while dragging', async () => {
    const { editor } = await open();
    const start = editor.getScene();
    const c = center(editor, 'a');
    drag(editor, c, { x: c.x, y: c.y - 30 }, { release: false });
    const now = editor.getScene();
    if (!start || !now) throw new Error('no scene');
    // What moves is drawn last while it moves, so items are matched by
    // what they draw rather than by place.
    const was = new Map(start.items.map(i => [`${i.part}:${i.id}`, i]));
    const changed = now.items
      .filter(item => item !== was.get(`${item.part}:${item.id}`))
      .map(i => `${i.part}:${i.id}`);
    expect(changed).toContain('node:a');
    expect(changed).not.toContain('node:b');
    expect(changed).not.toContain('node:d');
    expect(changed).not.toContain('edge:cd');
  });

  it('puts everything back on Escape, as if it never happened', async () => {
    const { store, editor } = await open();
    const before = JSON.stringify(store.getState().doc);
    const geometry = JSON.stringify(editor.getGeometry());
    const scene = editor.getScene();
    const c = center(editor, 'a');
    drag(editor, c, { x: c.x + 80, y: c.y + 80 }, { release: false });
    expect(nodeAt(store, 'a')).not.toEqual({ x: 0, y: 0 });
    key(window, 'Escape');
    expect(JSON.stringify(store.getState().doc)).toBe(before);
    expect(JSON.stringify(editor.getGeometry())).toBe(geometry);
    expect(editor.getScene()).toBe(scene);
    expect(store.getState().canUndo).toBe(false);
    // The release that follows does nothing.
    pointer(window, 'pointerup', screen(editor, c));
    expect(JSON.stringify(store.getState().doc)).toBe(before);
  });

  it('leaves locked elements where they are: a drag on one draws the selection rectangle', async () => {
    const { store, editor } = await open();
    const c = center(editor, 'lock');
    drag(editor, c, { x: c.x + 50, y: c.y + 50 }, { release: false });
    expect(editor.getOverlay().marquee).toBeDefined();
    pointer(window, 'pointerup', screen(editor, { x: c.x + 50, y: c.y + 50 }));
    // The rectangle touches it, so it is selected, and nothing moved.
    expect(store.getState().selection).toEqual(['lock']);
    expect(nodeAt(store, 'lock')).toEqual({ x: 600, y: 0 });
    expect(store.getState().canUndo).toBe(false);
    // A click still selects it, so it can be unlocked.
    store.clearSelection();
    pointer(svg, 'pointerdown', screen(editor, c));
    pointer(window, 'pointerup', screen(editor, c));
    expect(store.getState().selection).toEqual(['lock']);
  });

  it('moves the whole selection when one selected element is dragged', async () => {
    const { store, editor } = await open();
    store.select(['a', 'b', 'lock']);
    const c = center(editor, 'b');
    drag(editor, c, { x: c.x + 10, y: c.y + 20 }, { mod: true });
    expect(nodeAt(store, 'a')).toEqual({ x: 10, y: 20 });
    expect(nodeAt(store, 'b')).toEqual({ x: 310, y: 20 });
    expect(nodeAt(store, 'lock')).toEqual({ x: 600, y: 0 });
  });
});

describe('snapping while moving', () => {
  it('lines a node up with a neighbour and draws every guide that holds', async () => {
    const { store, editor } = await open();
    const c = center(editor, 'b');
    // Three units below the top of a: it snaps up to it.
    drag(editor, c, { x: c.x + 40, y: c.y + 3 }, { release: false });
    expect(nodeAt(store, 'b')).toEqual({ x: 340, y: 0 });
    // a is as tall as b, so its top, middle and bottom all line up.
    expect(editor.getOverlay().guides).toMatchObject([
      { type: 'align', axis: 'y', side: 'start' },
      { type: 'align', axis: 'y', side: 'center' },
      { type: 'align', axis: 'y', side: 'end' },
    ]);
    pointer(window, 'pointerup', screen(editor, { x: c.x + 40, y: c.y + 3 }));
    expect(nodeAt(store, 'b')).toEqual({ x: 340, y: 0 });
    expect(editor.getOverlay().guides).toEqual([]);
  });

  it('does not snap while Alt is held, and snaps again when it is let go', async () => {
    const { store, editor } = await open();
    const c = center(editor, 'b');
    drag(editor, c, { x: c.x + 40, y: c.y + 3 }, { release: false, mod: true });
    expect(nodeAt(store, 'b')).toEqual({ x: 340, y: 3 });
    expect(editor.getOverlay().guides).toEqual([]);
    svg.dispatchEvent(
      new KeyboardEvent('keyup', { key: 'Control', bubbles: true })
    );
    runFrames();
    expect(nodeAt(store, 'b')).toEqual({ x: 340, y: 0 });
    expect(editor.getOverlay().guides).toHaveLength(3);
    key(svg, 'Control', { ctrlKey: true });
    runFrames();
    expect(nodeAt(store, 'b')).toEqual({ x: 340, y: 3 });
    key(window, 'Escape');
    expect(nodeAt(store, 'b')).toEqual({ x: 300, y: 0 });
    expect(editor.getOverlay().guides).toEqual([]);
  });

  it('keeps whole-unit positions whole', async () => {
    const { store, editor } = await open();
    const c = center(editor, 'a');
    drag(editor, c, { x: c.x + 296.6, y: c.y + 101.3 });
    const a = nodeAt(store, 'a');
    expect(Number.isInteger(a.x) && Number.isInteger(a.y)).toBe(true);
  });
});

function handleAt(editor: EditorSession, handle: string): Point {
  const m = editor.getOverlay().handles.find(h => h.handle === handle);
  if (!m) throw new Error(`no ${handle} handle`);
  return { x: m.x, y: m.y };
}

function sizeOf(store: DiagramStore, id: string) {
  const n = store.getState().doc.nodes.find(m => m.id === id);
  return { x: n?.x, y: n?.y, w: n?.w, h: n?.h };
}

describe('resizing', () => {
  it('shows eight handles round one selected node, and none otherwise', async () => {
    // Several selected have one box of handles round them all, which the
    // gesture beside this one tests.
    const { store, editor } = await open();
    store.select(['a']);
    expect(
      editor
        .getOverlay()
        .handles.map(h => h.handle)
        .sort()
    ).toEqual(['e', 'n', 'ne', 'nw', 's', 'se', 'sw', 'w'].sort());
    store.select(['a', 'ab']);
    // Lines selected with one node leave it its own handles.
    expect(editor.getOverlay().handles.length).toBe(8);
    expect(editor.getOverlay().resizeBox).toBeNull();
    store.select(['lock']);
    expect(editor.getOverlay().handles).toEqual([]);
    store.select(['ab']);
    expect(editor.getOverlay().handles).toEqual([]);
    // A frame has them whether it has bounds of its own or is fitted.
    store.select(['g']);
    expect(editor.getOverlay().handles).toHaveLength(8);
    expect(editor.getOverlay().resizeBox).toBeNull();
  });

  it('resizes from a corner as one undo step, with the edges following', async () => {
    const { store, editor } = await open();
    const before = JSON.stringify(store.getState().doc);
    store.select(['a']);
    const box = editor.getGeometry()?.nodes.find(n => n.id === 'a');
    if (!box) throw new Error('no box');
    const se = handleAt(editor, 'se');
    drag(editor, se, { x: se.x + 60, y: se.y + 30 }, { mod: true });
    expect(sizeOf(store, 'a')).toEqual({
      x: 0,
      y: 0,
      w: Math.round(box.w + 60),
      h: Math.round(box.h + 30),
    });
    const after = editor.getGeometry();
    const a = after?.nodes.find(n => n.id === 'a');
    expect(a).toMatchObject({ w: Math.round(box.w + 60) });
    const ab = after?.edges.find(e => e.id === 'ab');
    const start = ab?.points[0];
    if (!start || !a) throw new Error('missing');
    expect(start.x).toBeGreaterThanOrEqual(a.x + a.w - 1);
    expect(start.x).toBeLessThanOrEqual(a.x + a.w + 1);
    expect(store.getState().canUndo).toBe(true);
    store.undo();
    expect(JSON.stringify(store.getState().doc)).toBe(before);
    expect(store.getState().canUndo).toBe(false);
  });

  it('moves a node too small on screen for its handles when pressed inside', async () => {
    const { store, editor } = await open();
    editor.viewport.set({ x: 0, y: 0, zoom: 0.05 });
    store.select(['a']);
    expect(editor.getOverlay().handles).toHaveLength(8);
    const before = sizeOf(store, 'a');
    // 20 by 10 pixels on screen.
    const c = center(editor, 'a');
    drag(editor, c, { x: c.x + 400, y: c.y + 200 }, { mod: true });
    const after = sizeOf(store, 'a');
    expect(after.w).toBe(before.w);
    expect(after.h).toBe(before.h);
    expect(after.x).toBe((before.x ?? 0) + 400);
    expect(after.y).toBe((before.y ?? 0) + 200);
  });

  it('takes the resize back on Escape', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    const before = JSON.stringify(store.getState().doc);
    const geometry = JSON.stringify(editor.getGeometry());
    const e = handleAt(editor, 'e');
    drag(editor, e, { x: e.x + 80, y: e.y }, { release: false });
    expect(sizeOf(store, 'a').w).toBeGreaterThan(100);
    key(window, 'Escape');
    expect(JSON.stringify(store.getState().doc)).toBe(before);
    expect(JSON.stringify(editor.getGeometry())).toBe(geometry);
    expect(store.getState().canUndo).toBe(false);
  });

  it('never makes a node smaller than its label or its shape allow', async () => {
    const { store, editor } = await open({
      ...DOC,
      nodes: [
        ...DOC.nodes,
        {
          id: 'long',
          label: 'Accounts receivable reconciliation',
          x: 0,
          y: 500,
        },
      ],
    });
    store.select(['long']);
    const was = editor.getGeometry()?.nodes.find(n => n.id === 'long');
    if (!was) throw new Error('no box');
    const lines = () =>
      editor.getScene()?.items.find(i => i.id === 'long' && i.part === 'node');
    const e = handleAt(editor, 'e');
    // Far past the left edge: as narrow as the longest word allows.
    drag(editor, e, { x: e.x - 400, y: e.y }, { mod: true, release: false });
    const narrow = sizeOf(store, 'long');
    expect(narrow.x).toBe(0);
    expect(narrow.w).toBeLessThan(was.w);
    // Taller than before, for the lines it now wraps to.
    expect(narrow.h).toBeGreaterThan(was.h);
    expect(JSON.stringify(lines())).not.toContain('\u2026');
    pointer(window, 'pointerup', screen(editor, { x: e.x - 400, y: e.y }));
    // And from the bottom, no shorter than those lines.
    const s = handleAt(editor, 's');
    drag(editor, s, { x: s.x, y: s.y - 300 }, { mod: true });
    expect(sizeOf(store, 'long').h).toBe(narrow.h);
    // A node with no label stops at its shape's least size.
    store.select(['a']);
    store.apply([{ op: 'update', id: 'a', unset: ['label'] }]);
    await vi.waitFor(() => expect(editor.getOverlay().handles.length).toBe(8));
    const nw = handleAt(editor, 'nw');
    drag(editor, nw, { x: nw.x + 500, y: nw.y + 500 }, { mod: true });
    const tiny = sizeOf(store, 'a');
    expect([tiny.w, tiny.h]).toEqual([54, 40]);
  });

  it('keeps the proportions with Shift', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    const box = editor.getGeometry()?.nodes.find(n => n.id === 'a');
    if (!box) throw new Error('no box');
    const se = handleAt(editor, 'se');
    drag(editor, se, { x: se.x + 120, y: se.y + 5 }, { shift: true });
    const { w, h } = sizeOf(store, 'a');
    expect((w ?? 0) / (h ?? 1)).toBeCloseTo(box.w / box.h, 1);
    expect(w).toBe(Math.round(box.w + 120));
  });

  it('snaps the moving edge to a neighbour, with its guide', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    const b = editor.getGeometry()?.nodes.find(n => n.id === 'b');
    const e = handleAt(editor, 'e');
    const a = editor.getGeometry()?.nodes.find(n => n.id === 'a');
    if (!a || !b) throw new Error('no boxes');
    // The right edge to three units short of b's left edge, minus the gap
    // the handle sits outside the box at.
    const target = b.x - 3 - (a.x + a.w);
    drag(editor, e, { x: e.x + target, y: e.y }, { release: false });
    expect(sizeOf(store, 'a').w).toBe(b.x - a.x);
    expect(
      editor.getOverlay().guides.some(g => g.type === 'align' && g.axis === 'x')
    ).toBe(true);
    key(window, 'Escape');
  });

  it('sizes a frame with bounds of its own, never smaller than what it holds', async () => {
    const { store, editor } = await open({
      ...DOC,
      groups: [{ id: 'g', label: 'Group', x: -40, y: 150, w: 520, h: 200 }],
    });
    store.select(['g']);
    expect(editor.getOverlay().handles).toHaveLength(8);
    const se = handleAt(editor, 'se');
    drag(editor, se, { x: se.x + 50, y: se.y + 40 }, { mod: true });
    expect(store.getState().doc.groups?.[0]).toMatchObject({
      x: -40,
      y: 150,
      w: 570,
      h: 240,
    });
    const frame = editor.getGeometry()?.groups.find(g => g.id === 'g');
    expect(frame).toMatchObject({ x: -40, y: 150, w: 570, h: 240 });
    const nw = handleAt(editor, 'nw');
    drag(editor, nw, { x: nw.x + 300, y: nw.y + 300 }, { mod: true });
    const g = store.getState().doc.groups?.[0];
    const c = editor.getGeometry()?.nodes.find(n => n.id === 'c');
    if (!g || !c) throw new Error('missing');
    expect(g.x).toBeLessThanOrEqual(c.x);
    expect(g.y).toBeLessThanOrEqual(c.y);
  });

  it('gives a fitted frame bounds of its own on the first drag of a handle', async () => {
    const { store, editor } = await open();
    const group = () => store.getState().doc.groups?.[0];
    const drawn = () => editor.getGeometry()?.groups.find(g => g.id === 'g');
    store.select(['g']);
    const was = drawn();
    if (!was) throw new Error('no frame');
    // A press on a handle and nothing more leaves it fitted.
    const at = screen(editor, handleAt(editor, 'se'));
    pointer(svg, 'pointerdown', at);
    pointer(window, 'pointerup', at);
    expect(group()).toEqual({ id: 'g', label: 'Group' });
    expect(store.getState().canUndo).toBe(false);
    const se = handleAt(editor, 'se');
    drag(
      editor,
      se,
      { x: se.x + 50, y: se.y + 40 },
      { mod: true, release: false }
    );
    // The picture follows while the handle is held.
    const right =
      Math.round(was.x) + Math.ceil(was.x + was.w - Math.round(was.x)) + 50;
    expect(drawn()).toMatchObject({
      x: Math.round(was.x),
      y: Math.round(was.y),
    });
    expect((drawn()?.x ?? 0) + (drawn()?.w ?? 0)).toBe(right);
    pointer(
      window,
      'pointerup',
      screen(editor, { x: se.x + 50, y: se.y + 40 })
    );
    const g = group();
    expect(g).toMatchObject({ x: Math.round(was.x), y: Math.round(was.y) });
    expect((g?.x ?? 0) + (g?.w ?? 0)).toBe(right);
    expect(editor.getOverlay().handles).toHaveLength(8);
    // From then on it keeps its bounds when a member moves inside it.
    const c = center(editor, 'c');
    drag(editor, c, { x: c.x + 20, y: c.y + 10 }, { mod: true });
    expect(group()).toMatchObject({ x: g?.x, y: g?.y, w: g?.w, h: g?.h });
    expect(store.undo()).toBe(true);
    // One undo step takes the drag back, and the frame is fitted again.
    expect(store.undo()).toBe(true);
    expect(group()).toEqual({ id: 'g', label: 'Group' });
    await vi.waitFor(() =>
      expect(drawn()).toMatchObject({ w: was.w, h: was.h })
    );
  });

  it('never makes a fitted frame smaller than what it holds, and Escape leaves it fitted', async () => {
    const { store, editor } = await open();
    const drawn = () => editor.getGeometry()?.groups.find(g => g.id === 'g');
    store.select(['g']);
    const was = drawn();
    if (!was) throw new Error('no frame');
    // Dragged inwards it stays round its members: there is nothing to
    // change, so it stays fitted too.
    const nw = handleAt(editor, 'nw');
    drag(editor, nw, { x: nw.x + 300, y: nw.y + 300 }, { mod: true });
    const now = drawn();
    if (!now) throw new Error('no frame');
    expect(now.x).toBeLessThanOrEqual(was.x);
    expect(now.y).toBeLessThanOrEqual(was.y);
    expect(now.x + now.w).toBeGreaterThanOrEqual(was.x + was.w);
    expect(now.y + now.h).toBeGreaterThanOrEqual(was.y + was.h);
    const se = handleAt(editor, 'se');
    drag(
      editor,
      se,
      { x: se.x + 80, y: se.y + 60 },
      { mod: true, release: false }
    );
    expect(drawn()?.w).toBeGreaterThan(now.w);
    key(window, 'Escape');
    expect(store.getState().doc.groups?.[0]).toEqual({
      id: 'g',
      label: 'Group',
    });
    expect(drawn()).toMatchObject({ x: now.x, y: now.y, w: now.w, h: now.h });
  });

  it('shows no handles on a locked frame, a fitted one that is collapsed or a group that is not drawn', async () => {
    for (const more of [
      { locked: true },
      { collapsed: true },
      { frame: false },
    ]) {
      const { store, editor } = await open({
        ...DOC,
        groups: [{ id: 'g', label: 'Group', ...more }],
      });
      store.select(['g']);
      const o = editor.getOverlay();
      // A group that is not drawn has the box round what it holds.
      expect(o.resizeBox === null ? o.handles : []).toEqual([]);
      editor.destroy();
    }
  });

  it('shows only the handles that keep to the layout where it owns the places', async () => {
    const read = fromMermaid(
      'sequenceDiagram\n  Alice->>Bob: Hi\n  Bob-->>Alice: Hello'
    );
    if (read.status !== 'ok') throw new Error('not read');
    const { store, editor } = await open(read.doc);
    store.select([store.getState().doc.nodes[0]?.id ?? '']);
    expect(store.getState().selection).toHaveLength(1);
    // A lifeline's header stays on the top row: no handle on its top.
    expect(
      editor
        .getOverlay()
        .handles.map(h => h.handle)
        .sort()
    ).toEqual(['e', 's', 'se', 'sw', 'tail', 'w']);
  });
});

describe('keys', () => {
  it('nudges the selection, each run of presses one undo step', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    key(svg, 'ArrowRight');
    key(svg, 'ArrowRight');
    key(svg, 'ArrowDown', { shiftKey: true });
    expect(nodeAt(store, 'a')).toEqual({ x: 2, y: 10 });
    // A pause ends the run.
    await new Promise(r => setTimeout(r, 700));
    key(svg, 'ArrowLeft');
    expect(nodeAt(store, 'a')).toEqual({ x: 1, y: 10 });
    key(svg, 'z', { metaKey: true });
    expect(nodeAt(store, 'a')).toEqual({ x: 2, y: 10 });
    key(svg, 'z', { ctrlKey: true });
    expect(nodeAt(store, 'a')).toEqual({ x: 0, y: 0 });
    expect(store.getState().canUndo).toBe(false);
    key(svg, 'z', { metaKey: true, shiftKey: true });
    expect(nodeAt(store, 'a')).toEqual({ x: 2, y: 10 });
    await vi.waitFor(() =>
      expect(editor.getGeometry()?.nodes.find(n => n.id === 'a')?.x).toBe(2)
    );
  });

  it('leaves the arrows to the view when nothing is selected', async () => {
    await open();
    const e = new KeyboardEvent('keydown', {
      key: 'ArrowLeft',
      bubbles: true,
      cancelable: true,
    });
    svg.dispatchEvent(e);
    // The viewport took it to pan.
    expect(e.defaultPrevented).toBe(true);
  });

  it('deletes, selects everything and clears', async () => {
    const { store } = await open();
    key(svg, 'a', { ctrlKey: true });
    expect(store.getState().selection.length).toBeGreaterThan(3);
    key(svg, 'Escape');
    expect(store.getState().selection).toEqual([]);
    store.select(['b']);
    key(svg, 'Delete');
    expect(store.getState().doc.nodes.some(n => n.id === 'b')).toBe(false);
  });

  it('draws again from the document after a change it did not make', async () => {
    const { store, editor } = await open();
    store.select(['b']);
    key(svg, 'Backspace');
    await vi.waitFor(() =>
      expect(editor.getGeometry()?.nodes.some(n => n.id === 'b')).toBe(false)
    );
    store.undo();
    await vi.waitFor(() =>
      expect(editor.getGeometry()?.nodes.some(n => n.id === 'b')).toBe(true)
    );
    expect(
      editor.getScene()?.items.some(i => i.id === 'b' && i.part === 'node')
    ).toBe(true);
  });
});

describe('extension points', () => {
  it('runs a command action by name as one undo step', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    const before = JSON.stringify(store.getState().doc);
    expect(
      editor.perform({
        type: 'command',
        name: 'moveBy',
        args: { by: { x: 5, y: 0 } },
      })
    ).toBe(true);
    expect(nodeAt(store, 'a')).toEqual({ x: 5, y: 0 });
    store.undo();
    expect(JSON.stringify(store.getState().doc)).toBe(before);
    expect(store.getState().canUndo).toBe(false);
    // Nothing to do, and no such command, are both nothing done.
    store.clearSelection();
    expect(editor.perform({ type: 'command', name: 'deleteElements' })).toBe(
      false
    );
    expect(editor.perform({ type: 'command', name: 'custom:nope' })).toBe(
      false
    );
  });

  it('takes command actions from the keymap and its own commands', async () => {
    const store = createDiagramStore({ doc: DOC });
    const editor = createEditor(svg, {
      store,
      worker: false,
      commands: [
        {
          name: 'custom:right',
          run: ((ctx: CommandContext) =>
            moveBy(ctx, { by: { x: 7, y: 0 } })) as never,
        },
      ],
      keymap: e =>
        e.key === 'r' ? { type: 'command', name: 'custom:right' } : null,
    });
    editors.push(editor);
    await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
    store.select(['a']);
    key(svg, 'r');
    expect(nodeAt(store, 'a')).toEqual({ x: 7, y: 0 });
  });

  it('refuses a host command by key while a switch it needs is off', async () => {
    const shove: Command<never> = () => ({
      ops: [{ op: 'update', id: 'a', set: { x: 7 } }],
    });
    const store = createDiagramStore({
      doc: DOC,
      abilities: { move: false },
    });
    const editor = createEditor(svg, {
      store,
      worker: false,
      commands: [
        { name: 'custom:shove', run: shove, needs: ['move'] },
        { name: 'custom:shove-anyway', run: shove },
      ],
      keymap: e =>
        e.key === 'r'
          ? { type: 'command', name: 'custom:shove' }
          : e.key === 'y'
            ? { type: 'command', name: 'custom:shove-anyway' }
            : null,
    });
    editors.push(editor);
    await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
    key(svg, 'r');
    expect(nodeAt(store, 'a')).toEqual({ x: 0, y: 0 });
    expect(editor.perform({ type: 'command', name: 'custom:shove' })).toBe(
      false
    );
    // One that says nothing runs under every switch, as before.
    key(svg, 'y');
    expect(nodeAt(store, 'a')).toEqual({ x: 7, y: 0 });
    store.undo();
    store.setPolicy({});
    key(svg, 'r');
    expect(nodeAt(store, 'a')).toEqual({ x: 7, y: 0 });
  });

  it('attaches extensions, gives them the context, and takes them off', async () => {
    const store = createDiagramStore({ doc: DOC });
    const seen: string[] = [];
    let ctx: ExtensionContext | null = null;
    const editor = createEditor(svg, {
      store,
      worker: false,
      extensions: [
        (element, s, c) => {
          ctx = c;
          seen.push(element === svg && s === store ? 'on' : 'wrong');
          return () => seen.push('off');
        },
      ],
    });
    await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
    const c = ctx as ExtensionContext | null;
    if (!c) throw new Error('not attached');
    expect(c.geometry()).toBe(editor.getGeometry());
    const p = editor.viewport.toClient(10, 20);
    const back = c.toCanvas(p.x, p.y);
    expect(back.x).toBeCloseTo(10);
    expect(back.y).toBeCloseTo(20);
    // What an extension that brings elements in needs: the part in view
    // and what the session lays out with, read afresh each time.
    expect(c.visibleRect()).toEqual(editor.viewport.visibleRect());
    expect(c.layoutContext().shapes).toBe(editor.shapes);
    expect(c.layoutContext().labels?.()).toBe(DEFAULT_LABELS);
    expect(c.layoutContext().theme).toBeUndefined();
    store.select(['a']);
    expect(c.perform({ type: 'command', name: 'deleteElements' })).toBe(true);
    const theme = createTheme({});
    editor.setTheme(theme);
    expect(c.layoutContext().theme).toBe(theme);
    editor.destroy();
    expect(seen).toEqual(['on', 'off']);
  });

  /** A paste of one node as JSON text, as the browser hands it over. */
  function pasteNode(): Promise<void> {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    const text = JSON.stringify({
      version: 1,
      nodes: [{ id: 'pasted', label: 'P', x: 600, y: 600 }],
      edges: [],
    });
    Object.defineProperty(event, 'clipboardData', {
      value: {
        getData: (type: string) => (type === 'text/plain' ? text : ''),
        setData: () => {},
      },
    });
    svg.dispatchEvent(event);
    return new Promise(r => setTimeout(r, 0));
  }

  const pasted = (store: DiagramStore) =>
    store.getState().doc.nodes.filter(n => n.label === 'P').length;

  it('has the clipboard on with nothing asked, told what each paste did', async () => {
    const store = createDiagramStore({ doc: DOC });
    const told: string[] = [];
    const editor = createEditor(svg, {
      store,
      worker: false,
      onClipboard: r => told.push(`${r.operation} ${r.status}`),
    });
    editors.push(editor);
    await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
    await pasteNode();
    expect(pasted(store)).toBe(1);
    expect(told).toEqual(['paste ok']);
    // A changed list of the host's own leaves the clipboard attached once.
    editor.setDefinitions({ extensions: [() => () => {}] });
    editor.setDefinitions({ extensions: [] });
    await pasteNode();
    expect(pasted(store)).toBe(2);
    editor.destroy();
    await pasteNode();
    expect(pasted(store)).toBe(2);
  });

  it("has no clipboard when it is turned off, and takes a host's own as an extension", async () => {
    const store = createDiagramStore({ doc: DOC });
    const editor = createEditor(svg, {
      store,
      worker: false,
      clipboard: false,
    });
    editors.push(editor);
    await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
    await pasteNode();
    expect(pasted(store)).toBe(0);
    editor.setDefinitions({
      extensions: [
        (element, s, ctx) =>
          attachClipboard(element, s, {
            ...ctx.layoutContext(),
            toCanvas: ctx.toCanvas,
            visibleRect: ctx.visibleRect,
          }),
      ],
    });
    await pasteNode();
    expect(pasted(store)).toBe(1);
  });
});

describe('a document without positions', () => {
  it('is laid out once, with the positions written in as part of the load', async () => {
    const read = fromMermaid('flowchart LR\n  a --> b\n  b --> c\n  a --> c');
    if (read.status !== 'ok') throw new Error('not read');
    const { store, editor } = await open(read.doc);
    const doc = store.getState().doc;
    expect(doc.nodes.every(n => n.x !== undefined && n.y !== undefined)).toBe(
      true
    );
    expect(store.getState().canUndo).toBe(false);
    for (const n of editor.getGeometry()?.nodes ?? []) {
      const m = doc.nodes.find(d => d.id === n.id);
      expect({ x: m?.x, y: m?.y }).toEqual({ x: n.x, y: n.y });
    }
  });
});

describe('commands from keys on a Mermaid import', () => {
  it('aligns nodes whose size layout decides', async () => {
    const read = fromMermaid(
      'flowchart LR\n  a[Alpha] --> b[A longer label]\n  b --> c[Gamma]'
    );
    if (read.status !== 'ok') throw new Error('not read');
    const { store, editor } = await open(read.doc);
    store.select(['a', 'b', 'c']);
    // Nothing gives these nodes a size but the picture: the command on its
    // own has nothing to line up.
    expect(store.run(align, { edge: 'top' })).toMatchObject({ changed: false });
    // Alt+W, bound to aligning tops: the session passes the drawn boxes.
    key(svg, 'w', { altKey: true, code: 'KeyW' });
    const boxes = () =>
      ['a', 'b', 'c'].map(id =>
        editor.getGeometry()?.nodes.find(n => n.id === id)
      );
    await vi.waitFor(() => {
      const tops = boxes().map(b => b?.y);
      expect(new Set(tops).size).toBe(1);
    });
    const doc = store.getState().doc;
    expect(new Set(['a', 'b', 'c'].map(id => nodeAt(store, id).y)).size).toBe(
      1
    );
    expect(doc.nodes.every(n => n.w === undefined)).toBe(true);
    // Centres, through the action a host would run: one undo step each.
    expect(
      editor.perform({
        type: 'command',
        name: 'align',
        args: { edge: 'center' },
      })
    ).toBe(true);
    store.undo();
    store.undo();
    expect(store.getState().canUndo).toBe(false);
  });
});

describe('selecting what is connected', () => {
  it('grows the selection a step at a time, or to everything connected', async () => {
    const { store, editor } = await open();
    store.select(['c']);
    expect(editor.perform({ type: 'selectConnected' })).toBe(true);
    expect(store.getState().selection).toEqual(['c', 'a', 'd', 'ac', 'cd']);
    store.select(['ab']);
    expect(editor.perform({ type: 'selectConnected' })).toBe(true);
    expect(store.getState().selection).toEqual(['ab', 'a', 'b']);
    store.select(['a']);
    expect(editor.perform({ type: 'selectReachable' })).toBe(true);
    expect(new Set(store.getState().selection)).toEqual(
      new Set(['a', 'b', 'c', 'd', 'ab', 'ac', 'bd', 'cd'])
    );
    // Nothing more to reach: nothing done, and the undo history is
    // untouched by any of it.
    expect(editor.perform({ type: 'selectReachable' })).toBe(false);
    store.select(['lock']);
    expect(editor.perform({ type: 'selectConnected' })).toBe(false);
    expect(store.getState().canUndo).toBe(false);
  });
});

describe('copying and pasting a style', () => {
  it('copies one element’s look and pastes it onto others as one step', async () => {
    const styled: DiagramDoc = {
      ...DOC,
      nodes: DOC.nodes.map(n =>
        n.id === 'a'
          ? { ...n, style: { fill: 'rose', color: 'indigo', strokeWidth: 3 } }
          : n.id === 'b'
            ? { ...n, style: { textColor: 'amber' } }
            : n
      ),
    };
    const { store, editor } = await open(styled);
    store.select(['a', 'b']);
    // Two selected: nothing to copy from, and it says so.
    expect(editor.perform({ type: 'copyStyle' })).toBe(false);
    expect(editor.getAnnouncement()).toBe(
      'Select one element to copy its style.'
    );
    expect(editor.perform({ type: 'pasteStyle' })).toBe(false);
    store.select(['a']);
    key(svg, 'c', { altKey: true, ctrlKey: true, code: 'KeyC' });
    expect(editor.getAnnouncement()).toBe('Style copied.');
    store.select(['b', 'c', 'ab']);
    key(svg, 'v', { altKey: true, ctrlKey: true, code: 'KeyV' });
    const doc = store.getState().doc;
    const look = { fill: 'rose', color: 'indigo', strokeWidth: 3 };
    expect(doc.nodes.find(n => n.id === 'b')?.style).toEqual(look);
    expect(doc.nodes.find(n => n.id === 'c')?.style).toEqual(look);
    // An edge takes the line's colour and width, and no fill.
    expect(doc.edges.find(e => e.id === 'ab')?.style).toEqual({
      color: 'indigo',
      strokeWidth: 3,
    });
    // The copy lives in the session, not the clipboard or the document.
    expect(JSON.stringify(doc)).not.toContain('copied');
    store.undo();
    expect(store.getState().doc).toEqual(styled);
  });
});

describe('teardown', () => {
  it('lets go of everything, and can be done twice in a row', async () => {
    const store = createDiagramStore({ doc: DOC });
    const added = vi.spyOn(window, 'addEventListener');
    const removed = vi.spyOn(window, 'removeEventListener');
    const first = createEditor(svg, { store, worker: false });
    first.destroy();
    first.destroy();
    const second = createEditor(svg, { store, worker: false });
    await vi.waitFor(() => expect(second.getStatus()).toBe('ok'));
    expect(first.getScene()).toBeNull();
    // A press adds window listeners only while it lasts.
    const before = added.mock.calls.length;
    click(second, EMPTY);
    expect(added.mock.calls.length).toBeGreaterThan(before);
    second.destroy();
    runFrames();
    expect(frames.size).toBe(0);
    // Nothing reacts any more.
    const doc = store.getState().doc;
    key(svg, 'a', { ctrlKey: true });
    click(second, { x: 10, y: 10 });
    expect(store.getState().selection).toEqual([]);
    expect(store.getState().doc).toBe(doc);
    expect(svg.hasAttribute('tabindex')).toBe(false);
    removed.mockRestore();
  });

  it('sizes an element given no size as a canvas given none, and gives it back', () => {
    const store = createDiagramStore({ doc: DOC });
    const bare = createEditor(svg, { store, worker: false });
    expect(svg.getAttribute('width')).toBe('100%');
    expect(svg.getAttribute('height')).toBe('480');
    bare.destroy();
    expect(svg.hasAttribute('width')).toBe(false);
    expect(svg.hasAttribute('height')).toBe(false);
    // A side the host sizes, in an attribute or its own style, is its own.
    svg.setAttribute('width', '640');
    svg.style.height = '300px';
    const sized = createEditor(svg, { store, worker: false });
    expect(svg.getAttribute('width')).toBe('640');
    expect(svg.hasAttribute('height')).toBe(false);
    sized.destroy();
    expect(svg.getAttribute('width')).toBe('640');
    svg.removeAttribute('width');
    svg.style.height = '';
  });

  it('takes back a drag still going', async () => {
    const { store, editor } = await open();
    const before = JSON.stringify(store.getState().doc);
    const c = center(editor, 'a');
    drag(editor, c, { x: c.x + 50, y: c.y }, { release: false });
    editor.destroy();
    expect(JSON.stringify(store.getState().doc)).toBe(before);
    expect(store.getState().gesture).toBe(false);
  });
});
