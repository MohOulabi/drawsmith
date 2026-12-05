// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import type { SnapGuide } from '../../snap';
import type { EditorOptions, EditorSession } from '../session';
import { setUpSessions } from '../test-session';
import { guideList, hostSnapping, shownGuides } from './snapping';

// Which guides a drag shows, and which boxes it may snap to. happy-dom
// lays nothing out, so the canvas is given a size by hand, and animation
// frames are run by the tests.

/* `h` is hidden, `u` is a group that is not drawn, and `f` is collapsed,
   so `k1` and `k2` are folded into its one box. */
const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [
    { id: 'u', frame: false },
    { id: 'f', label: 'Folded', collapsed: true },
  ],
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 60 },
    { id: 'b', label: 'B', x: 300, y: 0, w: 120, h: 60 },
    { id: 'h', label: 'H', x: 700, y: 203, w: 120, h: 60, hidden: true },
    { id: 'm1', label: 'M1', x: 0, y: 400, w: 100, h: 40, group: 'u' },
    { id: 'm2', label: 'M2', x: 260, y: 520, w: 100, h: 40, group: 'u' },
    { id: 'k1', label: 'K1', x: 600, y: 700, w: 120, h: 60, group: 'f' },
    { id: 'k2', label: 'K2', x: 800, y: 800, w: 120, h: 60, group: 'f' },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b', routing: 'straight' }],
};

const sessions = setUpSessions();
const { runFrames, drag } = sessions;

/** A session at 100%, so the reach is six canvas units. */
async function open(
  doc: DiagramDoc = DOC,
  options: Partial<EditorOptions> = {}
): Promise<{ store: DiagramStore; editor: EditorSession }> {
  const opened = await sessions.open(doc, options);
  opened.editor.viewport.set({ x: 0, y: 0, zoom: 1 });
  runFrames();
  return opened;
}

function nodeOf(store: DiagramStore, id: string) {
  const n = store.getState().doc.nodes.find(x => x.id === id);
  if (!n) throw new Error(`no ${id}`);
  return n;
}

function centre(store: DiagramStore, id: string): Point {
  const n = nodeOf(store, id);
  return { x: (n.x ?? 0) + (n.w ?? 0) / 2, y: (n.y ?? 0) + (n.h ?? 0) / 2 };
}

function handleAt(editor: EditorSession, handle: string): Point {
  const m = editor.getOverlay().handles.find(h => h.handle === handle);
  if (!m) throw new Error(`no ${handle} handle`);
  return { x: m.x, y: m.y };
}

/** The handle in the middle of the one selected line's first segment. */
function middleOf(editor: EditorSession): Point {
  const m = editor.getOverlay().bends.find(b => b.middle);
  if (!m) throw new Error('no middle handle');
  return { x: m.x, y: m.y };
}

function lines(editor: EditorSession, axis: 'x' | 'y') {
  return editor
    .getOverlay()
    .guides.filter(g => g.type === 'align' && g.axis === axis)
    .map(g => (g.type === 'align' ? { side: g.side, at: g.at } : null));
}

