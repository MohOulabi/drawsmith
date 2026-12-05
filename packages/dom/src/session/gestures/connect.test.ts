// @vitest-environment happy-dom
import {
  type DiagramDoc,
  type Point,
  type ShapeDefinition,
  shapeRegistry,
} from '@drawsmith/core';
import {
  createDiagramStore,
  type DiagramStore,
  moveBy,
  patch,
} from '@drawsmith/core/edit';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { fixedEnd } from '@drawsmith/core/routing/edit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_FEEL } from '../feel';
import type { PortHandle } from '../overlay';
import { createEditor, type EditorSession } from '../session';
import { CONNECT_MANY_TOOL, CONNECT_TOOL } from './connect';
import { moveEndDrop, newEdgeDrop, previewLine } from './connect-drop';

// happy-dom lays nothing out, so the canvas is given a size by hand, and
// animation frames are run by the tests.

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 300, y: 0 },
    { id: 'c', label: 'C', x: 0, y: 240 },
    { id: 'lock', label: 'Locked', x: 300, y: 240, locked: true },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'fixed', from: 'c', to: 'lock', locked: true },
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
  shapes?: readonly ShapeDefinition[]
): Promise<{
  store: DiagramStore;
  editor: EditorSession;
}> {
  const store = createDiagramStore({ doc });
  const editor = createEditor(svg, {
    store,
    worker: false,
    ...(shapes ? { shapes } : {}),
  });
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

/** Moves the pointer over the canvas with nothing pressed. */
function hover(editor: EditorSession, at: Point): void {
  pointer(svg, 'pointermove', screen(editor, at));
  runFrames();
}

/** Presses at `from`, moves through `via` and to `to` a frame at a time,
 *  and lets go unless `release` is false. */
function drag(
  editor: EditorSession,
  from: Point,
  to: Point,
  { via = [] as Point[], release = true } = {}
): void {
  pointer(svg, 'pointerdown', screen(editor, from));
  for (const p of [...via, to]) {
    pointer(window, 'pointermove', screen(editor, p));
    runFrames();
  }
  if (release) pointer(window, 'pointerup', screen(editor, to));
}

function key(k: string): void {
  window.dispatchEvent(
    new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })
  );
}

function box(editor: EditorSession, id: string) {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return b;
}

function center(editor: EditorSession, id: string): Point {
  const b = box(editor, id);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

/** Where a side's connection point of node `id` is drawn. */
function sidePoint(editor: EditorSession, id: string, side: string): Point {
  const b = box(editor, id);
  const o = DEFAULT_FEEL.connect.offset / editor.viewport.get().zoom;
  const at: Record<string, Point> = {
    top: { x: b.x + b.w / 2, y: b.y - o },
    right: { x: b.x + b.w + o, y: b.y + b.h / 2 },
    bottom: { x: b.x + b.w / 2, y: b.y + b.h + o },
    left: { x: b.x - o, y: b.y + b.h / 2 },
  };
  return at[side] as Point;
}

function ports(editor: EditorSession): readonly PortHandle[] {
  return editor.getOverlay().connect?.ports ?? [];
}

const EMPTY: Point = { x: 900, y: 600 };

/** Waits until the picture draws edge `id`. */
async function drawn(editor: EditorSession, id: string): Promise<void> {
  await vi.waitFor(() =>
    expect(editor.getGeometry()?.edges.some(e => e.id === id)).toBe(true)
  );
  runFrames();
}

describe('connection points', () => {
  it('shows the four sides of the hovered node and of the one selected', async () => {
    const { store, editor } = await open();
    expect(ports(editor)).toEqual([]);
    hover(editor, center(editor, 'a'));
    expect(ports(editor).map(p => `${p.id}:${p.port}`)).toEqual([
      'a:top',
      'a:right',
      'a:bottom',
      'a:left',
    ]);
    // Moving out to a point keeps them; well clear of the node, they go.
    hover(editor, sidePoint(editor, 'a', 'right'));
    expect(ports(editor)).toHaveLength(4);
    hover(editor, EMPTY);
    expect(ports(editor)).toEqual([]);
    store.select(['b']);
    expect(ports(editor).map(p => p.id)).toEqual(['b', 'b', 'b', 'b']);
  });

  it('shows none on a locked node, and the shape names its own ports', async () => {
    const { editor } = await open({
      ...DOC,
      nodes: [...DOC.nodes, { id: 'q', shape: 'diamond', x: 600, y: 0 }],
    });
    hover(editor, center(editor, 'lock'));
    expect(ports(editor)).toEqual([]);
    hover(editor, center(editor, 'q'));
    expect(
      ports(editor)
        .map(p => p.port)
        .slice(0, 4)
    ).toEqual(['top', 'right', 'bottom', 'left']);
  });

  it('a press on a resize handle resizes and a press on a point connects', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    runFrames();
    const b = box(editor, 'a');
    const zoom = editor.viewport.get().zoom;
    // The right resize handle sits four pixels out, the point twenty.
    const handle = { x: b.x + b.w + 4 / zoom, y: b.y + b.h / 2 };
    drag(editor, handle, { x: handle.x + 40, y: handle.y }, { release: false });
    expect(store.getState().gesture).toBe(true);
    expect(editor.getOverlay().connect?.preview ?? null).toBe(null);
    key('Escape');
    pointer(window, 'pointerup', screen(editor, handle));
    const before = JSON.stringify(store.getState().doc);
    const point = sidePoint(editor, 'a', 'right');
    drag(
      editor,
      point,
      { x: point.x + 60, y: point.y + 40 },
      { release: false }
    );
    expect(store.getState().gesture).toBe(false);
    expect(editor.getOverlay().connect?.preview?.length).toBeGreaterThan(1);
    expect(JSON.stringify(store.getState().doc)).toBe(before);
    key('Escape');
    pointer(window, 'pointerup', screen(editor, point));
  });
});

