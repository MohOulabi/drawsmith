// @vitest-environment happy-dom
import type { DiagramDoc, Point, Rect } from '@drawsmith/core';
import {
  createDiagramStore,
  type DiagramStore,
  moveBy,
} from '@drawsmith/core/edit';
import { labelCentre, labelPlaceAt } from '@drawsmith/core/routing/edit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_FEEL } from '../feel';
import {
  createEditor,
  type EditorOptions,
  type EditorSession,
} from '../session';

// happy-dom lays nothing out, so the canvas is given a size by hand, and
// animation frames are run by the tests.

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 60 },
    { id: 'b', label: 'B', x: 500, y: 0, w: 120, h: 60 },
    { id: 'c', label: 'C', x: 0, y: 300, w: 120, h: 60 },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b', label: 'go' },
    { id: 'ac', from: 'a', to: 'c', label: 'down', locked: true },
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

async function open(
  doc: DiagramDoc = DOC,
  options: Partial<EditorOptions> = {}
): Promise<{ store: DiagramStore; editor: EditorSession }> {
  const store = createDiagramStore({ doc, ...options });
  const editor = createEditor(svg, { store, worker: false, ...options });
  editors.push(editor);
  await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
  runFrames();
  return { store, editor };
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

function screen(editor: EditorSession, p: Point): Point {
  return editor.viewport.toClient(p.x, p.y);
}

/** Presses at `from` and moves to `to` a frame at a time, letting go
 *  unless `release` is false. */
function drag(
  editor: EditorSession,
  from: Point,
  to: Point,
  { release = true, ...init }: PointerEventInit & { release?: boolean } = {}
): void {
  pointer(svg, 'pointerdown', screen(editor, from), init);
  const steps = 6;
  for (let i = 1; i <= steps; i++) {
    const p = {
      x: from.x + ((to.x - from.x) * i) / steps,
      y: from.y + ((to.y - from.y) * i) / steps,
    };
    pointer(window, 'pointermove', screen(editor, p), init);
    runFrames();
  }
  if (release) pointer(window, 'pointerup', screen(editor, to), init);
  runFrames();
}

function labelBox(editor: EditorSession, id: string): Rect {
  const l = editor.getGeometry()?.edges.find(e => e.id === id)?.label;
  if (!l) throw new Error(`no label on ${id}`);
  return l;
}

function centre(r: Rect): Point {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

/** Where the one rule puts the label of `id` as the document sets it, on
 *  the line as drawn. */
function ruled(editor: EditorSession, store: DiagramStore, id: string): Point {
  const e = store.getState().doc.edges.find(x => x.id === id);
  const g = editor.getGeometry();
  const path = g?.edges.find(x => x.id === id);
  if (!e || e.labelAt === undefined || !path?.label || !g)
    throw new Error('no set label');
  return labelCentre(
    path.points,
    'orthogonal',
    { at: e.labelAt, offset: e.labelOffset ?? 0 },
    { w: path.label.w, h: path.label.h },
    g.nodes
  );
}

function near(p: Point, q: Point, by = 0.05): void {
  expect(Math.abs(p.x - q.x), `x ${p.x} ${q.x}`).toBeLessThanOrEqual(by);
  expect(Math.abs(p.y - q.y), `y ${p.y} ${q.y}`).toBeLessThanOrEqual(by);
}

function edge(store: DiagramStore, id: string) {
  return store.getState().doc.edges.find(e => e.id === id);
}

/** Waits for a picture drawn again from the document. */
async function settled(editor: EditorSession, store: DiagramStore) {
  await vi.waitFor(() =>
    expect(editor.getGeometry() && store.getState().doc).toBeTruthy()
  );
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setTimeout(r, 0));
    runFrames();
  }
}

