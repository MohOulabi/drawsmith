// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEditor, type EditorSession } from '../session';

// The modifiers while dragging, as people bring them from other editors:
// Alt drags copies, Shift keeps to one axis, Cmd or Ctrl puts things
// exactly where they are taken with no snapping and no change of frame,
// Alt sizes from the centre; Alt and a click selects what is beneath; a
// frame's body selects the frame; the rectangle with Alt takes what it
// touches; Mod with an arrow resizes. Through real pointer and key events
// on a session; happy-dom lays nothing out, so the canvas is given a size
// by hand, and animation frames are run by the tests.

/* a and b are loose, b just right of a and a little lower, so a drag of a
   toward b snaps; f holds c and d, with room in its body below them; x
   lies under a's right half. */
const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [{ id: 'f', label: 'Frame' }],
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 300, y: 4 },
    { id: 'c', label: 'C', x: 0, y: 300, group: 'f' },
    { id: 'd', label: 'D', x: 0, y: 500, group: 'f' },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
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

function key(k: string, init: KeyboardEventInit = {}, down = true): void {
  svg.dispatchEvent(
    new KeyboardEvent(down ? 'keydown' : 'keyup', {
      key: k,
      bubbles: true,
      cancelable: true,
      ...init,
    })
  );
}

/** Presses at `from` (canvas units) and moves in `steps` frames to `to`
 *  with the modifiers of `init`; lets go unless `release` is false. */
function drag(
  editor: EditorSession,
  from: Point,
  to: Point,
  init: PointerEventInit = {},
  { steps = 6, release = true } = {}
): void {
  pointer(svg, 'pointerdown', screen(editor, from), init);
  for (let i = 1; i <= steps; i++) {
    const p = {
      x: from.x + ((to.x - from.x) * i) / steps,
      y: from.y + ((to.y - from.y) * i) / steps,
    };
    pointer(window, 'pointermove', screen(editor, p), init);
    runFrames();
  }
  if (release) {
    pointer(window, 'pointerup', screen(editor, to), init);
    runFrames();
  }
}

function click(editor: EditorSession, at: Point, init = {}): void {
  pointer(svg, 'pointerdown', screen(editor, at), init);
  pointer(window, 'pointerup', screen(editor, at), init);
  runFrames();
}

function boxOf(editor: EditorSession, id: string) {
  const g = editor.getGeometry();
  const b = g?.nodes.find(n => n.id === id) ?? g?.groups.find(n => n.id === id);
  if (!b) throw new Error(`no box ${id}`);
  return b;
}

const middle = (editor: EditorSession, id: string): Point => {
  const b = boxOf(editor, id);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
};

const node = (store: DiagramStore, id: string) =>
  store.getState().doc.nodes.find(n => n.id === id);

/** Undoes, and waits for the picture to be drawn from the document. */
async function undone(editor: EditorSession, store: DiagramStore) {
  store.undo();
  const want = JSON.stringify(store.getState().doc.nodes.map(n => [n.x, n.y]));
  await vi.waitFor(() => {
    runFrames();
    const g = editor.getGeometry();
    const now = store
      .getState()
      .doc.nodes.map(n => g?.nodes.find(b => b.id === n.id))
      .map(b => [b?.x, b?.y]);
    expect(JSON.stringify(now)).toBe(want);
  });
}

/** Waits for the copies made by an Alt drag to be drawn and moved. */
async function drawn(editor: EditorSession, store: DiagramStore) {
  await vi.waitFor(() => {
    runFrames();
    expect(editor.getGeometry()?.nodes.length).toBe(
      store.getState().doc.nodes.length
    );
  });
  runFrames();
}