describe('a member of a group that is not entered', () => {
  // A click on a member selects the whole group and a drag on its body
  // moves the group, but its points draw a line from the member itself,
  // so they are shown before the group is entered, as on any node.
  const GROUPED: DiagramDoc = {
    ...DOC,
    groups: [{ id: 'g', frame: false }],
    nodes: DOC.nodes.map(n =>
      n.id === 'a' || n.id === 'b' ? { ...n, group: 'g' } : n
    ),
  };

  it('shows its points, and a drag from one connects that member', async () => {
    const { store, editor } = await open(GROUPED);
    hover(editor, center(editor, 'a'));
    expect(store.getState().entered).toBe(null);
    expect(ports(editor).map(p => `${p.id}:${p.port}`)).toEqual([
      'a:top',
      'a:right',
      'a:bottom',
      'a:left',
    ]);
    const before = box(editor, 'a');
    drag(editor, sidePoint(editor, 'a', 'bottom'), center(editor, 'c'));
    const doc = store.getState().doc;
    expect(doc.edges).toHaveLength(3);
    expect(doc.edges[2]).toMatchObject({
      from: 'a',
      to: 'c',
      fromPort: 'bottom',
    });
    // Nothing moved and the group was not entered.
    expect(doc.nodes.find(n => n.id === 'a')).toMatchObject({
      x: before.x,
      y: before.y,
    });
    expect(store.getState().entered).toBe(null);
  });
});