describe('the guides a move shows', () => {
  it('shows the left edge, the centre and the right edge under a box of the same width', async () => {
    const { store, editor } = await open();
    const c = centre(store, 'b');
    // Three units right of standing under a, well below it.
    drag(editor, c, { x: c.x - 297, y: c.y + 100 }, { release: false });
    expect(nodeOf(store, 'b')).toMatchObject({ x: 0, y: 100 });
    expect(lines(editor, 'x')).toEqual([
      { side: 'start', at: 0 },
      { side: 'center', at: 60 },
      { side: 'end', at: 120 },
    ]);
    expect(lines(editor, 'y')).toEqual([]);
    // Each line runs through every box on it: m1 stands on a's left edge
    // too, further down.
    expect(editor.getOverlay().guides).toMatchObject([
      { from: 0, to: 440, boxes: [{ id: 'a' }, { id: 'm1' }] },
      { from: 0, to: 160, boxes: [{ id: 'a' }] },
      { from: 0, to: 160, boxes: [{ id: 'a' }] },
    ]);
    sessions.pointer(editor, window, 'pointerup', {
      x: c.x - 297,
      y: c.y + 100,
    });
    runFrames();
    expect(editor.getOverlay().guides).toEqual([]);
  });

  it('shows only the lines that hold', async () => {
    const narrow: DiagramDoc = {
      ...DOC,
      nodes: DOC.nodes.map(n => (n.id === 'b' ? { ...n, w: 80 } : n)),
    };
    const { store, editor } = await open(narrow);
    const c = centre(store, 'b');
    drag(editor, c, { x: c.x - 297, y: c.y + 100 }, { release: false });
    expect(nodeOf(store, 'b')).toMatchObject({ x: 0, y: 100 });
    expect(lines(editor, 'x')).toEqual([{ side: 'start', at: 0 }]);
  });

  it('shows nothing on the axis a move held to one axis keeps still', async () => {
    const { store, editor } = await open();
    const c = centre(store, 'b');
    // b stands level with a, so three lines hold down the page all along.
    const to = { x: c.x + 40, y: c.y + 2 };
    drag(editor, c, to, { release: false, init: { shiftKey: true } });
    expect(nodeOf(store, 'b')).toMatchObject({ x: 340, y: 0 });
    expect(editor.getOverlay().guides).toEqual([]);
    sessions.pointer(editor, window, 'pointerup', to, { shiftKey: true });
    runFrames();
    store.undo();
    runFrames();
    // Free to move both ways, the same drag snaps level and shows them.
    drag(editor, c, to, { release: false });
    expect(nodeOf(store, 'b')).toMatchObject({ x: 340, y: 0 });
    expect(lines(editor, 'y').map(l => l?.side)).toEqual([
      'start',
      'center',
      'end',
    ]);
  });
});

describe('the guides a bend shows', () => {
  it('shows nothing on the axis a sliding segment cannot move along', async () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 60 },
        { id: 'b', label: 'B', x: 300, y: 240, w: 120, h: 60 },
        // Its top is level with where the line leaves a.
        { id: 'c', label: 'C', x: 600, y: 30, w: 120, h: 60 },
        { id: 'd', label: 'D', x: 250, y: 500, w: 120, h: 60 },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    };
    const { store, editor } = await open(doc);
    store.select(['ab']);
    const route = editor.getGeometry()?.edges.find(e => e.id === 'ab')?.points;
    const m = editor.getOverlay().bends.find(b => {
      if (!b.middle) return false;
      const p = route?.[b.index] as Point;
      const q = route?.[b.index + 1] as Point;
      return p.x === q.x;
    });
    if (!route || !m) throw new Error('no upright segment');
    const top = Math.min(
      (route[m.index] as Point).y,
      (route[m.index + 1] as Point).y
    );
    expect(top).toBe(30);
    // Three units short of d's left edge.
    drag(editor, m, { x: 247, y: m.y }, { release: false });
    const shown = editor.getOverlay().guides;
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every(g => g.axis === 'x')).toBe(true);
    expect(shown[0]).toMatchObject({ type: 'align', at: 250 });
  });

  it('shows one line for a bend on the edge of a box', async () => {
    const { store, editor } = await open();
    store.select(['ab']);
    const m = middleOf(editor);
    // Three units left of m2's left edge, level with nothing.
    drag(editor, m, { x: 257, y: 300 }, { release: false });
    expect(lines(editor, 'x')).toEqual([{ side: 'start', at: 260 }]);
    expect(lines(editor, 'y')).toEqual([]);
  });
});