describe('dragging a line’s label', () => {
  it('moves it along its line and off it, as one undo step that holds', async () => {
    const { store, editor } = await open();
    const was = labelBox(editor, 'ab');
    const from = centre(was);
    const to = { x: from.x + 120, y: from.y - 30 };
    drag(editor, from, to);
    await settled(editor, store);
    const e = edge(store, 'ab');
    expect(e?.labelAt).toBeDefined();
    expect(e?.labelOffset).toBe(30);
    // Where the one rule puts it, and where the pointer left it.
    const now = centre(labelBox(editor, 'ab'));
    near(now, ruled(editor, store, 'ab'));
    near(now, to, 1);
    expect(store.getState().history.undo).toHaveLength(1);
    expect(store.getState().history.undo[0]?.name.command).toBe('setLabelAt');
    // Through a move of a node: the same fraction of the new line, the
    // same offset.
    store.run(moveBy, { ids: ['b'], by: { x: 60, y: 120 } });
    await vi.waitFor(() =>
      expect(centre(labelBox(editor, 'ab'))).not.toEqual(now)
    );
    await settled(editor, store);
    const path = editor.getGeometry()?.edges.find(x => x.id === 'ab');
    if (!path) throw new Error('no path');
    const back = labelPlaceAt(
      path.points,
      'orthogonal',
      centre(labelBox(editor, 'ab'))
    );
    expect(back.at).toBeCloseTo(e?.labelAt ?? -1, 2);
    expect(back.offset).toBeCloseTo(30, 1);
    // Undo and redo.
    store.undo();
    await settled(editor, store);
    near(centre(labelBox(editor, 'ab')), now);
    store.undo();
    await settled(editor, store);
    expect(edge(store, 'ab')?.labelAt).toBeUndefined();
    near(centre(labelBox(editor, 'ab')), from);
    store.redo();
    await settled(editor, store);
    near(centre(labelBox(editor, 'ab')), now);
  });

  it('snaps onto its line, and not with Cmd or Ctrl held', async () => {
    const { store, editor } = await open();
    const from = centre(labelBox(editor, 'ab'));
    const off = DEFAULT_FEEL.label.snap / 2;
    drag(editor, from, { x: from.x - 80, y: from.y + off });
    await settled(editor, store);
    expect(edge(store, 'ab')?.labelOffset).toBeUndefined();
    expect(edge(store, 'ab')?.labelAt).toBeDefined();
    const again = centre(labelBox(editor, 'ab'));
    drag(
      editor,
      again,
      { x: again.x + 40, y: again.y + off },
      { ctrlKey: true, metaKey: true }
    );
    await settled(editor, store);
    expect(edge(store, 'ab')?.labelOffset).toBe(-off);
  });

  it('goes no further from its line than a few times its height', async () => {
    const { store, editor } = await open();
    const box = labelBox(editor, 'ab');
    const from = centre(box);
    drag(editor, from, { x: from.x, y: from.y - 400 });
    await settled(editor, store);
    expect(edge(store, 'ab')?.labelOffset).toBe(
      Math.round(DEFAULT_FEEL.label.limit * box.h)
    );
  });

  it('is given back by a drop on its automatic spot, which is marked', async () => {
    const { store, editor } = await open({
      ...DOC,
      edges: DOC.edges.map(e =>
        e.id === 'ab' ? { ...e, labelAt: 0.2, labelOffset: 20 } : e
      ),
    });
    store.select(['ab']);
    runFrames();
    // A set label is marked while its line is selected.
    const set = centre(labelBox(editor, 'ab'));
    expect(editor.getOverlay().labelPlace?.box).toEqual(labelBox(editor, 'ab'));
    drag(editor, set, { x: set.x + 30, y: set.y }, { release: false });
    const auto = editor.getOverlay().labelPlace?.auto;
    if (!auto) throw new Error('no automatic spot');
    const spot = centre(auto);
    // The label's centre follows the pointer: just off the spot snaps.
    pointer(
      window,
      'pointermove',
      screen(editor, { x: spot.x + 2, y: spot.y + 2 })
    );
    runFrames();
    expect(editor.getOverlay().labelPlace?.onAuto).toBe(true);
    pointer(window, 'pointerup', screen(editor, spot));
    runFrames();
    await settled(editor, store);
    expect(edge(store, 'ab')?.labelAt).toBeUndefined();
    expect(edge(store, 'ab')?.labelOffset).toBeUndefined();
    expect(store.getState().history.undo[0]?.name.value).toBe(null);
    near(centre(labelBox(editor, 'ab')), spot);
  });

  it('is put back by Escape', async () => {
    const { store, editor } = await open();
    const was = labelBox(editor, 'ab');
    const from = centre(was);
    drag(editor, from, { x: from.x + 90, y: from.y + 40 }, { release: false });
    expect(labelBox(editor, 'ab')).not.toEqual(was);
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    pointer(window, 'pointerup', screen(editor, from));
    runFrames();
    expect(labelBox(editor, 'ab')).toEqual(was);
    expect(store.getState().canUndo).toBe(false);
  });

  it('follows a finger as a pointer', async () => {
    const { store, editor } = await open();
    const from = centre(labelBox(editor, 'ab'));
    const to = { x: from.x + 100, y: from.y + 30 };
    drag(editor, from, to, { pointerType: 'touch', pointerId: 7 });
    await settled(editor, store);
    expect(edge(store, 'ab')?.labelOffset).toBe(-30);
    near(centre(labelBox(editor, 'ab')), to, 1);
  });

  it('a click selects the line and changes nothing', async () => {
    const { store, editor } = await open();
    const at = screen(editor, centre(labelBox(editor, 'ab')));
    pointer(svg, 'pointerdown', at);
    pointer(window, 'pointerup', at);
    runFrames();
    expect(store.getState().selection).toEqual(['ab']);
    expect(store.getState().canUndo).toBe(false);
  });

  it('leaves a locked line, and a store whose move switch is off, alone', async () => {
    const locked = await open();
    const box = labelBox(locked.editor, 'ac');
    const from = centre(box);
    drag(locked.editor, from, { x: from.x + 60, y: from.y + 40 });
    await settled(locked.editor, locked.store);
    expect(edge(locked.store, 'ac')?.labelAt).toBeUndefined();
    expect(labelBox(locked.editor, 'ac')).toEqual(box);
    locked.editor.destroy();
    editors.length = 0;
    const off = await open(DOC, { abilities: { move: false } });
    const at = centre(labelBox(off.editor, 'ab'));
    drag(off.editor, at, { x: at.x + 60, y: at.y + 40 });
    await settled(off.editor, off.store);
    expect(edge(off.store, 'ab')?.labelAt).toBeUndefined();
  });
});

