// @vitest-environment happy-dom
import {
  type DiagramDoc,
  type DiagramNode,
  type Point,
  type ShapeDefinition,
  shapeRegistry,
} from '@drawsmith/core';
import {
  type CanConnect,
  createDiagramStore,
  type DiagramStore,
} from '@drawsmith/core/edit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NewNodeRequest, PortClickRequest } from '../connected';
import { connectedCopy } from '../connected-copy';
import type { EditorExtension } from '../extension';
import {
  createEditor,
  type EditorOptions,
  type EditorSession,
} from '../session';
import { CONNECT_TOOL, PORT_OFFSET } from './connect';

// happy-dom lays nothing out, so the canvas is given a size by hand, and
// animation frames are run by the tests.

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 60 },
    { id: 'b', label: 'B', x: 0, y: 400, w: 120, h: 60 },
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
  const store = createDiagramStore({ doc });
  const editor = createEditor(svg, { store, worker: false, ...options });
  editors.push(editor);
  await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
  runFrames();
  return { store, editor };
}

/** Opens an editor with the connected copy attached. */
function copying(
  doc: DiagramDoc = DOC,
  options: Partial<EditorOptions> = {}
): Promise<{ store: DiagramStore; editor: EditorSession }> {
  return open(doc, { extensions: [connectedCopy], ...options });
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

function hover(editor: EditorSession, at: Point): void {
  pointer(svg, 'pointermove', screen(editor, at));
  runFrames();
}

/** A press and release at `at`, moving `by` screen pixels between. */
function click(
  editor: EditorSession,
  at: Point,
  by = 0,
  init: PointerEventInit = {}
): void {
  const s = screen(editor, at);
  pointer(svg, 'pointerdown', s, init);
  if (by) pointer(window, 'pointermove', { x: s.x + by, y: s.y }, init);
  runFrames();
  pointer(window, 'pointerup', { x: s.x + by, y: s.y }, init);
  runFrames();
}

function drag(editor: EditorSession, from: Point, to: Point): void {
  pointer(svg, 'pointerdown', screen(editor, from));
  for (const p of [{ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, to]) {
    pointer(window, 'pointermove', screen(editor, p));
    runFrames();
  }
  pointer(window, 'pointerup', screen(editor, to));
  runFrames();
}

function box(editor: EditorSession, id: string) {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return b;
}

function sidePoint(editor: EditorSession, id: string, side: string): Point {
  const b = box(editor, id);
  const o = PORT_OFFSET / editor.viewport.get().zoom;
  const at: Record<string, Point> = {
    top: { x: b.x + b.w / 2, y: b.y - o },
    right: { x: b.x + b.w + o, y: b.y + b.h / 2 },
    bottom: { x: b.x + b.w / 2, y: b.y + b.h + o },
    left: { x: b.x - o, y: b.y + b.h / 2 },
  };
  return at[side] as Point;
}

/** Hovers node `id`, then its point on `side`. */
function onPoint(editor: EditorSession, id: string, side: string): Point {
  const b = box(editor, id);
  hover(editor, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
  const p = sidePoint(editor, id, side);
  hover(editor, p);
  return p;
}

function node(store: DiagramStore, id: string): DiagramNode | undefined {
  return store.getState().doc.nodes.find(n => n.id === id);
}

/** Waits until the picture draws node `id` and its text field is open. */
async function named(editor: EditorSession, id: string): Promise<void> {
  await vi.waitFor(() => {
    runFrames();
    expect(editor.getOverlay().field?.id).toBe(id);
  });
}

describe('a click on a connection point, without the connected copy', () => {
  it('does nothing and shows no ghost', async () => {
    const { store, editor } = await open();
    const p = onPoint(editor, 'a', 'right');
    expect(
      editor.getOverlay().connect?.ports.filter(q => q.hovered)
    ).toHaveLength(1);
    expect(editor.getOverlay().ghost).toBeNull();
    const before = store.getState().doc;
    click(editor, p);
    expect(store.getState().doc).toBe(before);
    expect(store.getState().history.undo).toHaveLength(0);
  });

  it('works out no ghost while the pointer is on a point', async () => {
    const rect = shapeRegistry([]).get('rect');
    const outline = vi.fn(rect.outline);
    const card: ShapeDefinition = { ...rect, name: 'custom:card', outline };
    const doc: DiagramDoc = {
      ...DOC,
      nodes: DOC.nodes.map(n => ({ ...n, shape: 'custom:card' })),
    };
    const { editor } = await open(doc, { shapes: [card] });
    hover(editor, { x: 60, y: 30 });
    outline.mockClear();
    hover(editor, sidePoint(editor, 'a', 'bottom'));
    expect(editor.getOverlay().ghost).toBeNull();
    expect(outline).not.toHaveBeenCalled();
    // With a listener that asks for it, the copy's outline is drawn.
    outline.mockClear();
    editor.onPortClick(() => {}, { ghost: true });
    hover(editor, { x: 60, y: 30 });
    hover(editor, sidePoint(editor, 'a', 'bottom'));
    expect(editor.getOverlay().ghost).not.toBeNull();
    expect(outline).toHaveBeenCalled();
  });

  it('still draws a line by a drag from the point', async () => {
    const { store, editor } = await open();
    drag(editor, onPoint(editor, 'a', 'right'), { x: 60, y: 430 });
    expect(store.getState().doc.nodes).toHaveLength(2);
    expect(store.getState().doc.edges).toMatchObject([
      { from: 'a', to: 'b', fromPort: 'right' },
    ]);
  });

  it('is reported to a listener, after the press, with no ghost unless asked', async () => {
    const { store, editor } = await open();
    const told: PortClickRequest[] = [];
    let performed = false;
    const off = editor.onPortClick(click => {
      told.push(click);
      // The press is over: a command can be performed at once.
      if (told.length === 1)
        performed = editor.perform({
          type: 'command',
          name: 'addConnectedNode',
          args: { id: click.from.id, side: 'top' },
        });
    });
    const p = onPoint(editor, 'a', 'bottom');
    expect(editor.getOverlay().ghost).toBeNull();
    click(editor, p);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({
      from: { id: 'a', port: 'bottom' },
      side: 'bottom',
      input: 'pointer',
    });
    expect(told[0]?.at.x).toBeCloseTo(p.x);
    expect(performed).toBe(true);
    expect(node(store, 'n1')).toMatchObject({ x: 0, y: -116 });
    off();
    store.select([]);
    click(editor, onPoint(editor, 'a', 'bottom'));
    expect(told).toHaveLength(1);
    expect(store.getState().doc.nodes).toHaveLength(3);
  });

  it('shows the ghost while a listener asked for it', async () => {
    const { editor } = await open();
    const off = editor.onPortClick(() => {}, { ghost: true });
    onPoint(editor, 'a', 'bottom');
    expect(editor.getOverlay().ghost?.box).toEqual({
      x: 0,
      y: 116,
      w: 120,
      h: 60,
    });
    off();
    hover(editor, { x: 60, y: 30 });
    onPoint(editor, 'a', 'bottom');
    expect(editor.getOverlay().ghost).toBeNull();
  });
});

describe('extensions changed in place', () => {
  it('attach and take off by identity, keeping selection, history and view', async () => {
    const { store, editor } = await open();
    click(editor, onPoint(editor, 'a', 'right'));
    expect(store.getState().doc.nodes).toHaveLength(2);
    store.select(['b']);
    const view = editor.viewport.get();
    const taken: string[] = [];
    const other: EditorExtension = () => {
      taken.push('on');
      return () => taken.push('off');
    };
    editor.setDefinitions({ extensions: [connectedCopy, other] });
    expect(taken).toEqual(['on']);
    // The same list again, or a new array of the same extensions, changes
    // nothing attached.
    editor.setDefinitions({ extensions: [connectedCopy, other] });
    expect(taken).toEqual(['on']);
    expect(store.getState().selection).toEqual(['b']);
    expect(editor.viewport.get()).toEqual(view);
    click(editor, onPoint(editor, 'a', 'right'));
    expect(store.getState().doc.nodes).toHaveLength(3);
    const steps = store.getState().history.undo.length;
    editor.setDefinitions({ extensions: [other] });
    expect(taken).toEqual(['on']);
    click(editor, onPoint(editor, 'a', 'top'));
    expect(store.getState().doc.nodes).toHaveLength(3);
    expect(store.getState().history.undo).toHaveLength(steps);
    editor.setDefinitions({ extensions: undefined });
    expect(taken).toEqual(['on', 'off']);
  });
});

describe('a click on a connection point, with the connected copy', () => {
  it('adds a connected copy on that side as one undo step, selected with its field open', async () => {
    const { store, editor } = await copying();
    click(editor, onPoint(editor, 'a', 'right'));
    const doc = store.getState().doc;
    expect(node(store, 'n1')).toEqual({
      id: 'n1',
      x: 160,
      y: 0,
      w: 120,
      h: 60,
    });
    expect(doc.edges).toEqual([
      { id: 'e1', from: 'a', to: 'n1', fromPort: 'right', toPort: 'left' },
    ]);
    expect(store.getState().selection).toEqual(['n1']);
    await named(editor, 'n1');
    expect(editor.getAnnouncement()).not.toBe('');
    // Escape leaves it empty and selected.
    editor.field({
      type: 'key',
      key: 'Escape',
      shift: false,
      alt: false,
      mod: false,
      composing: false,
    });
    expect(editor.getOverlay().field).toBeNull();
    expect(store.getState().selection).toEqual(['n1']);
    expect(node(store, 'n1')?.label).toBeUndefined();
    expect(store.undo()).toBe(true);
    expect(store.getState().doc).toEqual(DOC);
    expect(store.redo()).toBe(true);
    expect(store.getState().doc.edges).toHaveLength(1);
  });

  it('is a click within the slop and a line beyond it', async () => {
    const { store, editor } = await copying();
    click(editor, onPoint(editor, 'a', 'bottom'), 2);
    expect(store.getState().doc.nodes).toHaveLength(3);
    store.undo();
    const from = onPoint(editor, 'a', 'right');
    drag(editor, from, { x: 60, y: 430 });
    expect(store.getState().doc.nodes).toHaveLength(2);
    expect(store.getState().doc.edges).toMatchObject([
      { from: 'a', to: 'b', fromPort: 'right' },
    ]);
  });

  it('makes one node from a double click, and opens its field again', async () => {
    const { store, editor } = await copying();
    const p = onPoint(editor, 'a', 'right');
    click(editor, p);
    await named(editor, 'n1');
    click(editor, p);
    svg.dispatchEvent(
      new MouseEvent('dblclick', {
        bubbles: true,
        cancelable: true,
        ...screenInit(editor, p),
      })
    );
    runFrames();
    expect(store.getState().doc.nodes).toHaveLength(3);
    expect(store.getState().history.undo).toHaveLength(1);
    await named(editor, 'n1');
  });

  it('typing names it, and the new node offers its own points for the next', async () => {
    const { store, editor } = await copying();
    click(editor, onPoint(editor, 'a', 'right'));
    await named(editor, 'n1');
    editor.field({ type: 'input', value: 'Check' });
    editor.field({
      type: 'key',
      key: 'Enter',
      shift: false,
      alt: false,
      mod: false,
      composing: false,
    });
    await vi.waitFor(() => {
      runFrames();
      expect(editor.getGeometry()?.nodes.some(n => n.id === 'n1')).toBe(true);
    });
    expect(node(store, 'n1')?.label).toBe('Check');
    click(editor, onPoint(editor, 'n1', 'right'));
    const third = node(store, 'n2');
    expect(third).toMatchObject({ x: 320, y: 0 });
    expect(store.getState().doc.edges.map(e => [e.from, e.to])).toEqual([
      ['a', 'n1'],
      ['n1', 'n2'],
    ]);
  });

  it('shows a ghost where the node would go while the pointer is on the point', async () => {
    const { editor } = await copying();
    onPoint(editor, 'a', 'bottom');
    const o = editor.getOverlay();
    expect(o.ghost?.box).toEqual({ x: 0, y: 116, w: 120, h: 60 });
    expect(o.connect?.ports.filter(p => p.hovered).map(p => p.port)).toEqual([
      'bottom',
    ]);
    // On the node's body it goes; a drag from the point takes it away.
    hover(editor, { x: 60, y: 30 });
    expect(editor.getOverlay().ghost).toBeNull();
    const p = onPoint(editor, 'a', 'bottom');
    pointer(svg, 'pointerdown', screen(editor, p));
    pointer(
      window,
      'pointermove',
      screen(editor, { x: p.x + 80, y: p.y + 80 })
    );
    runFrames();
    expect(editor.getOverlay().ghost).toBeNull();
    pointer(window, 'pointerup', screen(editor, { x: p.x + 80, y: p.y + 80 }));
  });

  it('asks canConnect first, and a refusal makes nothing and says why', async () => {
    const canConnect: CanConnect = () => ({
      allowed: false,
      reason: 'not here',
    });
    const { store, editor } = await copying(DOC, { canConnect });
    click(editor, onPoint(editor, 'a', 'right'));
    expect(store.getState().doc).toBe(store.getState().doc);
    expect(store.getState().doc.nodes).toHaveLength(2);
    expect(editor.getConnectionRefusal()?.reason).toBe('not here');
    expect(editor.getOverlay().ghost).toBeNull();
  });

  it('with the connect tool makes a copy and gives the pointer back', async () => {
    const { store, editor } = await copying();
    editor.setTool(CONNECT_TOOL);
    click(editor, onPoint(editor, 'a', 'left'));
    expect(node(store, 'n1')).toMatchObject({ x: -160, y: 0 });
    expect(editor.getTool()).toBe('select');
  });

  it('is a tap for a finger, and a long press there asks for no menu', async () => {
    const { store, editor } = await copying();
    editor.onContextMenu(() => {});
    store.select(['a']);
    runFrames();
    const p = sidePoint(editor, 'a', 'right');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const s = screen(editor, p);
      const touch = { pointerType: 'touch' as const, pointerId: 7 };
      pointer(svg, 'pointerdown', s, touch);
      vi.advanceTimersByTime(800);
      expect(editor.getContextMenu()).toBeNull();
      pointer(window, 'pointerup', s, touch);
    } finally {
      vi.useRealTimers();
    }
    expect(store.getState().doc.nodes).toHaveLength(3);
  });

  it('draws the node and its line in a diagram not routed while edited', async () => {
    const { store, editor } = await copying(DOC, { routeLimit: 0 });
    click(editor, onPoint(editor, 'a', 'bottom'));
    await named(editor, 'n1');
    expect(editor.getGeometry()?.edges.map(e => e.id)).toEqual(['e1']);
    expect(node(store, 'n1')).toMatchObject({ x: 0, y: 116 });
  });
});

describe('the addConnectedNode command through the session', () => {
  it('adds beside the selected node and opens its field', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    expect(
      editor.perform({
        type: 'command',
        name: 'addConnectedNode',
        args: { side: 'bottom' },
      })
    ).toBe(true);
    expect(node(store, 'n1')).toMatchObject({ x: 0, y: 60 + 56 });
    await named(editor, 'n1');
  });

  it('leaves by a point the shape names when the host allows only those', async () => {
    const doc: DiagramDoc = {
      ...DOC,
      nodes: [{ id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 60 }],
    };
    const canConnect: CanConnect = q =>
      q.from.port === 'right' && q.to.port === 'left';
    const { store, editor } = await open(doc, { canConnect });
    store.select(['a']);
    expect(
      editor.perform({
        type: 'command',
        name: 'addConnectedNode',
        args: { side: 'right' },
      })
    ).toBe(true);
    const refusing: CanConnect = () => false;
    editor.setCanConnect(refusing);
    store.select(['a']);
    expect(
      editor.perform({
        type: 'command',
        name: 'addConnectedNode',
        args: { side: 'top' },
      })
    ).toBe(false);
    expect(store.getState().doc.nodes).toHaveLength(2);
  });
});

describe('a new line dropped on empty canvas', () => {
  const EMPTY: Point = { x: 600, y: 200 };

  it('does nothing with nobody listening', async () => {
    const { store, editor } = await open();
    drag(editor, onPoint(editor, 'a', 'right'), EMPTY);
    expect(store.getState().doc).toEqual(DOC);
    expect(editor.getNewNodeRequest()).toBeNull();
    expect(editor.getOverlay().connect?.preview ?? null).toBeNull();
  });

  it('asks a listening host, keeps the line drawn, and makes the node it is given', async () => {
    const { store, editor } = await open();
    const asked: NewNodeRequest[] = [];
    editor.onNewNodeRequest(r => asked.push(r));
    drag(editor, onPoint(editor, 'a', 'right'), EMPTY);
    expect(asked).toHaveLength(1);
    const r = asked[0] as NewNodeRequest;
    expect(r.from).toEqual({ id: 'a', port: 'right' });
    expect(r.at).toEqual(EMPTY);
    expect(r.input).toBe('pointer');
    expect(editor.getNewNodeRequest()).toBe(r);
    expect(editor.getOverlay().connect?.preview?.at(-1)).toEqual(EMPTY);
    expect(r.complete({ shape: 'diamond', w: 100, h: 80 })).toBe(true);
    expect(editor.getNewNodeRequest()).toBeNull();
    expect(node(store, 'n1')).toEqual({
      id: 'n1',
      shape: 'diamond',
      w: 100,
      h: 80,
      x: 550,
      y: 160,
    });
    expect(store.getState().doc.edges).toEqual([
      { id: 'e1', from: 'a', to: 'n1', fromPort: 'right', toPort: 'left' },
    ]);
    expect(store.getState().history.undo).toHaveLength(1);
    await named(editor, 'n1');
    // Answered once only.
    expect(r.complete({ shape: 'rect' })).toBe(false);
  });

  it('lets go with cancel, Escape or a press, and the line goes', async () => {
    const { store, editor } = await open();
    editor.onNewNodeRequest(() => {});
    drag(editor, onPoint(editor, 'a', 'right'), EMPTY);
    editor.getNewNodeRequest()?.cancel();
    expect(editor.getNewNodeRequest()).toBeNull();
    expect(editor.getOverlay().connect?.preview ?? null).toBeNull();
    drag(editor, onPoint(editor, 'a', 'right'), EMPTY);
    svg.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      })
    );
    expect(editor.getNewNodeRequest()).toBeNull();
    drag(editor, onPoint(editor, 'a', 'right'), EMPTY);
    pointer(svg, 'pointerdown', screen(editor, { x: 800, y: 600 }));
    pointer(window, 'pointerup', screen(editor, { x: 800, y: 600 }));
    expect(editor.getNewNodeRequest()).toBeNull();
    expect(store.getState().doc).toEqual(DOC);
  });

  it('is not asked when an existing line end is dropped there', async () => {
    const doc: DiagramDoc = {
      ...DOC,
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    };
    const { store, editor } = await open(doc);
    editor.onNewNodeRequest(() => {});
    store.select(['ab']);
    runFrames();
    const end = editor.getOverlay().connect?.ends.find(e => e.end === 'to');
    if (!end) throw new Error('no end handle');
    drag(editor, end, EMPTY);
    expect(editor.getNewNodeRequest()).toBeNull();
    expect(store.getState().doc).toEqual(doc);
  });
});

function screenInit(editor: EditorSession, p: Point): MouseEventInit {
  const s = screen(editor, p);
  return { clientX: s.x, clientY: s.y, button: 0 };
}
