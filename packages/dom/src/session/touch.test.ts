// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_FEEL } from './feel';
import { EMPTY_OVERLAY } from './overlay';
import type { ContextMenuRequest } from './reports';
import { createEditor, type EditorSession } from './session';
import { touchHandleAt } from './touch';

const LONG_PRESS_MS = DEFAULT_FEEL.touch.longPress;
const TOUCH_LIFT = DEFAULT_FEEL.touch.lift;

// Editing with fingers: pointer events with `pointerType: 'touch'`, the
// long press timed by fake timers. happy-dom lays nothing out, so the
// canvas is given a size by hand, and animation frames are run by the
// tests.

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 300, y: 0 },
    { id: 'c', label: 'C', x: 0, y: 200 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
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
    ({
      left: 0,
      top: 0,
      x: 0,
      y: 0,
      width: 1000,
      height: 800,
      right: 1000,
      bottom: 800,
    }) as DOMRect;
  Object.defineProperty(svg, 'clientWidth', { value: 1000 });
  Object.defineProperty(svg, 'clientHeight', { value: 800 });
  Object.defineProperty(svg, 'clientLeft', { value: 0 });
  Object.defineProperty(svg, 'clientTop', { value: 0 });
});

afterEach(() => {
  for (const e of editors) e.destroy();
  svg.remove();
  vi.useRealTimers();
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
  // The long press is timed; animation frames are run by hand already.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  return { store, editor };
}

function screen(editor: EditorSession, p: Point): Point {
  return editor.viewport.toClient(p.x, p.y);
}

function middleOf(editor: EditorSession, id: string): Point {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

/** A pointer event at a client point; a finger unless said otherwise. */
function pointer(
  target: EventTarget,
  type: string,
  at: Point,
  init: PointerEventInit = {}
): PointerEvent {
  const e = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: at.x,
    clientY: at.y,
    pointerId: 1,
    pointerType: 'touch',
    button: 0,
    ...init,
  });
  target.dispatchEvent(e);
  return e;
}

/** A finger `id` down at a canvas point. */
function down(editor: EditorSession, at: Point, id = 1): void {
  pointer(svg, 'pointerdown', screen(editor, at), { pointerId: id });
}

/** Finger `id` moved to a canvas point, with a frame run. */
function move(editor: EditorSession, at: Point, id = 1): void {
  pointer(window, 'pointermove', screen(editor, at), { pointerId: id });
  runFrames();
}

function up(editor: EditorSession, at: Point, id = 1): void {
  pointer(window, 'pointerup', screen(editor, at), { pointerId: id });
  runFrames();
}

function tap(editor: EditorSession, at: Point): void {
  down(editor, at);
  up(editor, at);
}

/** A finger from `from` to `to` in `steps` frames, let go unless
 *  `release` is false. */
function swipe(
  editor: EditorSession,
  from: Point,
  to: Point,
  { steps = 5, release = true, id = 1 } = {}
): void {
  down(editor, from, id);
  for (let i = 1; i <= steps; i++)
    move(
      editor,
      {
        x: from.x + ((to.x - from.x) * i) / steps,
        y: from.y + ((to.y - from.y) * i) / steps,
      },
      id
    );
  if (release) up(editor, to, id);
}

function nodeAt(store: DiagramStore, id: string): Point {
  const n = store.getState().doc.nodes.find(m => m.id === id);
  return { x: n?.x ?? Number.NaN, y: n?.y ?? Number.NaN };
}

/** Nothing pressed, nothing being drawn, no store gesture open. */
function atRest(store: DiagramStore, editor: EditorSession): boolean {
  const o = editor.getOverlay();
  return (
    !store.getState().gesture &&
    o.marquee === null &&
    !o.connect?.preview &&
    o.guides.length === 0
  );
}

