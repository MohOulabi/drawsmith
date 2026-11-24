// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEditor, type EditorSession } from './session';

// Asking for a context menu: a right click and the keys, what they do
// to the selection, and the browser's own menu left alone while nobody
// listens.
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
  // The canvas sits 100 pixels down the page.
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

function rightClick(editor: EditorSession, at: Point): MouseEvent {
  const p = screen(editor, at);
  const e = new MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    clientX: p.x,
    clientY: p.y,
    button: 2,
  });
  svg.dispatchEvent(e);
  return e;
}

function keyDown(init: KeyboardEventInit): KeyboardEvent {
  const e = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  svg.dispatchEvent(e);
  return e;
}

function middleOf(editor: EditorSession, id: string): Point {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

describe('context menu', () => {
  it('leaves the browser its own menu while nobody listens', async () => {
    const { store, editor } = await open();
    const e = rightClick(editor, middleOf(editor, 'a'));
    expect(e.defaultPrevented).toBe(false);
    expect(editor.getContextMenu()).toBeNull();
    expect(store.getState().selection).toEqual([]);
    expect(keyDown({ key: 'F10', shiftKey: true }).defaultPrevented).toBe(
      false
    );
  });

  it('selects what a right click lands on, unless it is selected already', async () => {
    const { store, editor } = await open();
    const heard: unknown[] = [];
    editor.onContextMenu(r => heard.push(r));
    const at = middleOf(editor, 'a');
    const e = rightClick(editor, at);
    expect(e.defaultPrevented).toBe(true);
    expect(store.getState().selection).toEqual(['a']);
    const menu = editor.getContextMenu();
    expect(menu?.input).toBe('pointer');
    expect(menu?.target).toMatchObject({ kind: 'element', hit: { id: 'a' } });
    expect(menu?.selection).toEqual(['a']);
    expect(menu?.client).toEqual(screen(editor, at));
    expect(heard).toEqual([menu]);

    store.select(['a', 'b']);
    rightClick(editor, middleOf(editor, 'b'));
    expect(store.getState().selection).toEqual(['a', 'b']);

    rightClick(editor, { x: 100, y: 600 });
    expect(store.getState().selection).toEqual([]);
    expect(editor.getContextMenu()?.target).toEqual({ kind: 'empty' });

    editor.closeContextMenu();
    expect(editor.getContextMenu()).toBeNull();
  });

  it('opens at the selection for Shift+F10 and the ContextMenu key', async () => {
    const { store, editor } = await open();
    editor.onContextMenu(() => {});
    store.select(['b']);
    expect(keyDown({ key: 'F10', shiftKey: true }).defaultPrevented).toBe(true);
    const menu = editor.getContextMenu();
    expect(menu?.input).toBe('keyboard');
    expect(menu?.at).toEqual(middleOf(editor, 'b'));
    expect(menu?.target).toMatchObject({ kind: 'element', hit: { id: 'b' } });
    // The selection's box on screen, for a menu to open beside it.
    const anchor = menu?.anchor;
    expect(anchor).toBeDefined();
    if (anchor && menu) {
      expect(anchor.x + anchor.w / 2).toBeCloseTo(menu.client.x, 5);
      expect(anchor.y + anchor.h / 2).toBeCloseTo(menu.client.y, 5);
      expect(anchor.w).toBeGreaterThan(0);
    }
    editor.closeContextMenu();
    keyDown({ key: 'ContextMenu' });
    expect(editor.getContextMenu()?.selection).toEqual(['b']);
    // A press on the canvas closes it.
    pointer(svg, 'pointerdown', screen(editor, { x: 100, y: 600 }));
    pointer(window, 'pointerup', screen(editor, { x: 100, y: 600 }));
    expect(editor.getContextMenu()).toBeNull();
  });
});

describe('context menu, with what a person may do held back', () => {
  for (const [name, policy] of [
    ['read-only', { readOnly: true }],
    [
      'every switch off',
      {
        abilities: {
          move: false,
          resize: false,
          connect: false,
          editText: false,
          delete: false,
        },
      },
    ],
  ] as const)
    it(`is asked for by a right click and a key when ${name}, and keeps the browser's own shut`, async () => {
      const { store, editor } = await open();
      store.setPolicy(policy);
      const heard: unknown[] = [];
      editor.onContextMenu(r => heard.push(r));
      for (const at of [middleOf(editor, 'a'), { x: 100, y: 600 }]) {
        const e = rightClick(editor, at);
        expect(e.defaultPrevented).toBe(true);
        expect(editor.getContextMenu()?.input).toBe('pointer');
        editor.closeContextMenu();
      }
      store.select(['a']);
      expect(keyDown({ key: 'F10', shiftKey: true }).defaultPrevented).toBe(
        true
      );
      expect(editor.getContextMenu()?.input).toBe('keyboard');
      expect(heard).toHaveLength(3);
    });
});

describe('a menu for an element named outside the canvas', () => {
  it('selects the element alone, inside the group round it, and says where it came from', async () => {
    const { store, editor } = await open();
    const heard: unknown[] = [];
    editor.onContextMenu(r => heard.push(r));
    store.select(['a']);
    expect(editor.openContextMenu({ id: 'b', client: { x: 20, y: 400 } })).toBe(
      true
    );
    expect(store.getState().selection).toEqual(['b']);
    expect(store.getState().entered).toBe('f');
    expect(editor.getContextMenu()).toMatchObject({
      client: { x: 20, y: 400 },
      target: { kind: 'element', hit: { kind: 'node', id: 'b' } },
      selection: ['b'],
      input: 'pointer',
      outside: true,
    });
    expect(heard).toHaveLength(1);
  });

  it('keeps a selection the element is part of', async () => {
    const { store, editor } = await open();
    editor.onContextMenu(() => {});
    store.select(['a', 'f']);
    expect(editor.openContextMenu({ id: 'f', client: { x: 20, y: 400 } })).toBe(
      true
    );
    expect(store.getState().selection).toEqual(['a', 'f']);
    expect(editor.getContextMenu()).toMatchObject({
      target: {
        kind: 'element',
        hit: { kind: 'group', id: 'f', part: 'frame' },
      },
      selection: ['a', 'f'],
    });
  });

  it('asks nothing when nobody listens or the element is not there', async () => {
    const { store, editor } = await open();
    expect(editor.openContextMenu({ id: 'a', client: { x: 0, y: 0 } })).toBe(
      false
    );
    expect(store.getState().selection).toEqual([]);
    editor.onContextMenu(() => {});
    expect(editor.openContextMenu({ id: 'gone', client: { x: 0, y: 0 } })).toBe(
      false
    );
    expect(editor.getContextMenu()).toBeNull();
  });
});