describe('drawing an edge', () => {
  it('connects two points as one undo step, records both sides and selects the edge', async () => {
    const { store, editor } = await open();
    const before = JSON.stringify(store.getState().doc);
    hover(editor, center(editor, 'a'));
    const to = sidePoint(editor, 'b', 'left');
    drag(editor, sidePoint(editor, 'a', 'right'), to, {
      via: [{ x: to.x - 40, y: to.y + 30 }],
    });
    const doc = store.getState().doc;
    expect(doc.edges).toHaveLength(3);
    const edge = doc.edges[2];
    expect(edge).toMatchObject({
      from: 'a',
      to: 'b',
      fromPort: 'right',
      toPort: 'left',
    });
    expect(store.getState().selection).toEqual([edge?.id]);
    await drawn(editor, edge?.id ?? '');
    expect(editor.getOverlay().connect?.preview ?? null).toBe(null);
    store.undo();
    expect(JSON.stringify(store.getState().doc)).toBe(before);
    expect(store.getState().canUndo).toBe(false);
  });

  it('records no port for a drop on the body', async () => {
    const { store, editor } = await open();
    hover(editor, center(editor, 'a'));
    drag(editor, sidePoint(editor, 'a', 'bottom'), center(editor, 'c'));
    const edge = store.getState().doc.edges[2];
    expect(edge).toMatchObject({ from: 'a', to: 'c', fromPort: 'bottom' });
    expect(edge?.toPort).toBeUndefined();
  });

  it('shows the target node and the point it snapped to while dragging', async () => {
    const { editor } = await open();
    hover(editor, center(editor, 'a'));
    const start = sidePoint(editor, 'a', 'right');
    const near = sidePoint(editor, 'b', 'top');
    drag(editor, start, { x: near.x + 3, y: near.y - 2 }, { release: false });
    const connect = editor.getOverlay().connect;
    expect(connect?.ports.filter(p => p.active).map(p => p.port)).toEqual([
      'top',
    ]);
    expect(connect?.head).toBe(true);
    // The line ends on the node's outline, arriving from above.
    const end = connect?.preview?.at(-1);
    expect(end).toEqual({ x: near.x, y: box(editor, 'b').y });
    drag(editor, start, center(editor, 'b'), { release: false });
    expect(editor.getOverlay().connect?.target).toMatchObject({
      x: box(editor, 'b').x,
    });
    key('Escape');
  });

  it('previews the route the drop gives, on a point, on a body and moving an end', async () => {
    // A node lower than the one it is drawn from: the router puts an end
    // dropped on the left side's point in line with the far end where it
    // can, not on the point itself.
    const doc: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'a', label: 'A', x: 0, y: 0 },
        { id: 'b', label: 'B', x: 300, y: 20, h: 120 },
        { id: 'c', label: 'C', x: 300, y: 260 },
      ],
      edges: [{ id: 'ac', from: 'a', to: 'c' }],
    };
    const shown = (editor: EditorSession) =>
      (editor.getOverlay().connect?.preview ?? []).map(p => ({ ...p }));
    const routeOf = (editor: EditorSession, id: string) =>
      editor.getGeometry()?.edges.find(e => e.id === id)?.points;
    for (const target of ['point', 'body'] as const) {
      const { store, editor } = await open(doc);
      hover(editor, center(editor, 'a'));
      const to =
        target === 'point'
          ? sidePoint(editor, 'b', 'left')
          : center(editor, 'b');
      drag(editor, sidePoint(editor, 'a', 'right'), to, {
        via: [{ x: to.x - 60, y: to.y + 40 }],
        release: false,
      });
      const live = shown(editor);
      expect(editor.getOverlay().connect?.side).toMatchObject({
        a: { x: box(editor, 'b').x },
      });
      pointer(window, 'pointerup', screen(editor, to));
      const id = store.getState().doc.edges.at(-1)?.id ?? '';
      await drawn(editor, id);
      expect(routeOf(editor, id)).toEqual(live);
    }
    // A point the shape names, low on its left side.
    {
      const PORTED: ShapeDefinition = {
        name: 'custom:ported',
        size: { w: 120, h: 120 },
        outline: (w, h) => `M0,0 H${w} V${h} H0 Z`,
        ports: [{ name: 'in', x: 0, y: 0.8, dir: 'left' }],
      };
      const ported: DiagramDoc = {
        ...doc,
        nodes: doc.nodes.map(n =>
          n.id === 'b' ? { ...n, shape: 'custom:ported', h: undefined } : n
        ),
      };
      const { store, editor } = await open(ported, [PORTED]);
      hover(editor, center(editor, 'b'));
      const port = ports(editor).find(p => p.id === 'b' && p.port === 'in');
      expect(port).toBeDefined();
      hover(editor, center(editor, 'a'));
      const to = { x: port?.x ?? 0, y: port?.y ?? 0 };
      drag(editor, sidePoint(editor, 'a', 'right'), to, {
        via: [{ x: to.x - 60, y: to.y + 40 }],
        release: false,
      });
      const live = shown(editor);
      pointer(window, 'pointerup', screen(editor, to));
      const made = store.getState().doc.edges.at(-1);
      expect(made?.toPort).toBe('in');
      await drawn(editor, made?.id ?? '');
      expect(routeOf(editor, made?.id ?? '')).toEqual(live);
    }
    // Moving the end of an edge to another node.
    const { store, editor } = await open(doc);
    store.select(['ac']);
    runFrames();
    const end = routeOf(editor, 'ac')?.at(-1) as Point;
    const to = sidePoint(editor, 'b', 'left');
    drag(editor, end, to, { via: [{ x: to.x - 60, y: to.y }], release: false });
    const live = shown(editor);
    pointer(window, 'pointerup', screen(editor, to));
    await vi.waitFor(() => expect(store.getState().doc.edges[0]?.to).toBe('b'));
    await vi.waitFor(() => expect(routeOf(editor, 'ac')).toEqual(live));
  });

  it('changes nothing when dropped on empty canvas, on a locked node, or after Escape', async () => {
    const { store, editor } = await open();
    const before = JSON.stringify(store.getState().doc);
    hover(editor, center(editor, 'a'));
    drag(editor, sidePoint(editor, 'a', 'right'), EMPTY);
    hover(editor, center(editor, 'a'));
    drag(editor, sidePoint(editor, 'a', 'right'), center(editor, 'lock'));
    hover(editor, center(editor, 'a'));
    drag(editor, sidePoint(editor, 'a', 'right'), center(editor, 'b'), {
      release: false,
    });
    key('Escape');
    expect(editor.getOverlay().connect?.preview ?? null).toBe(null);
    pointer(window, 'pointerup', screen(editor, center(editor, 'b')));
    expect(JSON.stringify(store.getState().doc)).toBe(before);
    expect(store.getState().canUndo).toBe(false);
  });

  it('draws a loop only when the pointer left the node and came back', async () => {
    const { store, editor } = await open();
    hover(editor, center(editor, 'a'));
    drag(editor, sidePoint(editor, 'a', 'right'), center(editor, 'a'));
    expect(store.getState().doc.edges).toHaveLength(2);
    hover(editor, center(editor, 'a'));
    drag(editor, sidePoint(editor, 'a', 'right'), center(editor, 'a'), {
      via: [{ x: 600, y: 500 }],
    });
    expect(store.getState().doc.edges[2]).toMatchObject({
      from: 'a',
      to: 'a',
      fromPort: 'right',
    });
  });

  it('with the connect tool draws from the body, then goes back to select', async () => {
    const { store, editor } = await open();
    editor.setTool(CONNECT_TOOL);
    drag(editor, center(editor, 'a'), center(editor, 'b'));
    const edge = store.getState().doc.edges[2];
    expect(edge).toEqual({ id: edge?.id, from: 'a', to: 'b' });
    expect(editor.getTool()).toBe('select');
    // Kept on, it draws one after another.
    editor.setTool(CONNECT_MANY_TOOL);
    drag(editor, center(editor, 'b'), center(editor, 'c'));
    drag(editor, center(editor, 'c'), center(editor, 'a'));
    expect(store.getState().doc.edges).toHaveLength(5);
    expect(editor.getTool()).toBe(CONNECT_MANY_TOOL);
    // A press on empty canvas does nothing, and Escape leaves the tool.
    drag(editor, EMPTY, { x: EMPTY.x - 50, y: EMPTY.y });
    expect(store.getState().selection).toHaveLength(1);
    svg.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      })
    );
    expect(editor.getTool()).toBe('select');
  });

  it('shows no points and draws a message where layout owns the picture', async () => {
    const read = fromMermaid(
      'sequenceDiagram\n  Alice->>Bob: Hi\n  Bob-->>Alice: Hello'
    );
    if (read.status !== 'ok') throw new Error('not read');
    const { store, editor } = await open(read.doc);
    hover(editor, center(editor, 'Alice'));
    expect(ports(editor)).toEqual([]);
    editor.setTool(CONNECT_TOOL);
    drag(editor, center(editor, 'Alice'), center(editor, 'Bob'));
    // The sequence diagram's own gesture makes it a message, never a
    // free line.
    const edges = store.getState().doc.edges;
    expect(edges).toHaveLength(3);
    expect(edges.every(e => e.variant === 'message')).toBe(true);
  });
});