describe('tapping', () => {
  it('selects what is under the finger, and clears on empty canvas', async () => {
    const { store, editor } = await open();
    tap(editor, middleOf(editor, 'a'));
    expect(store.getState().selection).toEqual(['a']);
    tap(editor, { x: 600, y: 500 });
    expect(store.getState().selection).toEqual([]);
    expect(editor.getPointerType()).toBe('touch');
    expect(editor.getOverlay().touch).toBe(true);
  });

  it('stays a tap while the finger rolls less than the slop', async () => {
    const { store, editor } = await open();
    const a = middleOf(editor, 'a');
    swipe(editor, a, { x: a.x + 6, y: a.y + 3 });
    expect(nodeAt(store, 'a')).toEqual({ x: 0, y: 0 });
    expect(store.getState().canUndo).toBe(false);
    expect(store.getState().selection).toEqual(['a']);
  });

  it('reads a pen as a precise pointer, as a mouse', async () => {
    const { editor } = await open();
    tap(editor, middleOf(editor, 'a'));
    pointer(svg, 'pointerdown', screen(editor, { x: 600, y: 500 }), {
      pointerType: 'pen',
    });
    pointer(window, 'pointerup', screen(editor, { x: 600, y: 500 }), {
      pointerType: 'pen',
    });
    expect(editor.getPointerType()).toBe('pen');
    expect(editor.getOverlay().touch).toBe(false);
  });
});

describe('one finger', () => {
  it('drags an element as one undo step', async () => {
    const { store, editor } = await open();
    const a = middleOf(editor, 'a');
    swipe(editor, a, { x: a.x + 40, y: a.y + 100 });
    expect(nodeAt(store, 'a')).toEqual({ x: 40, y: 100 });
    expect(atRest(store, editor)).toBe(true);
    store.undo();
    expect(nodeAt(store, 'a')).toEqual({ x: 0, y: 0 });
  });

  it('pans over empty canvas and selects nothing', async () => {
    const { store, editor } = await open();
    const before = editor.viewport.get();
    // Client pixels, as the view moves under the finger.
    pointer(svg, 'pointerdown', { x: 900, y: 700 });
    for (const [x, y] of [
      [910, 715],
      [930, 740],
      [940, 760],
    ] as const) {
      pointer(window, 'pointermove', { x, y });
      runFrames();
    }
    pointer(window, 'pointerup', { x: 940, y: 760 });
    runFrames();
    const after = editor.viewport.get();
    // The content follows the finger exactly, from where it went down.
    expect(after.x - before.x).toBeCloseTo(40, 5);
    expect(after.y - before.y).toBeCloseTo(60, 5);
    expect(after.zoom).toBe(before.zoom);
    expect(store.getState().selection).toEqual([]);
    expect(editor.getOverlay().marquee).toBeNull();
    expect(atRest(store, editor)).toBe(true);
  });

  it('puts a half-made drag back when the system takes the touch', async () => {
    const { store, editor } = await open();
    const a = middleOf(editor, 'a');
    swipe(editor, a, { x: a.x + 80, y: a.y }, { release: false });
    expect(store.getState().gesture).toBe(true);
    pointer(window, 'pointercancel', screen(editor, { x: a.x + 80, y: a.y }));
    runFrames();
    expect(nodeAt(store, 'a')).toEqual({ x: 0, y: 0 });
    expect(store.getState().canUndo).toBe(false);
    expect(atRest(store, editor)).toBe(true);
    // And the next touch is read afresh.
    tap(editor, middleOf(editor, 'b'));
    expect(store.getState().selection).toEqual(['b']);
  });
});