describe('what a drag may snap to', () => {
  /* The middle of each box that is not drawn, down the page: the hidden
     node, the group that is not drawn, a node folded into its frame. */
  const MIDDLES = [
    ['a hidden node', 233],
    ['a group that is not drawn', 480],
    ['a node folded into a collapsed frame', 730],
  ] as const;

  for (const [name, y] of MIDDLES)
    it(`never moves a node into line with ${name}`, async () => {
      const { store, editor } = await open();
      const c = centre(store, 'b');
      drag(editor, c, { x: c.x, y: y + 3 }, { release: false });
      expect(nodeOf(store, 'b').y).toBe(y + 3 - 30);
      expect(lines(editor, 'y')).toEqual([]);
    });

  /* The left edge of each box that is not drawn and shares it with no
     box that is. */
  const LEFTS = [
    ['a hidden node', 700],
    ['a node folded into a collapsed frame', 600],
  ] as const;

  for (const [name, x] of LEFTS)
    it(`never resizes a node to the edge of ${name}`, async () => {
      const { store, editor } = await open();
      store.select(['b']);
      const e = handleAt(editor, 'e');
      drag(editor, e, { x: e.x + x - 3 - 420, y: e.y }, { release: false });
      expect(nodeOf(store, 'b')).toMatchObject({ x: 300, w: x - 3 - 300 });
      expect(editor.getOverlay().guides).toEqual([]);
    });

  const POINTS = [
    ['a hidden node', { x: 697, y: 150 }],
    ['a group that is not drawn', { x: 183, y: 300 }],
    ['a node folded into a collapsed frame', { x: 597, y: 650 }],
  ] as const;

  for (const [name, at] of POINTS)
    it(`never bends a line into line with ${name}`, async () => {
      const { store, editor } = await open();
      store.select(['ab']);
      drag(editor, middleOf(editor), at);
      expect(store.getState().doc.edges[0]?.waypoints).toEqual([at]);
    });
});