describe('drawing a line beside a region', () => {
  it('draws one from a free node to a topic, and none from a topic', async () => {
    const read = fromMermaid('mindmap\n  Root\n    One\n');
    if (read.status !== 'ok') throw new Error('not read');
    const { store, editor } = await open(read.doc);
    const map = editor.getGeometry()?.regions?.[0];
    if (!map) throw new Error('no region');
    store.apply([
      {
        op: 'add',
        node: {
          id: 'free',
          label: 'Free',
          x: Math.round(map.x + map.w + 200),
          y: Math.round(map.y),
          w: 120,
          h: 60,
        },
      },
    ]);
    await vi.waitFor(() => expect(box(editor, 'free')).toBeDefined());
    const topic = store.getState().doc.nodes[1]?.id as string;
    editor.setTool(CONNECT_TOOL);
    drag(editor, center(editor, 'free'), center(editor, topic));
    const made = store.getState().doc.edges.find(e => e.from === 'free');
    expect(made?.to).toBe(topic);
    const count = store.getState().doc.edges.length;
    editor.setTool(CONNECT_TOOL);
    drag(editor, center(editor, topic), center(editor, 'free'));
    expect(store.getState().doc.edges).toHaveLength(count);
  });
});

describe('moving an edge end', () => {
  it('shows a handle at each end of the one selected edge, none when locked', async () => {
    const { store, editor } = await open();
    store.select(['ab']);
    const path = editor.getGeometry()?.edges.find(e => e.id === 'ab');
    expect(editor.getOverlay().connect?.ends).toEqual([
      {
        end: 'from',
        ...path?.points[0],
        setting: 'automatic',
        side: null,
        along: null,
      },
      {
        end: 'to',
        ...path?.points.at(-1),
        setting: 'automatic',
        side: null,
        along: null,
      },
    ]);
    store.select(['fixed']);
    expect(editor.getOverlay().connect).toBe(null);
  });

  it('moves an end to another node as one undo step, and back on a drop on nothing', async () => {
    const { store, editor } = await open();
    const before = JSON.stringify(store.getState().doc);
    store.select(['ab']);
    const end = editor
      .getGeometry()
      ?.edges.find(e => e.id === 'ab')
      ?.points.at(-1);
    if (!end) throw new Error('no end');
    drag(editor, end, EMPTY);
    expect(JSON.stringify(store.getState().doc)).toBe(before);
    drag(editor, end, center(editor, 'c'));
    expect(store.getState().doc.edges[0]).toEqual({
      id: 'ab',
      from: 'a',
      to: 'c',
    });
    store.undo();
    expect(JSON.stringify(store.getState().doc)).toBe(before);
  });

  it('records the point it is dropped on', async () => {
    const { store, editor } = await open();
    store.select(['ab']);
    const start = editor.getGeometry()?.edges.find(e => e.id === 'ab')
      ?.points[0];
    if (!start) throw new Error('no end');
    drag(editor, start, sidePoint(editor, 'c', 'top'));
    expect(store.getState().doc.edges[0]).toEqual({
      id: 'ab',
      from: 'c',
      to: 'b',
      fromPort: 'top',
    });
  });
});