describe('two fingers', () => {
  it('take back a drag the first finger began, and pinch', async () => {
    const { store, editor } = await open();
    const a = middleOf(editor, 'a');
    swipe(editor, a, { x: a.x + 60, y: a.y }, { release: false });
    expect(store.getState().gesture).toBe(true);
    const z0 = editor.viewport.get().zoom;
    const second = { x: 600, y: 300 };
    down(editor, second, 2);
    // Back as before, with no undo step, and nothing selected by the
    // press the pinch took over.
    expect(nodeAt(store, 'a')).toEqual({ x: 0, y: 0 });
    expect(store.getState().gesture).toBe(false);
    expect(store.getState().canUndo).toBe(false);
    expect(store.getState().selection).toEqual([]);
    // Fingers apart: the view zooms in.
    move(editor, { x: second.x + 200, y: second.y + 40 }, 2);
    expect(editor.viewport.get().zoom).toBeGreaterThan(z0);
    // The first finger still moving does not move the node.
    move(editor, { x: a.x - 40, y: a.y }, 1);
    expect(nodeAt(store, 'a')).toEqual({ x: 0, y: 0 });
    up(editor, { x: a.x - 40, y: a.y }, 1);
    up(editor, { x: second.x + 200, y: second.y + 40 }, 2);
    expect(atRest(store, editor)).toBe(true);
    // A tap afterwards selects as before.
    tap(editor, middleOf(editor, 'b'));
    expect(store.getState().selection).toEqual(['b']);
  });

  it('pinch over empty canvas while one finger pans', async () => {
    const { store, editor } = await open();
    const at = (x: number, y: number, id: number, type: string) => {
      pointer(
        type === 'pointerdown' ? svg : window,
        type,
        { x, y },
        {
          pointerId: id,
        }
      );
      runFrames();
    };
    at(800, 700, 1, 'pointerdown');
    at(820, 700, 1, 'pointermove');
    const z0 = editor.viewport.get().zoom;
    at(900, 700, 2, 'pointerdown');
    // The first finger moving away from the second spreads them.
    at(700, 700, 1, 'pointermove');
    expect(editor.viewport.get().zoom).toBeGreaterThan(z0);
    at(700, 700, 1, 'pointerup');
    at(900, 700, 2, 'pointerup');
    expect(atRest(store, editor)).toBe(true);
  });
});

describe('long press', () => {
  it('asks for the menu on an element, selecting it first', async () => {
    const { store, editor } = await open();
    const asked: ContextMenuRequest[] = [];
    editor.onContextMenu(r => asked.push(r));
    const b = middleOf(editor, 'b');
    down(editor, b);
    expect(editor.getOverlay().hold).toBeNull();
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(asked).toHaveLength(1);
    expect(asked[0]?.input).toBe('touch');
    expect(asked[0]?.selection).toEqual(['b']);
    expect(editor.getOverlay().hold).toEqual(b);
    // The finger moving on and lifting does nothing more.
    move(editor, { x: b.x + 80, y: b.y });
    up(editor, { x: b.x + 80, y: b.y });
    expect(nodeAt(store, 'b')).toEqual({ x: 300, y: 0 });
    expect(store.getState().selection).toEqual(['b']);
    expect(atRest(store, editor)).toBe(true);
    // The mark goes after a moment.
    vi.advanceTimersByTime(1000);
    expect(editor.getOverlay().hold).toBeNull();
  });

  it('keeps a selection of several when one of them is pressed', async () => {
    const { store, editor } = await open();
    editor.onContextMenu(() => {});
    store.select(['a', 'b']);
    down(editor, middleOf(editor, 'a'));
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(editor.getContextMenu()?.selection).toEqual(['a', 'b']);
    up(editor, middleOf(editor, 'a'));
    expect(store.getState().selection).toEqual(['a', 'b']);
  });

  it('is not one when the finger moves past the slop first', async () => {
    const { store, editor } = await open();
    const asked: ContextMenuRequest[] = [];
    editor.onContextMenu(r => asked.push(r));
    const a = middleOf(editor, 'a');
    down(editor, a);
    vi.advanceTimersByTime(LONG_PRESS_MS / 2);
    move(editor, { x: a.x + 30, y: a.y });
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(asked).toHaveLength(0);
    expect(editor.getOverlay().hold).toBeNull();
    up(editor, { x: a.x + 30, y: a.y });
    expect(nodeAt(store, 'a')).toEqual({ x: 30, y: 0 });
  });

  it('then a drag on empty canvas selects by rectangle', async () => {
    const { store, editor } = await open();
    const v0 = editor.viewport.get();
    const from = { x: -40, y: -40 };
    down(editor, from);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(editor.getOverlay().hold).toEqual(from);
    const b = editor.getGeometry()?.nodes.find(n => n.id === 'b');
    const to = { x: (b?.x ?? 0) + (b?.w ?? 0) + 20, y: 120 };
    for (let i = 1; i <= 4; i++)
      move(editor, {
        x: from.x + ((to.x - from.x) * i) / 4,
        y: from.y + ((to.y - from.y) * i) / 4,
      });
    expect(editor.getOverlay().marquee).not.toBeNull();
    up(editor, to);
    expect(store.getState().selection.toSorted()).toEqual(['a', 'ab', 'b']);
    // It did not pan.
    expect(editor.viewport.get()).toEqual(v0);
    expect(atRest(store, editor)).toBe(true);
  });

  it('keeps the browser’s own menu shut', async () => {
    const { editor } = await open();
    down(editor, middleOf(editor, 'a'));
    const e = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
    });
    svg.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    up(editor, middleOf(editor, 'a'));
  });
});

