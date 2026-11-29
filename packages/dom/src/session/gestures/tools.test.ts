// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FieldEvent, TextField } from '../field';
import type { DoubleClickRequest } from '../reports';
import { createEditor, type EditorSession } from '../session';
import { PAN_TOOL } from './pan';
import { PLACE_TOOL } from './place';
import { TEXT_TOOL } from './text';

/* The text tool, the pan tool and Space, the tools' keys against typing,
   placing with the field open, and the double click a host may answer.
   happy-dom lays nothing out, so the canvas is given a size by hand, and
   animation frames are run by the tests. */

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [{ id: 'g', label: 'Group' }],
  nodes: [
    { id: 'a', label: 'Orders', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 300, y: 0 },
    { id: 'c', label: 'C', x: 600, y: 400, group: 'g' },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b', label: 'calls' }],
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
      width: 1200,
      height: 800,
      right: 1200,
      bottom: 800,
    }) as DOMRect;
  Object.defineProperty(svg, 'clientWidth', { value: 1200 });
  Object.defineProperty(svg, 'clientHeight', { value: 800 });
  Object.defineProperty(svg, 'clientLeft', { value: 0 });
  Object.defineProperty(svg, 'clientTop', { value: 0 });
});

afterEach(() => {
  for (const e of editors) e.destroy();
  svg.remove();
  vi.restoreAllMocks();
});