describe('a fixed end', () => {
  const PLACED: DiagramDoc = {
    ...DOC,
    edges: [
      {
        id: 'ab',
        from: 'a',
        to: 'b',
        fromPort: 'bottom',
        fromAt: 0.2,
        toPort: 'left',
        toAt: 0.9,
      },
    ],
  };
  const shapes = shapeRegistry();

  /** Where the end of `ab` at `end` must be, by the rule every drawer
   *  uses, at the box its node is drawn at now. */
  function wanted(
    editor: EditorSession,
    store: DiagramStore,
    end: 'from' | 'to'
  ) {
    const e = store.getState().doc.edges.find(x => x.id === 'ab');
    if (!e) throw new Error('no edge');
    const id = end === 'from' ? e.from : e.to;
    const node = store.getState().doc.nodes.find(n => n.id === id);
    const at = fixedEnd(
      shapes,
      node,
      box(editor, id),
      end === 'from' ? e.fromPort : e.toPort,
      end === 'from' ? e.fromAt : e.toAt
    );
    return at && { x: at.x, y: at.y };
  }

  function ends(editor: EditorSession): [Point, Point] {
    const p = editor.getGeometry()?.edges.find(e => e.id === 'ab')?.points;
    if (!p) throw new Error('no route');
    return [p[0] as Point, p.at(-1) as Point];
  }

  it('stays on its point through a move, its undo and its redo', async () => {
    const { store, editor } = await open(PLACED);
    const check = async () => {
      await vi.waitFor(() =>
        expect(ends(editor)).toEqual([
          wanted(editor, store, 'from'),
          wanted(editor, store, 'to'),
        ])
      );
    };
    await check();
    store.run(moveBy, { ids: ['a'], by: { x: 37, y: 18 } });
    runFrames();
    await check();
    store.undo();
    runFrames();
    await check();
    store.redo();
    runFrames();
    await check();
  });

  it('is carried to its point in a diagram too large to route, through undo', async () => {
    const store = createDiagramStore({ doc: PLACED });
    const editor = createEditor(svg, { store, worker: false, routeLimit: 0 });
    editors.push(editor);
    await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
    runFrames();
    const first = () => ends(editor)[0];
    store.run(moveBy, { ids: ['a'], by: { x: 40, y: 10 } });
    runFrames();
    await vi.waitFor(() =>
      expect(first()).toEqual(wanted(editor, store, 'from'))
    );
    // A new place, and its undo, take the quick way back.
    store.run(patch, { id: 'ab', set: { fromAt: 0.8 } });
    runFrames();
    await vi.waitFor(() =>
      expect(first()).toEqual(wanted(editor, store, 'from'))
    );
    store.undo();
    runFrames();
    await vi.waitFor(() =>
      expect(first()).toEqual(wanted(editor, store, 'from'))
    );
    store.undo();
    runFrames();
    await vi.waitFor(() =>
      expect(first()).toEqual(wanted(editor, store, 'from'))
    );
  });

  it('is where the preview puts it while the other end moves', async () => {
    const { store, editor } = await open(PLACED);
    store.select(['ab']);
    runFrames();
    const end = ends(editor)[1];
    const to = sidePoint(editor, 'c', 'top');
    drag(editor, end, to, {
      via: [{ x: to.x + 40, y: to.y - 60 }],
      release: false,
    });
    const live = (editor.getOverlay().connect?.preview ?? []).map(p => ({
      ...p,
    }));
    expect(live[0]).toEqual(wanted(editor, store, 'from'));
    pointer(window, 'pointerup', screen(editor, to));
    await vi.waitFor(() => expect(store.getState().doc.edges[0]?.to).toBe('c'));
    // The moved end took the side it was dropped on, and no place.
    expect(store.getState().doc.edges[0]).toMatchObject({
      fromAt: 0.2,
      toPort: 'top',
    });
    expect(store.getState().doc.edges[0]?.toAt).toBeUndefined();
    await vi.waitFor(() => expect(ends(editor)[0]).toEqual(live[0]));
  });
});