describe('what a host chooses about snapping', () => {
  /* Two boxes well apart on a grid of 20, as the grid's own tests have. */
  const GRIDDED: DiagramDoc = {
    version: 1,
    kind: 'flowchart',
    meta: { editor: { grid: 'dots', gridSize: 20 } },
    nodes: [
      { id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 40 },
      { id: 'b', label: 'B', x: 500, y: 100, w: 100, h: 40 },
    ],
    edges: [],
  };

  /** Drags b three units off level with a, and holds it. */
  function nearLevel(store: DiagramStore, editor: EditorSession): Point {
    const c = centre(store, 'b');
    const to = { x: c.x + 40, y: c.y + 3 };
    drag(editor, c, to, { release: false });
    return to;
  }

  it('snaps as before when nothing is chosen', async () => {
    const { store, editor } = await open();
    nearLevel(store, editor);
    expect(nodeOf(store, 'b')).toMatchObject({ x: 340, y: 0 });
    expect(editor.getOverlay().guides).toHaveLength(3);
  });

  it('turns everything off with false, as the held key does', async () => {
    const held = await open();
    const c = centre(held.store, 'b');
    const to = { x: c.x + 40, y: c.y + 3 };
    drag(held.editor, c, to, { release: false, mod: true });
    const withKey = nodeOf(held.store, 'b');
    const off = await open(DOC, { snapping: false });
    nearLevel(off.store, off.editor);
    expect(nodeOf(off.store, 'b')).toEqual(withKey);
    expect(nodeOf(off.store, 'b')).toMatchObject({ x: 340, y: 3 });
    expect(off.editor.getOverlay().guides).toEqual([]);
  });

  it('turns the grid off with false too, for a move, a resize and a new shape', async () => {
    const { store, editor } = await open(GRIDDED, { snapping: false });
    const c = centre(store, 'a');
    drag(editor, c, { x: c.x + 243, y: c.y + 157 });
    expect(nodeOf(store, 'a')).toMatchObject({ x: 243, y: 157 });
    store.select(['a']);
    const se = handleAt(editor, 'se');
    drag(editor, se, { x: se.x + 57, y: se.y + 23 });
    expect(nodeOf(store, 'a')).toMatchObject({ w: 157, h: 63 });
    editor.place.arm({ shape: 'rect', label: 'N', w: 80, h: 40 });
    const p = { x: 705, y: 503 };
    sessions.pointer(editor, sessions.svg(), 'pointermove', p);
    runFrames();
    sessions.pointer(editor, sessions.svg(), 'pointerdown', p);
    sessions.pointer(editor, window, 'pointerup', p);
    runFrames();
    expect(store.getState().doc.nodes.find(n => n.label === 'N')).toMatchObject(
      { x: 665, y: 483 }
    );
  });

  it('keeps the grid alone when both kinds are off', async () => {
    const { store, editor } = await open(GRIDDED, {
      snapping: { align: false, spacing: false },
    });
    const c = centre(store, 'a');
    // Two units from b's left edge, which is not snapped to; the grid is.
    drag(editor, c, { x: c.x + 502, y: c.y + 103 });
    expect(nodeOf(store, 'a')).toMatchObject({ x: 500, y: 100 });
    const again = await open(GRIDDED, {
      snapping: { align: false, spacing: false },
    });
    drag(again.editor, c, { x: c.x + 222, y: c.y + 303 }, { release: false });
    expect(nodeOf(again.store, 'a')).toMatchObject({ x: 220, y: 300 });
    expect(again.editor.getOverlay().guides).toEqual([]);
  });

  it('turns lining up off on its own', async () => {
    const { store, editor } = await open(DOC, { snapping: { align: false } });
    nearLevel(store, editor);
    expect(nodeOf(store, 'b')).toMatchObject({ x: 340, y: 3 });
    expect(editor.getOverlay().guides).toEqual([]);
  });

  it('reaches as far as the host says, in screen pixels', async () => {
    const short = await open(DOC, { snapping: { distance: 2 } });
    nearLevel(short.store, short.editor);
    expect(nodeOf(short.store, 'b').y).toBe(3);
    const long = await open(DOC, { snapping: { distance: 20 } });
    const c = centre(long.store, 'b');
    drag(long.editor, c, { x: c.x + 40, y: c.y + 18 }, { release: false });
    expect(nodeOf(long.store, 'b').y).toBe(0);
  });

  it('keeps a reach a host gives within reason', () => {
    expect(hostSnapping(undefined)).toEqual({
      off: false,
      distance: 6,
      align: true,
      spacing: true,
      sameSize: true,
    });
    expect(hostSnapping({})).toEqual(hostSnapping(undefined));
    expect(hostSnapping(false)).toEqual({ off: true });
    expect(hostSnapping({ distance: 0 }).distance).toBe(1);
    expect(hostSnapping({ distance: -40 }).distance).toBe(1);
    expect(hostSnapping({ distance: 1e9 }).distance).toBe(32);
    expect(hostSnapping({ distance: Number.NaN }).distance).toBe(6);
    expect(hostSnapping({ distance: 12, spacing: false })).toMatchObject({
      distance: 12,
      align: true,
      spacing: false,
    });
  });

  it('takes another choice while a drag runs, from the next pointer move', async () => {
    const { store, editor } = await open();
    const to = nearLevel(store, editor);
    expect(nodeOf(store, 'b').y).toBe(0);
    editor.setSnapping(false);
    sessions.pointer(editor, window, 'pointermove', { x: to.x + 1, y: to.y });
    runFrames();
    expect(nodeOf(store, 'b')).toMatchObject({ x: 341, y: 3 });
    expect(editor.getOverlay().guides).toEqual([]);
    editor.setSnapping({ distance: 4 });
    sessions.pointer(editor, window, 'pointermove', to);
    runFrames();
    expect(nodeOf(store, 'b')).toMatchObject({ x: 340, y: 0 });
    expect(editor.getOverlay().guides).toHaveLength(3);
    editor.setSnapping({ distance: 2 });
    sessions.pointer(editor, window, 'pointermove', { x: to.x + 1, y: to.y });
    runFrames();
    expect(nodeOf(store, 'b').y).toBe(3);
    editor.setSnapping(undefined);
    sessions.pointer(editor, window, 'pointermove', to);
    runFrames();
    expect(nodeOf(store, 'b').y).toBe(0);
  });

  it('reaches a shape being placed, whose snapping is kept between moves', async () => {
    const { store, editor } = await open();
    editor.place.arm({ shape: 'rect', label: 'N', w: 120, h: 60 });
    // Three units right of standing under a.
    const p = { x: 63, y: 240 };
    const svg = sessions.svg();
    sessions.pointer(editor, svg, 'pointermove', p);
    runFrames();
    expect(editor.getOverlay().ghost?.box).toMatchObject({ x: 0 });
    expect(editor.getOverlay().guides).toHaveLength(3);
    editor.setSnapping(false);
    sessions.pointer(editor, svg, 'pointermove', { x: p.x, y: p.y + 1 });
    runFrames();
    expect(editor.getOverlay().ghost?.box).toMatchObject({ x: 3 });
    expect(editor.getOverlay().guides).toEqual([]);
    editor.setSnapping({});
    sessions.pointer(editor, svg, 'pointermove', p);
    runFrames();
    expect(editor.getOverlay().ghost?.box).toMatchObject({ x: 0 });
    sessions.pointer(editor, svg, 'pointerdown', p);
    sessions.pointer(editor, window, 'pointerup', p);
    runFrames();
    expect(store.getState().doc.nodes.find(n => n.label === 'N')).toMatchObject(
      { x: 0, y: 210 }
    );
  });
});