describe('double tap', () => {
  it('opens the text of a node, as a double click does', async () => {
    const { store, editor } = await open();
    const a = middleOf(editor, 'a');
    tap(editor, a);
    tap(editor, { x: a.x + 3, y: a.y + 2 });
    expect(store.getState().selection).toEqual(['a']);
    expect(editor.getOverlay().field?.id).toBe('a');
    // The browser's own double click after it changes nothing.
    const p = screen(editor, a);
    svg.dispatchEvent(
      new MouseEvent('dblclick', {
        bubbles: true,
        cancelable: true,
        clientX: p.x,
        clientY: p.y,
      })
    );
    expect(editor.getOverlay().field?.id).toBe('a');
  });

  it('is two taps, not a tap after a drag', async () => {
    const { editor } = await open();
    const a = middleOf(editor, 'a');
    swipe(editor, a, { x: a.x + 40, y: a.y });
    tap(editor, middleOf(editor, 'a'));
    expect(editor.getOverlay().field).toBeNull();
  });
});

describe('handles for a finger', () => {
  /** The resize handle at the bottom right of `id`, in canvas units. */
  function corner(editor: EditorSession): Point {
    const h = editor.getOverlay().handles.find(m => m.handle === 'se');
    if (!h) throw new Error('no handle');
    return { x: h.x, y: h.y };
  }

  it('hits a resize handle 20 pixels off its middle, where a mouse does not', async () => {
    const { store, editor } = await open();
    store.select(['c']);
    runFrames();
    const z = editor.viewport.get().zoom;
    const off = { x: corner(editor).x + 20 / z, y: corner(editor).y };
    const w0 = editor.getGeometry()?.nodes.find(n => n.id === 'c')?.w ?? 0;
    // A mouse there draws the rectangle from empty canvas.
    pointer(svg, 'pointerdown', screen(editor, off), { pointerType: 'mouse' });
    pointer(
      window,
      'pointermove',
      screen(editor, { x: off.x + 60, y: off.y + 30 }),
      { pointerType: 'mouse' }
    );
    runFrames();
    expect(editor.getOverlay().marquee).not.toBeNull();
    pointer(
      window,
      'pointerup',
      screen(editor, { x: off.x + 60, y: off.y + 30 }),
      { pointerType: 'mouse' }
    );
    runFrames();
    expect(store.getState().canUndo).toBe(false);
    store.select(['c']);
    runFrames();
    // A finger resizes.
    swipe(editor, off, { x: off.x + 60, y: off.y + 30 });
    const w1 = editor.getGeometry()?.nodes.find(n => n.id === 'c')?.w ?? 0;
    expect(w1).toBeGreaterThan(w0 + 40);
    expect(store.getState().canUndo).toBe(true);
  });

  it('still drags a small node from its middle', async () => {
    const { store, editor } = await open();
    store.select(['c']);
    runFrames();
    const c = middleOf(editor, 'c');
    swipe(editor, c, { x: c.x + 50, y: c.y });
    expect(nodeAt(store, 'c')).toEqual({ x: 50, y: 200 });
  });

  it('connects from a connection point of the selected node to another node', async () => {
    const { store, editor } = await open();
    store.select(['c']);
    runFrames();
    const port = editor
      .getOverlay()
      .connect?.ports.find(p => p.id === 'c' && p.port === 'right');
    expect(port).toBeDefined();
    if (!port) return;
    // 14 pixels off the point, beyond its 8-pixel mouse reach.
    const z = editor.viewport.get().zoom;
    const from = { x: port.x + 14 / z, y: port.y - 10 / z };
    swipe(editor, from, middleOf(editor, 'b'), { steps: 8 });
    const edges = store.getState().doc.edges;
    expect(edges).toHaveLength(2);
    expect(edges[1]).toMatchObject({ from: 'c', to: 'b', fromPort: 'right' });
    expect(store.getState().gesture).toBe(false);
  });

  it('connects with the connect tool from node to node', async () => {
    const { store, editor } = await open();
    editor.setTool('connect');
    swipe(editor, middleOf(editor, 'c'), middleOf(editor, 'b'), { steps: 8 });
    const edges = store.getState().doc.edges;
    expect(edges).toHaveLength(2);
    expect(edges[1]).toMatchObject({ from: 'c', to: 'b' });
  });
});