async function open(
  doc: DiagramDoc = DOC,
  options: { readOnly?: boolean } = {}
): Promise<{ store: DiagramStore; editor: EditorSession }> {
  const store = createDiagramStore({ doc, ...options });
  const editor = createEditor(svg, { store, worker: false });
  editors.push(editor);
  await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
  editor.viewport.set({ x: 0, y: 0, zoom: 1 });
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

/** A click on the canvas at a canvas point. */
function click(
  editor: EditorSession,
  at: Point,
  init: PointerEventInit = {}
): void {
  const p = screen(editor, at);
  pointer(svg, 'pointermove', p, init);
  runFrames();
  pointer(svg, 'pointerdown', p, init);
  pointer(window, 'pointerup', p, init);
  runFrames();
}

/** A press at `from`, dragged to `to`, and let go. */
function drag(editor: EditorSession, from: Point, to: Point): void {
  const a = screen(editor, from);
  const b = screen(editor, to);
  pointer(svg, 'pointerdown', a);
  for (let i = 1; i <= 5; i++)
    pointer(window, 'pointermove', {
      x: a.x + ((b.x - a.x) * i) / 5,
      y: a.y + ((b.y - a.y) * i) / 5,
    });
  runFrames();
  pointer(window, 'pointerup', b);
  runFrames();
}

function dblclick(editor: EditorSession, at: Point): void {
  const p = screen(editor, at);
  svg.dispatchEvent(
    new MouseEvent('dblclick', {
      bubbles: true,
      cancelable: true,
      clientX: p.x,
      clientY: p.y,
      button: 0,
    })
  );
}

function key(
  k: string,
  type: 'keydown' | 'keyup' = 'keydown',
  init: KeyboardEventInit = {}
): KeyboardEvent {
  const e = new KeyboardEvent(type, {
    key: k,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  svg.dispatchEvent(e);
  return e;
}

const field = (editor: EditorSession): TextField | null =>
  editor.getOverlay().field;
const input = (value: string): FieldEvent => ({ type: 'input', value });
const press = (k: string): FieldEvent =>
  ({
    type: 'key',
    key: k,
    shift: false,
    alt: false,
    mod: false,
    composing: false,
  }) as FieldEvent;

function added(store: DiagramStore) {
  const ids = new Set(DOC.nodes.map(n => n.id));
  return store.getState().doc.nodes.filter(n => !ids.has(n.id));
}

/** Waits for a text field to open. */
async function fieldOpens(editor: EditorSession): Promise<TextField> {
  await vi.waitFor(() => {
    runFrames();
    expect(field(editor)).not.toBeNull();
  });
  return field(editor) as TextField;
}

describe('the text tool', () => {
  it('places a text element where it is clicked, its field open at once', async () => {
    const { store, editor } = await open();
    editor.setTool(TEXT_TOOL);
    const steps = store.getState().history.undo.length;
    click(editor, { x: 400, y: 300 });
    const f = await fieldOpens(editor);
    const [node] = added(store);
    expect(node).toMatchObject({ shape: 'text' });
    // The field's first line is where the pointer was: its left edge at
    // the pointer, its middle level with it.
    expect(Math.abs(f.x - 400)).toBeLessThanOrEqual(3);
    expect(Math.abs(f.y + f.h / 2 - 300)).toBeLessThanOrEqual(3);
    expect(f.align).toBe('left');
    editor.field(input('Quarterly'));
    runFrames();
    editor.field(press('Escape'));
    runFrames();
    // Escape keeps what was typed into a new text element.
    expect(added(store)).toMatchObject([{ shape: 'text', label: 'Quarterly' }]);
    expect(editor.getTool()).toBe('select');
    // The add and the typing are one undo step.
    expect(store.getState().history.undo.length).toBe(steps + 1);
    store.undo();
    expect(added(store)).toEqual([]);
  });

  it('removes a text element left empty, leaving no step', async () => {
    const { store, editor } = await open();
    editor.setTool(TEXT_TOOL);
    const steps = store.getState().history.undo.length;
    click(editor, { x: 400, y: 300 });
    await fieldOpens(editor);
    expect(added(store)).toHaveLength(1);
    editor.field(press('Enter'));
    runFrames();
    expect(added(store)).toEqual([]);
    expect(store.getState().history.undo.length).toBe(steps);
    expect(store.getState().history.redo).toEqual([]);
  });

  it('keeps the tool with Shift, and places into the frame under it', async () => {
    const { store, editor } = await open();
    editor.setTool(TEXT_TOOL);
    const frame = editor.getGeometry()?.groups.find(g => g.id === 'g');
    if (!frame) throw new Error('no frame');
    click(
      editor,
      { x: frame.x + 10, y: frame.y + frame.h - 10 },
      { shiftKey: true }
    );
    await fieldOpens(editor);
    editor.field(input('Inside'));
    editor.field(press('Enter'));
    runFrames();
    expect(added(store)).toMatchObject([
      { shape: 'text', label: 'Inside', group: 'g' },
    ]);
    expect(editor.getTool()).toBe(TEXT_TOOL);
  });

  it('edits the text of what it is clicked on', async () => {
    const { store, editor } = await open();
    editor.setTool(TEXT_TOOL);
    click(editor, { x: 60, y: 28 });
    const f = await fieldOpens(editor);
    expect(f.id).toBe('a');
    editor.field(input('Invoices'));
    editor.field(press('Enter'));
    runFrames();
    expect(store.getState().doc.nodes[0]?.label).toBe('Invoices');
    expect(added(store)).toEqual([]);
    expect(editor.getTool()).toBe('select');
  });

  it('adds a topic inside a mind map and a text element beside it', async () => {
    const mind = await open({
      version: 1,
      kind: 'mindmap',
      nodes: [
        { id: 'r', label: 'Root' },
        { id: 'a', label: 'Alpha' },
        { id: 'b', label: 'Beta' },
      ],
      edges: [
        { id: 'ra', from: 'r', to: 'a' },
        { id: 'rb', from: 'r', to: 'b' },
      ],
    });
    const g = mind.editor.getGeometry();
    const a = g?.nodes.find(n => n.id === 'a');
    const map = g?.regions?.[0];
    if (!a || !map) throw new Error('not drawn');
    // Inside the map, off its branches: a topic under the nearest.
    mind.editor.setTool(TEXT_TOOL);
    click(mind.editor, {
      x: Math.round(a.x - 20),
      y: Math.round(map.y + 3),
    });
    runFrames();
    let doc = mind.store.getState().doc;
    const topic = doc.nodes.at(-1);
    expect(doc.nodes).toHaveLength(4);
    expect(topic?.shape).toBeUndefined();
    expect(['r', 'a']).toContain(doc.edges.find(e => e.to === topic?.id)?.from);
    expect(topic?.group).toBe(map.id);
    // Beside it: a text element where it is clicked.
    mind.editor.setTool(TEXT_TOOL);
    click(mind.editor, { x: Math.round(map.x + map.w + 200), y: 40 });
    await fieldOpens(mind.editor);
    mind.editor.field(input('Note'));
    mind.editor.field(press('Enter'));
    runFrames();
    doc = mind.store.getState().doc;
    const text = doc.nodes.at(-1);
    expect(text).toMatchObject({ shape: 'text', label: 'Note' });
    expect(text?.group).toBeUndefined();
    mind.editor.destroy();
  });

  it('places nothing read-only', async () => {
    const { store, editor } = await open(DOC, { readOnly: true });
    editor.setTool(TEXT_TOOL);
    click(editor, { x: 400, y: 300 });
    runFrames();
    expect(added(store)).toEqual([]);
  });

  it('goes back to select with Escape', async () => {
    const { editor } = await open();
    editor.setTool(TEXT_TOOL);
    key('Escape');
    expect(editor.getTool()).toBe('select');
  });
});

describe('the pan tool and Space', () => {
  it('pans with a drag over a node and selects nothing', async () => {
    const { store, editor } = await open();
    editor.setTool(PAN_TOOL);
    const before = editor.viewport.get();
    drag(editor, { x: 60, y: 28 }, { x: 160, y: 128 });
    const after = editor.viewport.get();
    expect(after.x).not.toBe(before.x);
    expect(store.getState().selection).toEqual([]);
    expect(store.getState().doc.nodes[0]).toMatchObject({ x: 0, y: 0 });
    // A click does nothing either.
    click(editor, { x: 60, y: 28 });
    expect(store.getState().selection).toEqual([]);
    key('Escape');
    expect(editor.getTool()).toBe('select');
  });

  it('pans with Space held from any tool, and types no space', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    const before = editor.viewport.get();
    const down = key(' ');
    expect(down.defaultPrevented).toBe(true);
    drag(editor, { x: 60, y: 28 }, { x: 160, y: 128 });
    key(' ', 'keyup');
    expect(editor.viewport.get().x).not.toBe(before.x);
    expect(field(editor)).toBeNull();
    expect(store.getState().doc.nodes[0]).toMatchObject({
      label: 'Orders',
      x: 0,
      y: 0,
    });
  });
});

describe('the tools by key', () => {
  it('chooses tools and arms shapes with nothing selected', async () => {
    const { editor } = await open();
    key('t');
    expect(editor.getTool()).toBe(TEXT_TOOL);
    key('h');
    expect(editor.getTool()).toBe(PAN_TOOL);
    key('l');
    expect(editor.getTool()).toBe('connect');
    key('r');
    expect(editor.getTool()).toBe(PLACE_TOOL);
    expect(editor.place.get()).toEqual({ shape: 'rect' });
    key('o');
    expect(editor.place.get()).toEqual({ shape: 'ellipse' });
    key('d');
    expect(editor.place.get()).toEqual({ shape: 'diamond' });
    key('v');
    expect(editor.getTool()).toBe('select');
    expect(editor.place.get()).toBeNull();
  });

  it('types into one selected node instead', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    key('t');
    expect(editor.getTool()).toBe('select');
    const f = field(editor);
    expect(f?.initial).toBe('t');
    editor.field(press('Escape'));
  });

  it('acts with a line or two nodes selected, which typing does not edit', async () => {
    const { store, editor } = await open();
    store.select(['ab']);
    key('t');
    expect(editor.getTool()).toBe(TEXT_TOOL);
    key('v');
    store.select(['a', 'b']);
    key('h');
    expect(editor.getTool()).toBe(PAN_TOOL);
  });

  it('leaves the text tool off read-only, and select and pan on', async () => {
    const { editor } = await open(DOC, { readOnly: true });
    key('t');
    expect(editor.getTool()).toBe('select');
    key('r');
    expect(editor.getTool()).toBe('select');
    key('h');
    expect(editor.getTool()).toBe(PAN_TOOL);
  });
});

describe('a double click on empty canvas', () => {
  it('is raised only while someone listens', async () => {
    const { store, editor } = await open();
    dblclick(editor, { x: 400, y: 300 });
    runFrames();
    expect(store.getState().doc.nodes).toHaveLength(3);
    const seen: DoubleClickRequest[] = [];
    const stop = editor.onDoubleClick(r => seen.push(r));
    dblclick(editor, { x: 400, y: 300 });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.at).toEqual({ x: 400, y: 300 });
    expect(seen[0]?.input).toBe('pointer');
    expect(seen[0]?.frame).toBeUndefined();
    // On a frame's body it names the frame.
    const frame = editor.getGeometry()?.groups.find(g => g.id === 'g');
    if (!frame) throw new Error('no frame');
    dblclick(editor, { x: frame.x + 10, y: frame.y + frame.h - 10 });
    expect(seen[1]?.frame).toBe('g');
    // Not on a node, which opens its text as before.
    store.select(['a']);
    dblclick(editor, { x: 60, y: 28 });
    expect(seen).toHaveLength(2);
    editor.field(press('Escape'));
    stop();
    dblclick(editor, { x: 400, y: 300 });
    expect(seen).toHaveLength(2);
  });

  it('can be answered by placing a node with its field open, as one step', async () => {
    const { store, editor } = await open();
    editor.onDoubleClick(r => {
      editor.place.add({ shape: 'ellipse' }, { at: r.at, field: true });
    });
    const steps = store.getState().history.undo.length;
    dblclick(editor, { x: 400, y: 300 });
    await fieldOpens(editor);
    const [node] = added(store);
    expect(node).toMatchObject({ shape: 'ellipse' });
    const box = editor.getGeometry()?.nodes.find(n => n.id === node?.id);
    if (!box) throw new Error('not drawn');
    expect(Math.abs(box.x + box.w / 2 - 400)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.y + box.h / 2 - 300)).toBeLessThanOrEqual(1);
    editor.field(input('Ship'));
    editor.field(press('Enter'));
    runFrames();
    expect(added(store)).toMatchObject([{ shape: 'ellipse', label: 'Ship' }]);
    expect(store.getState().history.undo.length).toBe(steps + 1);
  });
});