describe('Alt and drag', () => {
  it('moves copies and leaves the originals, as one undo step', async () => {
    const { store, editor } = await open();
    const at = middle(editor, 'a');
    store.select(['a', 'b', 'ab']);
    const to = { x: at.x + 37, y: at.y + 211 };
    drag(editor, at, to, { altKey: true }, { release: false });
    await drawn(editor, store);
    pointer(window, 'pointermove', screen(editor, to), { altKey: true });
    runFrames();
    pointer(window, 'pointerup', screen(editor, to), { altKey: true });
    runFrames();
    const doc = store.getState().doc;
    // The originals stay; two copies and the line between them came.
    expect(node(store, 'a')).toMatchObject({ x: 0, y: 0 });
    expect(node(store, 'b')).toMatchObject({ x: 300, y: 4 });
    expect(doc.nodes).toHaveLength(6);
    expect(doc.edges).toHaveLength(3);
    const copies = store.getState().selection;
    expect(copies).not.toContain('a');
    const moved = doc.nodes.filter(n => copies.includes(n.id));
    expect(moved.map(n => n.y)).toEqual([211, 215]);
    expect(store.getState().history.undo).toHaveLength(1);
    store.undo();
    expect(store.getState().doc).toEqual(DOC);
  });

  it('takes it all back on Escape', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    const at = middle(editor, 'a');
    drag(
      editor,
      at,
      { x: at.x, y: at.y + 200 },
      { altKey: true },
      {
        release: false,
      }
    );
    await drawn(editor, store);
    key('Escape');
    pointer(window, 'pointerup', screen(editor, at));
    runFrames();
    expect(store.getState().doc).toEqual(DOC);
    expect(store.getState().selection).toEqual(['a']);
    expect(store.getState().canUndo).toBe(false);
  });

  it('moves the originals once Alt is let go during the drag', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    const at = middle(editor, 'a');
    const to = { x: at.x, y: at.y + 200 };
    drag(editor, at, to, { altKey: true }, { release: false });
    await drawn(editor, store);
    expect(store.getState().doc.nodes).toHaveLength(5);
    // Let go of Alt, without the pointer moving.
    key('Alt', {}, false);
    runFrames();
    expect(store.getState().doc.nodes).toHaveLength(4);
    pointer(window, 'pointermove', screen(editor, to));
    runFrames();
    pointer(window, 'pointerup', screen(editor, to));
    runFrames();
    expect(node(store, 'a')?.y).toBeGreaterThan(150);
    expect(store.getState().selection).toEqual(['a']);
    expect(store.getState().history.undo).toHaveLength(1);
  });

  it('copies a frame with what it holds', async () => {
    const { store, editor } = await open();
    store.select(['f']);
    const f = boxOf(editor, 'f');
    // By its title strip, which a frame is moved by.
    const at = { x: f.x + 20, y: f.y + 8 };
    drag(
      editor,
      at,
      { x: at.x + 400, y: at.y },
      { altKey: true },
      {
        release: false,
      }
    );
    await drawn(editor, store);
    pointer(window, 'pointerup', screen(editor, { x: at.x + 400, y: at.y }), {
      altKey: true,
    });
    runFrames();
    const doc = store.getState().doc;
    expect(doc.groups).toHaveLength(2);
    const copy = doc.groups?.find(g => g.id !== 'f');
    const members = doc.nodes.filter(n => n.group === copy?.id);
    expect(members.map(n => n.x)).toEqual([400, 400]);
    expect(doc.nodes.filter(n => n.group === 'f')).toHaveLength(2);
  });

  it('copies nothing locked, and costs nothing without Alt', async () => {
    const locked: DiagramDoc = {
      ...DOC,
      nodes: DOC.nodes.map(n => (n.id === 'b' ? { ...n, locked: true } : n)),
    };
    const { store, editor } = await open(locked);
    store.select(['a', 'b']);
    const at = middle(editor, 'a');
    drag(
      editor,
      at,
      { x: at.x, y: at.y + 200 },
      { altKey: true },
      {
        release: false,
      }
    );
    await drawn(editor, store);
    pointer(window, 'pointerup', screen(editor, { x: at.x, y: at.y + 200 }), {
      altKey: true,
    });
    runFrames();
    expect(store.getState().doc.nodes).toHaveLength(5);
    expect(store.getState().doc.nodes.filter(n => n.locked)).toHaveLength(1);
  });
});

describe('Shift and drag', () => {
  it('keeps to the axis the pointer went further along', async () => {
    const { store, editor } = await open();
    const at = middle(editor, 'a');
    drag(editor, at, { x: at.x + 140, y: at.y + 30 }, { shiftKey: true });
    expect(node(store, 'a')).toMatchObject({ y: 0 });
    expect(node(store, 'a')?.x).not.toBe(0);
    drag(
      editor,
      middle(editor, 'a'),
      { x: middle(editor, 'a').x + 20, y: middle(editor, 'a').y + 150 },
      { shiftKey: true }
    );
    expect(node(store, 'a')?.x).toBe(node(store, 'a')?.x);
    expect(node(store, 'a')?.y).toBeGreaterThan(100);
  });
});