describe('the nearest handle', () => {
  const overlay = {
    ...EMPTY_OVERLAY,
    handles: [{ handle: 'e' as const, x: 100, y: 50 }],
    bends: [{ index: 1, middle: false, x: 130, y: 50, set: false }],
  };
  const resolve = (p: Point) =>
    p.x === 100
      ? ({ kind: 'handle', id: 'n', handle: 'e' } as const)
      : ({ kind: 'bend', id: 'e', index: 1, middle: false } as const);

  it('wins where hit areas overlap', () => {
    expect(touchHandleAt(overlay, { x: 112, y: 50 }, 1, resolve)?.kind).toBe(
      'handle'
    );
    expect(touchHandleAt(overlay, { x: 118, y: 50 }, 1, resolve)?.kind).toBe(
      'bend'
    );
  });

  it('reaches out from a box further than into it', () => {
    expect(touchHandleAt(overlay, { x: 91, y: 50 }, 1, resolve)).toBeNull();
    expect(touchHandleAt(overlay, { x: 93, y: 50 }, 1, resolve)?.kind).toBe(
      'handle'
    );
    // Half the size on screen at twice the zoom.
    expect(touchHandleAt(overlay, { x: 95.5, y: 50 }, 2, resolve)).toBeNull();
  });
});

describe('dragging a node in from a palette', () => {
  it('holds it above the finger, where it lands', async () => {
    const { store, editor } = await open();
    const palette = document.createElement('button');
    document.body.append(palette);
    const start = { x: 10, y: 10 };
    const downEvent = pointer(palette, 'pointerdown', start);
    editor.place.begin({ label: 'New', w: 100, h: 40 }, downEvent);
    const p = { x: 500, y: 400 };
    const at = editor.viewport.toCanvas(p.x, p.y);
    pointer(palette, 'pointermove', p, { ctrlKey: true });
    const ghost = editor.getOverlay().ghost;
    const z = editor.viewport.get().zoom;
    expect(ghost?.box.x).toBeCloseTo(at.x - 50, 5);
    expect(ghost?.box.y).toBeCloseTo(at.y - TOUCH_LIFT / z - 20, 5);
    pointer(palette, 'pointerup', p, { ctrlKey: true });
    const n = store.getState().doc.nodes.at(-1);
    expect(n?.label).toBe('New');
    expect(Math.abs((n?.y ?? 0) - (at.y - TOUCH_LIFT / z - 20))).toBeLessThan(
      1
    );
    palette.remove();
  });
});