describe('a label set by hand on a diagram too large to route while edited', () => {
  it('is carried at its fraction of the line as its ends move', async () => {
    const nodes: DiagramDoc['nodes'] = [
      { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 60 },
      { id: 'b', label: 'B', x: 500, y: 0, w: 120, h: 60 },
    ];
    const edges: DiagramDoc['edges'] = [
      {
        id: 'ab',
        from: 'a',
        to: 'b',
        label: 'go',
        labelAt: 0.3,
        labelOffset: 12,
      },
    ];
    for (let i = 0; i < 40; i++)
      nodes.push({
        id: `n${i}`,
        x: (i % 10) * 160,
        y: 400 + Math.floor(i / 10) * 120,
        w: 80,
        h: 40,
      });
    for (let i = 0; edges.length < 320; i++)
      edges.push({
        id: `e${i}`,
        from: `n${i % 40}`,
        to: `n${(i * 7 + 3) % 40}`,
      });
    const { store, editor } = await open({ version: 1, nodes, edges });
    near(centre(labelBox(editor, 'ab')), ruled(editor, store, 'ab'));
    const was = centre(labelBox(editor, 'ab'));
    store.run(moveBy, { ids: ['b'], by: { x: 100, y: 0 } });
    await vi.waitFor(() =>
      expect(centre(labelBox(editor, 'ab'))).not.toEqual(was)
    );
    runFrames();
    near(centre(labelBox(editor, 'ab')), ruled(editor, store, 'ab'));
  });
});