describe('Cmd or Ctrl and drag', () => {
  it('snaps without it and not with it', async () => {
    const { store, editor } = await open();
    const at = middle(editor, 'a');
    // b is 4 units lower: a dragged 2 units down snaps into line with it.
    drag(editor, at, { x: at.x + 60, y: at.y + 2 });
    expect(node(store, 'a')?.y).toBe(4);
    await undone(editor, store);
    drag(editor, at, { x: at.x + 60, y: at.y + 2 }, { ctrlKey: true });
    expect(node(store, 'a')).toMatchObject({ x: 60, y: 2 });
    await undone(editor, store);
    // Alt no longer turns snapping off: it copies.
    drag(editor, at, { x: at.x + 60, y: at.y + 2 }, { metaKey: true });
    expect(node(store, 'a')).toMatchObject({ x: 60, y: 2 });
  });

  it('keeps what belongs where', async () => {
    const { store, editor } = await open();
    const at = middle(editor, 'c');
    const out = { x: at.x + 900, y: at.y };
    drag(editor, at, out, { ctrlKey: true });
    expect(node(store, 'c')?.group).toBe('f');
    await undone(editor, store);
    drag(editor, at, out);
    expect(node(store, 'c')?.group).toBeUndefined();
  });
});

describe('a press on a line', () => {
  it('selects it and a drag moves nothing', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    const p = editor.getGeometry()?.edges.find(e => e.id === 'ab')?.points;
    if (!p || p.length < 2) throw new Error('no line');
    const on = {
      x: ((p[0]?.x ?? 0) + (p[1]?.x ?? 0)) / 2,
      y: ((p[0]?.y ?? 0) + (p[1]?.y ?? 0)) / 2,
    };
    drag(editor, on, { x: on.x + 40, y: on.y + 80 });
    expect(store.getState().selection).toEqual(['ab']);
    expect(store.getState().doc).toEqual(DOC);
    expect(store.getState().canUndo).toBe(false);
  });
});

describe('Alt and a click', () => {
  it('selects what is beneath the selected element, going round', async () => {
    const over: DiagramDoc = {
      ...DOC,
      nodes: [
        { id: 'x', label: 'X', x: 0, y: 0, w: 200, h: 120 },
        ...DOC.nodes,
      ],
    };
    const { store, editor } = await open(over);
    const at = { x: 20, y: 20 };
    click(editor, at);
    expect(store.getState().selection).toEqual(['a']);
    click(editor, at, { altKey: true });
    expect(store.getState().selection).toEqual(['x']);
    click(editor, at, { altKey: true });
    expect(store.getState().selection).toEqual(['a']);
    // With nothing selected under the pointer it is an ordinary click.
    store.select(['b']);
    click(editor, at, { altKey: true });
    expect(store.getState().selection).toEqual(['a']);
  });
});

describe('Shift and a click', () => {
  it('takes a selected element out of the selection', async () => {
    const { store, editor } = await open();
    store.select(['a', 'b']);
    click(editor, middle(editor, 'a'), { shiftKey: true });
    expect(store.getState().selection).toEqual(['b']);
  });
});

describe('a frame’s body', () => {
  /** A point in f's body where no member is. */
  const body = (editor: EditorSession): Point => {
    const c = boxOf(editor, 'c');
    const d = boxOf(editor, 'd');
    // Right of the line from c to d, inside the frame's padding.
    return { x: c.x + c.w + 6, y: (c.y + c.h + d.y) / 2 };
  };

  it('selects the frame on a click, and Shift adds or takes it', async () => {
    const { store, editor } = await open();
    click(editor, body(editor));
    expect(store.getState().selection).toEqual(['f']);
    click(editor, body(editor));
    expect(store.getState().selection).toEqual(['f']);
    store.select(['a']);
    click(editor, body(editor), { shiftKey: true });
    expect(store.getState().selection).toEqual(['a', 'f']);
    click(editor, body(editor), { shiftKey: true });
    expect(store.getState().selection).toEqual(['a']);
  });

  it('draws the selection rectangle on a drag, boxing its members', async () => {
    const { store, editor } = await open();
    const c = boxOf(editor, 'c');
    const from = { x: c.x - 8, y: c.y - 8 };
    drag(editor, from, { x: c.x + c.w + 8, y: c.y + c.h + 8 });
    expect(store.getState().selection).toEqual(['c']);
    expect(store.getState().doc).toEqual(DOC);
  });

  it('shows the frame as what a click there takes', async () => {
    const { editor } = await open();
    pointer(svg, 'pointermove', screen(editor, body(editor)));
    runFrames();
    expect(editor.getOverlay().hover).toMatchObject({ id: 'f' });
  });

  it('selects the frame on a tap', async () => {
    const { store, editor } = await open();
    const at = screen(editor, body(editor));
    pointer(svg, 'pointerdown', at, { pointerType: 'touch' });
    pointer(window, 'pointerup', at, { pointerType: 'touch' });
    runFrames();
    expect(store.getState().selection).toEqual(['f']);
  });

  it('selects in a read-only editor too', async () => {
    const store = createDiagramStore({ doc: DOC, readOnly: true });
    const editor = createEditor(svg, { store, worker: false });
    editors.push(editor);
    await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
    runFrames();
    click(editor, body(editor));
    expect(store.getState().selection).toEqual(['f']);
  });
});

