// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEditor, type EditorSession } from '../session';
import { PLACE_TOOL } from './place';

// Adding nodes by click, by dragging in from outside the canvas and
// without a pointer, through real pointer and key events on a session.
// happy-dom lays nothing out, so the canvas is given a size by hand, and
// animation frames are run by the tests.

/* A loose node, and a frame with bounds of its own holding another. */
const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [{ id: 'f', label: 'Frame', x: 400, y: 0, w: 400, h: 300 }],
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 460, y: 60, group: 'f' },
  ],
  edges: [],
};

const SPEC = { shape: 'diamond', label: 'Choose' } as const;

let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;
let svg: SVGSVGElement;
let palette: HTMLButtonElement;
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
  // The canvas sits 100 pixels down the page, below the palette.
  svg.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 100,
      x: 0,
      y: 100,
      width: 1000,
      height: 800,
      right: 1000,
      bottom: 900,
    }) as DOMRect;
  Object.defineProperty(svg, 'clientWidth', { value: 1000 });
  Object.defineProperty(svg, 'clientHeight', { value: 800 });
  Object.defineProperty(svg, 'clientLeft', { value: 0 });
  Object.defineProperty(svg, 'clientTop', { value: 0 });
  palette = document.createElement('button');
  document.body.append(palette);
});

afterEach(() => {
  for (const e of editors) e.destroy();
  svg.remove();
  palette.remove();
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

/** A click on the canvas at a canvas point; Alt held, so nothing snaps,
 *  unless `snap`. */
function click(
  editor: EditorSession,
  at: Point,
  init: PointerEventInit = {},
  snap = false
): void {
  const p = screen(editor, at);
  const all = { ctrlKey: !snap, ...init };
  pointer(svg, 'pointermove', p, all);
  runFrames();
  pointer(svg, 'pointerdown', p, all);
  pointer(window, 'pointerup', p, all);
  runFrames();
}

function added(store: DiagramStore) {
  const ids = new Set(DOC.nodes.map(n => n.id));
  return store.getState().doc.nodes.filter(n => !ids.has(n.id));
}

/** Waits for the picture to draw node `id`. */
async function drawn(editor: EditorSession, id: string) {
  await vi.waitFor(() =>
    expect(editor.getGeometry()?.nodes.some(n => n.id === id)).toBe(true)
  );
  runFrames();
  return editor.getGeometry()?.nodes.find(n => n.id === id);
}

describe('click to place', () => {
  it('shows a ghost at its true size and places the node centred on the pointer, as one undo step', async () => {
    const { store, editor } = await open();
    editor.place.arm(SPEC);
    expect(editor.getTool()).toBe(PLACE_TOOL);
    expect(editor.place.get()).toBe(SPEC);
    const at = { x: 100, y: 400 };
    pointer(svg, 'pointermove', screen(editor, at), { ctrlKey: true });
    runFrames();
    const ghost = editor.getOverlay().ghost;
    expect(ghost).not.toBeNull();
    expect(ghost?.d.startsWith('M')).toBe(true);
    click(editor, at);
    const [node] = added(store);
    expect(node?.shape).toBe('diamond');
    expect(node?.label).toBe('Choose');
    expect(store.getState().selection).toEqual([node?.id]);
    expect(editor.getTool()).toBe('select');
    expect(editor.place.get()).toBeNull();
    const box = await drawn(editor, node?.id as string);
    // The ghost was the size the node is drawn at, and its middle is
    // where the pointer was, to the unit.
    expect(ghost?.box.w).toBe(box?.w);
    expect(ghost?.box.h).toBe(box?.h);
    expect(Math.abs((box?.x ?? 0) + (box?.w ?? 0) / 2 - at.x)).toBeLessThan(1);
    expect(Math.abs((box?.y ?? 0) + (box?.h ?? 0) / 2 - at.y)).toBeLessThan(1);
    // The node has no size of its own: its text sizes it.
    expect(node?.w).toBeUndefined();
    store.undo();
    expect(added(store)).toEqual([]);
  });

  it('keeps the tool for another with Shift held', async () => {
    const { store, editor } = await open();
    editor.place.arm(SPEC);
    click(editor, { x: 100, y: 400 }, { shiftKey: true });
    expect(editor.getTool()).toBe(PLACE_TOOL);
    click(editor, { x: 300, y: 400 });
    expect(added(store)).toHaveLength(2);
    expect(editor.getTool()).toBe('select');
  });

  it('lets go on Escape, and a click then selects as before', async () => {
    const { store, editor } = await open();
    editor.place.arm(SPEC);
    svg.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    expect(editor.getTool()).toBe('select');
    expect(editor.place.get()).toBeNull();
    click(editor, { x: 100, y: 400 });
    expect(added(store)).toEqual([]);
  });

  it('joins the frame it is placed over, outlined beforehand', async () => {
    const { store, editor } = await open();
    editor.place.arm(SPEC);
    const at = { x: 600, y: 220 };
    pointer(svg, 'pointermove', screen(editor, at));
    runFrames();
    expect(editor.getOverlay().drop?.id).toBe('f');
    click(editor, at, {}, true);
    expect(added(store)[0]?.group).toBe('f');
    // With Cmd or Ctrl it lands exactly where it is put, in no frame.
    editor.place.arm(SPEC);
    pointer(svg, 'pointermove', screen(editor, at));
    svg.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Control',
        ctrlKey: true,
        bubbles: true,
      })
    );
    runFrames();
    expect(editor.getOverlay().drop).toBeNull();
    click(editor, at);
    expect(added(store)[1]?.group).toBeUndefined();
    expect(store.getState().canUndo).toBe(true);
  });

  it('snaps into line with what is drawn, unless Cmd or Ctrl is held', async () => {
    const { store, editor } = await open();
    // A rectangle the size of `a`, its middle 3 units right of a's
    // middle, well below it.
    const a = editor.getGeometry()?.nodes.find(n => n.id === 'a');
    if (!a) throw new Error('no a');
    const spec = { label: 'A' };
    editor.place.arm(spec);
    const at = { x: a.x + a.w / 2 + 3, y: a.y + 500 };
    pointer(svg, 'pointermove', screen(editor, at));
    runFrames();
    expect(editor.getOverlay().guides.length).toBeGreaterThan(0);
    click(editor, at, { shiftKey: true }, true);
    expect(added(store)[0]?.x).toBe(a.x);
    click(editor, at);
    expect(added(store)[1]?.x).toBe(a.x + 3);
  });
});