describe('the rules', () => {
  it('a new edge needs a drop, and a loop needs the pointer to have left', () => {
    expect(newEdgeDrop('a', 'right', null, true)).toEqual({ type: 'none' });
    expect(newEdgeDrop('a', undefined, { id: 'a' }, false)).toEqual({
      type: 'none',
    });
    expect(newEdgeDrop('a', undefined, { id: 'a' }, true)).toEqual({
      type: 'connect',
      from: 'a',
      to: 'a',
    });
    expect(newEdgeDrop('a', 'right', { id: 'b', port: 'left' }, false)).toEqual(
      {
        type: 'connect',
        from: 'a',
        to: 'b',
        fromPort: 'right',
        toPort: 'left',
      }
    );
  });

  it('a moved end needs a drop', () => {
    const edge = { id: 'e', from: 'a', to: 'b' };
    expect(moveEndDrop(edge, 'to', null)).toEqual({ type: 'none' });
    expect(moveEndDrop(edge, 'from', { id: 'c', port: 'top' })).toEqual({
      type: 'reconnect',
      id: 'e',
      end: 'from',
      target: 'c',
      port: 'top',
    });
  });

  it('the preview leaves and arrives square, or is a plain line', () => {
    const line = previewLine(
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 100, y: 50 },
      { x: 0, y: 1 }
    );
    expect(line).toEqual([
      { x: 0, y: 0 },
      { x: 16, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 34 },
      { x: 100, y: 50 },
    ]);
    for (let i = 1; i < line.length; i++) {
      const p = line[i - 1] as Point;
      const q = line[i] as Point;
      expect(p.x === q.x || p.y === q.y).toBe(true);
    }
    expect(
      previewLine({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 9, y: 9 }, null, true)
    ).toEqual([
      { x: 0, y: 0 },
      { x: 9, y: 9 },
    ]);
  });
});

describe('connecting to a backdrop', () => {
  const WITH: DiagramDoc = {
    ...DOC,
    nodes: [
      {
        id: 'sheet',
        label: 'Sheet',
        x: 0,
        y: 500,
        w: 400,
        h: 200,
        backdrop: true,
      },
      ...DOC.nodes,
    ],
  };

  it('a drop on its body joins nothing, and a drop on its point joins it', async () => {
    const { store, editor } = await open(WITH);
    const before = JSON.stringify(store.getState().doc);
    hover(editor, center(editor, 'a'));
    drag(editor, sidePoint(editor, 'a', 'right'), center(editor, 'sheet'));
    expect(JSON.stringify(store.getState().doc)).toBe(before);
    hover(editor, center(editor, 'a'));
    drag(
      editor,
      sidePoint(editor, 'a', 'bottom'),
      sidePoint(editor, 'sheet', 'top')
    );
    expect(store.getState().doc.edges.at(-1)).toMatchObject({
      from: 'a',
      to: 'sheet',
      toPort: 'top',
    });
  });
});