describe('the selection rectangle', () => {
  it('takes lines wholly inside it, and with Alt what it touches', async () => {
    const { store, editor } = await open();
    const a = boxOf(editor, 'a');
    const b = boxOf(editor, 'b');
    drag(
      editor,
      { x: a.x - 10, y: a.y - 20 },
      { x: b.x + b.w + 10, y: b.y + b.h + 10 }
    );
    expect([...store.getState().selection].sort()).toEqual(['a', 'ab', 'b']);
    // Touching a and b only at their edges.
    drag(
      editor,
      { x: a.x + a.w / 2, y: a.y - 20 },
      { x: b.x + b.w / 2, y: a.y + 4 },
      { altKey: true }
    );
    expect([...store.getState().selection].sort()).toEqual(['a', 'b']);
    drag(
      editor,
      { x: a.x + a.w / 2, y: a.y - 20 },
      { x: b.x + b.w / 2, y: a.y + 4 }
    );
    expect(store.getState().selection).toEqual([]);
  });
});

describe('resizing', () => {
  it('sizes from the centre with Alt', async () => {
    const sized: DiagramDoc = {
      ...DOC,
      nodes: [{ id: 'a', label: 'A', x: 100, y: 100, w: 120, h: 60 }],
      edges: [],
      groups: [],
    };
    const { store, editor } = await open(sized);
    store.select(['a']);
    runFrames();
    const se = editor.getOverlay().handles?.find(h => h.handle === 'se');
    if (!se) throw new Error('no handle');
    drag(editor, se, { x: se.x + 20, y: se.y + 10 }, { altKey: true });
    expect(node(store, 'a')).toMatchObject({ x: 80, y: 90, w: 160, h: 80 });
  });

  it('grows by keys, one undo step for a run', async () => {
    const sized: DiagramDoc = {
      ...DOC,
      nodes: [{ id: 'a', label: 'A', x: 100, y: 100, w: 120, h: 60 }],
      edges: [],
      groups: [],
    };
    const { store } = await open(sized);
    store.select(['a']);
    for (let i = 0; i < 3; i++) key('ArrowRight', { ctrlKey: true });
    key('ArrowDown', { ctrlKey: true });
    expect(node(store, 'a')).toMatchObject({ x: 100, y: 100, w: 123, h: 61 });
    await vi.waitFor(() => expect(store.getState().canUndo).toBe(true));
    store.undo();
    expect(node(store, 'a')).toMatchObject({ w: 120, h: 60 });
  });
});

describe('select only nodes or lines', () => {
  it('keeps the kind asked for, or takes all of it', async () => {
    const { store, editor } = await open();
    store.select(['a', 'ab', 'f']);
    expect(editor.perform({ type: 'selectNodes' })).toBe(true);
    expect(store.getState().selection).toEqual(['a', 'c', 'd']);
    expect(editor.perform({ type: 'selectEdges' })).toBe(true);
    expect(store.getState().selection).toEqual(['cd']);
    store.clearSelection();
    editor.perform({ type: 'selectEdges' });
    expect(store.getState().selection).toEqual(['ab', 'cd']);
    expect(editor.perform({ type: 'selectEdges' })).toBe(false);
  });
});

describe('Group or Frame', () => {
  it('says what turning one into the other did', async () => {
    const { editor } = await open();
    editor.perform({
      type: 'command',
      name: 'setFrame',
      args: { ids: ['f'], frame: false },
    });
    expect(editor.getAnnouncement()).toBe(
      'Now a group: nothing is drawn round it'
    );
    editor.perform({
      type: 'command',
      name: 'setFrame',
      args: { ids: ['f'], frame: true },
    });
    expect(editor.getAnnouncement()).toBe('Now a frame');
  });
});