describe('dragging in from outside the canvas', () => {
  it('shows the ghost only over the canvas and places it on release', async () => {
    const { store, editor } = await open();
    const down = new PointerEvent('pointerdown', {
      bubbles: true,
      cancelable: true,
      clientX: 20,
      clientY: 20,
      pointerId: 1,
    });
    palette.dispatchEvent(down);
    editor.place.begin(SPEC, down);
    expect(down.defaultPrevented).toBe(true);
    expect(editor.place.get()).toBe(SPEC);
    // Still above the canvas: nothing to show.
    pointer(palette, 'pointermove', { x: 40, y: 50 }, { ctrlKey: true });
    expect(editor.getOverlay().ghost).toBeNull();
    const at = { x: 100, y: 400 };
    pointer(palette, 'pointermove', screen(editor, at), { ctrlKey: true });
    expect(editor.getOverlay().ghost).not.toBeNull();
    pointer(palette, 'pointerup', screen(editor, at), { ctrlKey: true });
    expect(added(store)).toHaveLength(1);
    expect(editor.place.get()).toBeNull();
    expect(editor.getOverlay().ghost).toBeNull();
    expect(editor.getTool()).toBe('select');
  });

  it('adds nothing when let go anywhere else, or after Escape', async () => {
    const { store, editor } = await open();
    const begin = () => {
      const down = new PointerEvent('pointerdown', { pointerId: 1 });
      editor.place.begin(SPEC, down);
      pointer(palette, 'pointermove', screen(editor, { x: 100, y: 400 }));
    };
    begin();
    pointer(palette, 'pointerup', { x: 20, y: 20 });
    expect(added(store)).toEqual([]);
    begin();
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    expect(editor.getOverlay().ghost).toBeNull();
    pointer(palette, 'pointerup', screen(editor, { x: 100, y: 400 }));
    expect(added(store)).toEqual([]);
  });
});

describe('without a pointer', () => {
  it('adds in the middle of the view, moved aside from a node exactly there', async () => {
    const { store, editor } = await open();
    const first = editor.place.add({ label: 'One' });
    const second = editor.place.add({ label: 'One' });
    const [a, b] = added(store);
    expect(a?.id).toBe(first);
    expect(b?.id).toBe(second);
    expect(store.getState().selection).toEqual([second]);
    expect(b?.x).toBe((a?.x ?? 0) + 24);
    expect(b?.y).toBe((a?.y ?? 0) + 24);
    // Its middle is the middle of what is in view.
    const box = await drawn(editor, first as string);
    const view = editor.viewport.visibleRect();
    expect(
      Math.abs((box?.x ?? 0) + (box?.w ?? 0) / 2 - (view.x + view.w / 2))
    ).toBeLessThan(1);
    expect(document.activeElement).toBe(svg);
  });
});