describe('a text element dragged in', () => {
  /** A drag from outside the canvas to canvas point `at`, by `type`. */
  function dragIn(
    editor: EditorSession,
    at: Point,
    pointerType: 'mouse' | 'touch'
  ): void {
    const down = new PointerEvent('pointerdown', {
      bubbles: true,
      cancelable: true,
      clientX: 5,
      clientY: 5,
      pointerId: 7,
      pointerType,
    });
    editor.place.begin({ shape: 'text' }, down, { field: true });
    const p = screen(editor, at);
    // A finger holds what it drags a little above itself.
    const lift = pointerType === 'touch' ? 48 : 0;
    const to = { x: p.x, y: p.y + lift };
    pointer(window, 'pointermove', to, { pointerId: 7, pointerType });
    expect(editor.getOverlay().ghost?.box).toMatchObject({ w: 48, h: 27 });
    pointer(window, 'pointerup', to, { pointerId: 7, pointerType });
  }

  for (const pointerType of ['mouse', 'touch'] as const)
    it(`places it where it is let go with its field open, by ${pointerType}`, async () => {
      const { store, editor } = await open();
      const steps = store.getState().history.undo.length;
      dragIn(editor, { x: 400, y: 300 }, pointerType);
      await fieldOpens(editor);
      const [node] = added(store);
      expect(node).toMatchObject({ shape: 'text' });
      editor.field(input('Dropped'));
      editor.field(press('Enter'));
      runFrames();
      expect(added(store)).toMatchObject([{ shape: 'text', label: 'Dropped' }]);
      expect(store.getState().history.undo.length).toBe(steps + 1);
    });

  it('goes again with no step when left empty, and joins the frame under it', async () => {
    const { store, editor } = await open();
    const steps = store.getState().history.undo.length;
    const frame = editor.getGeometry()?.groups.find(g => g.id === 'g');
    if (!frame) throw new Error('no frame');
    dragIn(editor, { x: frame.x + 40, y: frame.y + frame.h - 20 }, 'mouse');
    await fieldOpens(editor);
    expect(added(store)[0]).toMatchObject({ shape: 'text', group: 'g' });
    editor.field(press('Escape'));
    runFrames();
    expect(added(store)).toEqual([]);
    expect(store.getState().history.undo.length).toBe(steps);
  });
});