describe("taking a neighbour's size while resizing", () => {
  /* `top` is above `r`, in its column, and `side` beside it, in its row;
     neither shares an edge with it. */
  const SIZES: DiagramDoc = {
    version: 1,
    kind: 'flowchart',
    nodes: [
      { id: 'top', label: 'Top', x: 0, y: 0, w: 140, h: 60 },
      { id: 'r', label: 'R', x: 20, y: 200, w: 100, h: 60 },
      { id: 'side', label: 'S', x: 400, y: 190, w: 60, h: 90 },
    ],
    edges: [],
  };

  function withNode(id: string, node: Partial<DiagramDoc['nodes'][number]>) {
    return {
      ...SIZES,
      nodes: SIZES.nodes.map(n => (n.id === id ? { ...n, ...node } : n)),
    };
  }

  function sizes(editor: EditorSession) {
    return editor.getOverlay().guides.filter(g => g.type === 'size');
  }

  it('takes the width of the box above, and marks both', async () => {
    const { store, editor } = await open(SIZES);
    store.select(['r']);
    const e = handleAt(editor, 'e');
    // Three short of top's width.
    const to = { x: e.x + 37, y: e.y };
    drag(editor, e, to, { release: false });
    expect(nodeOf(store, 'r')).toMatchObject({ x: 20, w: 140 });
    expect(editor.getOverlay().guides).toEqual([
      {
        type: 'size',
        axis: 'x',
        size: 140,
        boxes: [
          { id: null, start: 20, end: 160, at: 260 },
          { id: 'top', start: 0, end: 140, at: 60 },
        ],
      },
    ]);
    sessions.pointer(editor, window, 'pointerup', to);
    runFrames();
    expect(editor.getOverlay().guides).toEqual([]);
    expect(nodeOf(store, 'r').w).toBe(140);
  });

  it('takes the height of the box beside it', async () => {
    const { store, editor } = await open(SIZES);
    store.select(['r']);
    const h = handleAt(editor, 's');
    drag(editor, h, { x: h.x, y: h.y + 27 }, { release: false });
    expect(nodeOf(store, 'r')).toMatchObject({ y: 200, h: 90 });
    expect(sizes(editor)).toMatchObject([
      {
        axis: 'y',
        size: 90,
        boxes: [
          { id: null, start: 200, end: 290, at: 120 },
          { id: 'side', start: 190, end: 280, at: 460 },
        ],
      },
    ]);
  });

  it('does not while Cmd or Ctrl is held', async () => {
    const { store, editor } = await open(SIZES);
    store.select(['r']);
    const e = handleAt(editor, 'e');
    drag(editor, e, { x: e.x + 37, y: e.y }, { release: false, mod: true });
    expect(nodeOf(store, 'r').w).toBe(137);
    expect(editor.getOverlay().guides).toEqual([]);
  });

  it('does not when the host turned it off, with lines still on', async () => {
    const { store, editor } = await open(SIZES, {
      snapping: { sameSize: false },
    });
    store.select(['r']);
    const e = handleAt(editor, 'e');
    drag(editor, e, { x: e.x + 37, y: e.y }, { release: false });
    expect(nodeOf(store, 'r').w).toBe(137);
    expect(editor.getOverlay().guides).toEqual([]);
    sessions.pointer(editor, window, 'pointerup', { x: e.x + 37, y: e.y });
    runFrames();
    // Its right edge still stops on side's left edge.
    const again = handleAt(editor, 'e');
    drag(editor, again, { x: again.x + 240, y: again.y }, { release: false });
    expect(nodeOf(store, 'r')).toMatchObject({ x: 20, w: 380 });
    expect(editor.getOverlay().guides).toMatchObject([{ type: 'align' }]);
  });

  it('places the marker by the box as applied, when narrowing wraps the text', async () => {
    const doc = withNode('r', {
      label: 'A label long enough to wrap onto more lines once it is narrow',
      w: 300,
      h: undefined,
    });
    const { store, editor } = await open(doc);
    const before = editor.getGeometry()?.nodes.find(n => n.id === 'r');
    if (!before) throw new Error('no r');
    store.select(['r']);
    const e = handleAt(editor, 'e');
    // Down to three wider than top.
    drag(editor, e, { x: e.x - 157, y: e.y }, { release: false });
    const now = editor.getGeometry()?.nodes.find(n => n.id === 'r');
    if (!now) throw new Error('no r');
    expect(now.w).toBe(140);
    expect(now.h).toBeGreaterThan(before.h);
    expect(sizes(editor)[0]?.boxes[0]).toEqual({
      id: null,
      start: 20,
      end: 160,
      at: now.y + now.h,
    });
  });

  it('shows nothing when the least size keeps the box from the size', async () => {
    // top is narrower than the label of r lets r be.
    const doc: DiagramDoc = {
      ...SIZES,
      nodes: [
        { id: 'top', label: '', x: 20, y: 0, w: 10, h: 60 },
        { id: 'r', label: 'Wide enough', x: 20, y: 200, w: 100, h: 60 },
      ],
    };
    const least = await open(doc);
    least.store.select(['r']);
    const far = handleAt(least.editor, 'e');
    drag(least.editor, far, { x: far.x - 500, y: far.y }, { mod: true });
    const min = nodeOf(least.store, 'r').w ?? 0;
    expect(min).toBeGreaterThan(13);
    const { store, editor } = await open(doc);
    store.select(['r']);
    const e = handleAt(editor, 'e');
    // Asked for three wider than top: the snap takes top's width, and the
    // label does not let the box have it.
    drag(editor, e, { x: e.x - 87, y: e.y }, { release: false });
    expect(nodeOf(store, 'r').w).toBe(min);
    expect(editor.getOverlay().guides).toEqual([]);
  });

  it('claims a size only as the whole units applied have it', async () => {
    const { store, editor } = await open(withNode('top', { w: 140.4 }));
    // The first picture draws top in whole units; once something has been
    // dragged it is drawn as written, a fraction wide.
    const sc = centre(store, 'side');
    drag(editor, sc, { x: sc.x + 50, y: sc.y + 300 });
    expect(editor.getGeometry()?.nodes[0]).toMatchObject({ w: 140.4 });
    store.select(['r']);
    const e = handleAt(editor, 'e');
    drag(editor, e, { x: e.x + 37, y: e.y }, { release: false });
    // The snap asks for 140.4; the node is 140 wide, and so is its marker.
    expect(nodeOf(store, 'r')).toMatchObject({ x: 20, w: 140 });
    expect(sizes(editor)).toMatchObject([
      {
        size: 140.4,
        boxes: [
          { id: null, start: 20, end: 160, at: 260 },
          { id: 'top', start: 0, end: 140.4 },
        ],
      },
    ]);
  });

  it('takes no size for several boxes resized together', async () => {
    // Above the pair and 140 wide, its edges nowhere near theirs.
    const doc: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'top', label: 'Top', x: -20, y: 0, w: 140, h: 60 },
        { id: 'a', label: 'A', x: 0, y: 300, w: 50, h: 40 },
        { id: 'b', label: 'B', x: 60, y: 300, w: 50, h: 40 },
      ],
      edges: [],
    };
    const { store, editor } = await open(doc);
    store.select(['a', 'b']);
    const e = handleAt(editor, 'e');
    drag(editor, e, { x: e.x + 27, y: e.y }, { release: false });
    const box = editor.getOverlay().resizeBox;
    expect((box?.x ?? 0) + (box?.w ?? 0)).toBe(137);
    expect(editor.getOverlay().guides).toEqual([]);
    sessions.pointer(editor, window, 'pointerup', { x: e.x + 27, y: e.y });
    runFrames();
    // One box of that width in the same place does take it.
    const one = await open({
      ...doc,
      nodes: [
        doc.nodes[0],
        { id: 'a', label: 'A', x: 0, y: 300, w: 110, h: 40 },
      ],
    } as DiagramDoc);
    one.store.select(['a']);
    const e1 = handleAt(one.editor, 'e');
    drag(one.editor, e1, { x: e1.x + 27, y: e1.y }, { release: false });
    expect(nodeOf(one.store, 'a').w).toBe(140);
    expect(sizes(one.editor)).toHaveLength(1);
  });
});

describe('choosing the guides to show', () => {
  const line = (axis: 'x' | 'y', at: number): SnapGuide => ({
    type: 'align',
    axis,
    at,
    from: 0,
    to: 10,
    side: 'start',
    boxes: [{ id: 'a', side: 'start' }],
  });
  const gap = (axis: 'x' | 'y'): SnapGuide => ({
    type: 'gap',
    axis,
    size: 20,
    gaps: [{ before: 'a', after: null, start: 0, end: 20, at: 5 }],
  });
  const all = [line('x', 1), line('x', 2), gap('x'), line('y', 3), gap('y')];

  it('keeps every guide of an axis that lining up or a gap decided', () => {
    expect(shownGuides(all, { x: 'align', y: 'spacing' })).toEqual(all);
    expect(shownGuides(all, { x: 'spacing', y: 'align' })).toEqual(all);
  });

  it('keeps none of an axis nothing decided, or the grid did', () => {
    expect(shownGuides(all, { x: null, y: 'align' })).toEqual(all.slice(3));
    expect(shownGuides(all, { x: 'align', y: 'grid' })).toEqual(
      all.slice(0, 3)
    );
    expect(shownGuides(all, { x: 'grid', y: null })).toEqual([]);
  });

  it('keeps the list it showed until the guides change', () => {
    const list = guideList();
    expect(list.shown).toEqual([]);
    const first = [line('x', 1)];
    expect(list.show(first)).toBe(true);
    expect(list.shown).toBe(first);
    // The same guides found again, in a new array.
    expect(list.show([line('x', 1)])).toBe(false);
    expect(list.shown).toBe(first);
    expect(list.show([line('x', 2)])).toBe(true);
    expect(list.show([])).toBe(true);
    expect(list.show([])).toBe(false);
    expect(list.shown).toEqual([]);
  });
});
