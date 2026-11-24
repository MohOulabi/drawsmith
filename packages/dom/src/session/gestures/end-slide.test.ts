// @vitest-environment happy-dom
import type { DiagramDoc, DiagramEdge, Point, Rect } from '@drawsmith/core';
import { describe, expect, it, vi } from 'vitest';
import { endSetting } from '../ends';
import type { EditorSession } from '../session';
import { setUpSessions } from '../test-session';

const { open, drag, pointer, runFrames, svg } = setUpSessions();

/** Two nodes side by side, the second a little lower, joined by a line
 *  whose ends the router places. */
const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 80 },
    { id: 'b', label: 'B', x: 400, y: 20, w: 120, h: 80 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

function box(editor: EditorSession, id: string): Rect {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return b;
}

function ends(editor: EditorSession, id: string): [Point, Point] {
  const p = editor.getGeometry()?.edges.find(e => e.id === id)?.points;
  if (!p || p.length < 2) throw new Error(`no route for ${id}`);
  return [p[0] as Point, p.at(-1) as Point];
}

function edge(doc: DiagramDoc, id: string): DiagramEdge {
  const e = doc.edges.find(x => x.id === id);
  if (!e) throw new Error(`no edge ${id}`);
  return e;
}

/** A point on the right side of `b`, `t` of the way down it. */
function onRight(b: Rect, t: number): Point {
  return { x: b.x + b.w, y: b.y + t * b.h };
}

describe('sliding an end along its side', () => {
  it('sets the side and the place as one undo step', async () => {
    const { store, editor } = await open(DOC);
    store.select(['ab']);
    const [from] = ends(editor, 'ab');
    const a = box(editor, 'a');
    drag(editor, from, onRight(a, 0.2));
    const e = edge(store.getState().doc, 'ab');
    expect(e.fromPort).toBe('right');
    expect(e.fromAt).toBeCloseTo(0.2, 3);
    expect(store.getState().history.undo[0]?.name.command).toBe('reconnect');
    store.undo();
    expect(edge(store.getState().doc, 'ab')).toEqual({
      id: 'ab',
      from: 'a',
      to: 'b',
    });
  });

  it('shows the ticks and the end where the drop puts it while sliding', async () => {
    const { store, editor } = await open(DOC);
    store.select(['ab']);
    const [from] = ends(editor, 'ab');
    const a = box(editor, 'a');
    const to = onRight(a, 0.2);
    pointer(editor, svg(), 'pointerdown', from);
    pointer(editor, window, 'pointermove', to);
    runFrames();
    const c = editor.getOverlay().connect;
    expect(c?.slide?.side).toBe('right');
    // The middle, and where the line runs straight to the other end.
    expect(c?.slide?.ticks.length).toBe(2);
    expect(c?.ends).toEqual([
      expect.objectContaining({
        end: 'from',
        setting: 'fixed',
        side: 'right',
        x: a.x + a.w,
      }),
    ]);
    expect(c?.ends[0]?.y).toBeCloseTo(to.y, 1);
    pointer(editor, window, 'pointerup', to);
    runFrames();
  });

  it('onto another side of the same node', async () => {
    const { store, editor } = await open(DOC);
    store.select(['ab']);
    const [from] = ends(editor, 'ab');
    const a = box(editor, 'a');
    drag(editor, from, { x: a.x + 0.3 * a.w, y: a.y + a.h });
    const e = edge(store.getState().doc, 'ab');
    expect(e.fromPort).toBe('bottom');
    expect(e.fromAt).toBeCloseTo(0.3, 3);
  });

  it('a drop on the middle mark gives the place back and keeps the side', async () => {
    const doc: DiagramDoc = {
      ...DOC,
      edges: [{ id: 'ab', from: 'a', to: 'b', fromPort: 'right', fromAt: 0.2 }],
    };
    const { store, editor } = await open(doc);
    store.select(['ab']);
    const [from] = ends(editor, 'ab');
    const a = box(editor, 'a');
    // Near the middle, within the snap's reach.
    drag(editor, from, { x: a.x + a.w, y: a.y + a.h / 2 + 4 });
    const e = edge(store.getState().doc, 'ab');
    expect(e.fromPort).toBe('right');
    expect(e.fromAt).toBeUndefined();
  });

  it('snaps to the place that makes the line straight', async () => {
    const doc: DiagramDoc = {
      ...DOC,
      edges: [{ id: 'ab', from: 'a', to: 'b', toPort: 'left', toAt: 0.1 }],
    };
    const { store, editor } = await open(doc);
    store.select(['ab']);
    const [from, to] = ends(editor, 'ab');
    const a = box(editor, 'a');
    // Just off the straight place, within reach.
    drag(editor, from, { x: a.x + a.w, y: to.y + 5 });
    const e = edge(store.getState().doc, 'ab');
    expect(e.fromPort).toBe('right');
    expect(a.y + (e.fromAt ?? 0) * a.h).toBeCloseTo(to.y, 1);
    const [now] = ends(editor, 'ab');
    expect(now.y).toBeCloseTo(to.y, 1);
  });

  it('with Cmd or Ctrl held snaps to no mark', async () => {
    const { store, editor } = await open(DOC);
    store.select(['ab']);
    const [from] = ends(editor, 'ab');
    const a = box(editor, 'a');
    const at = { x: a.x + a.w, y: a.y + a.h / 2 + 4 };
    drag(editor, from, at, { mod: true });
    const e = edge(store.getState().doc, 'ab');
    expect(e.fromPort).toBe('right');
    expect(a.y + (e.fromAt ?? 0) * a.h).toBeCloseTo(at.y, 1);
  });

  it('does not slide along a locked node, a frame, or a loop', async () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 80, locked: true },
        { id: 'b', label: 'B', x: 400, y: 20, w: 120, h: 80 },
        { id: 'c', label: 'C', x: 400, y: 300, w: 120, h: 80, group: 'f' },
      ],
      groups: [{ id: 'f', label: 'F' }],
      edges: [
        { id: 'ab', from: 'a', to: 'b' },
        { id: 'bf', from: 'b', to: 'f' },
        { id: 'bb', from: 'b', to: 'b' },
      ],
    };
    const { store, editor } = await open(doc);
    const before = JSON.stringify(store.getState().doc);
    // On a locked node: nothing moves.
    store.select(['ab']);
    const a = box(editor, 'a');
    drag(editor, ends(editor, 'ab')[0], onRight(a, 0.2));
    expect(JSON.stringify(store.getState().doc)).toBe(before);
    // On a frame: no side to slide along.
    store.select(['bf']);
    const frame = editor.getGeometry()?.groups.find(g => g.id === 'f');
    if (!frame) throw new Error('no frame');
    const [, fEnd] = ends(editor, 'bf');
    drag(editor, fEnd, { x: frame.x + 10, y: frame.y });
    expect(edge(store.getState().doc, 'bf').toPort).toBeUndefined();
    expect(edge(store.getState().doc, 'bf').toAt).toBeUndefined();
    // A loop: its end moves as any end does, and takes no place.
    store.select(['bb']);
    const b = box(editor, 'b');
    const [loopFrom] = ends(editor, 'bb');
    drag(editor, loopFrom, { x: b.x + 0.2 * b.w, y: b.y + b.h });
    expect(edge(store.getState().doc, 'bb').fromAt).toBeUndefined();
  });
});

describe('how an end is held', () => {
  it('is shown on each end handle', async () => {
    const doc: DiagramDoc = {
      ...DOC,
      edges: [
        { id: 'ab', from: 'a', to: 'b', fromPort: 'right' },
        { id: 'ba', from: 'b', to: 'a', fromPort: 'left', fromAt: 0.8 },
      ],
    };
    const { store, editor } = await open(doc);
    store.select(['ab']);
    expect(editor.getOverlay().connect?.ends).toEqual([
      expect.objectContaining({ end: 'from', setting: 'side', side: 'right' }),
      expect.objectContaining({ end: 'to', setting: 'automatic', side: null }),
    ]);
    store.select(['ba']);
    expect(editor.getOverlay().connect?.ends[0]).toEqual(
      expect.objectContaining({ setting: 'fixed', side: 'left' })
    );
  });

  it('reads the same for a place set by sliding a segment', () => {
    const e: DiagramEdge = { id: 'e', from: 'a', to: 'b' };
    expect(endSetting(e, 'from')).toBe('automatic');
    expect(endSetting({ ...e, fromPort: 'top' }, 'from')).toBe('side');
    expect(endSetting({ ...e, fromPort: 'top', fromAt: 0.3 }, 'from')).toBe(
      'fixed'
    );
    expect(endSetting({ ...e, toPort: 'out' }, 'to')).toBe('fixed');
    // A place with no side is not read.
    expect(endSetting({ ...e, fromAt: 0.3 }, 'from')).toBe('automatic');
  });
});

describe('the words near the pointer', () => {
  it('name an end and its way back, and go when a press starts', async () => {
    const doc: DiagramDoc = {
      ...DOC,
      edges: [{ id: 'ab', from: 'a', to: 'b', fromPort: 'right', fromAt: 0.3 }],
    };
    const { store, editor } = await open(doc);
    store.select(['ab']);
    runFrames();
    const [from, to] = ends(editor, 'ab');
    pointer(editor, svg(), 'pointermove', from, { buttons: 0 });
    runFrames();
    expect(editor.getOverlay().hint).toEqual(
      expect.objectContaining({
        text: 'Fixed at 30% of the right side',
        back: 'drag to the middle mark to give the place back',
      })
    );
    pointer(editor, svg(), 'pointermove', to, { buttons: 0 });
    runFrames();
    expect(editor.getOverlay().hint).toEqual(
      expect.objectContaining({ text: 'Automatic', back: null })
    );
    pointer(editor, svg(), 'pointerdown', to);
    runFrames();
    expect(editor.getOverlay().hint).toBe(null);
    pointer(editor, window, 'pointerup', to);
    runFrames();
  });

  it('count the bends a person set, and say nothing over the router’s own', async () => {
    const doc: DiagramDoc = {
      ...DOC,
      edges: [
        {
          id: 'ab',
          from: 'a',
          to: 'b',
          waypoints: [
            { x: 200, y: 40 },
            { x: 200, y: 200 },
            { x: 300, y: 200 },
          ],
        },
      ],
    };
    const { store, editor } = await open(doc);
    store.select(['ab']);
    runFrames();
    const bends = editor.getOverlay().bends.filter(b => !b.middle);
    const set = bends.find(b => b.set);
    if (!set) throw new Error('no bend set by hand');
    pointer(editor, svg(), 'pointermove', set, { buttons: 0 });
    runFrames();
    expect(editor.getOverlay().hint?.text).toBe('3 bends set by hand');
    pointer(editor, svg(), 'pointerleave', set, { buttons: 0 });
    runFrames();
    expect(editor.getOverlay().hint).toBe(null);
  });
});

describe('above the route limit', () => {
  it('still slides, and the carried line ends at the place', async () => {
    const nodes: DiagramDoc['nodes'] = [
      { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 80 },
      { id: 'b', label: 'B', x: 400, y: 20, w: 120, h: 80 },
    ];
    const edges: DiagramDoc['edges'] = [{ id: 'ab', from: 'a', to: 'b' }];
    for (let i = 0; i < 40; i++)
      nodes.push({
        id: `n${i}`,
        label: '',
        x: 800 + (i % 8) * 60,
        y: Math.floor(i / 8) * 60,
        w: 30,
        h: 30,
      });
    for (let i = 0; i < 310; i++)
      edges.push({
        id: `e${i}`,
        from: `n${i % 40}`,
        to: `n${(i * 7 + 1) % 40}`,
      });
    const { store, editor } = await open({
      version: 1,
      kind: 'flowchart',
      nodes,
      edges,
    });
    store.select(['ab']);
    const [from] = ends(editor, 'ab');
    const a = box(editor, 'a');
    const to = onRight(a, 0.25);
    pointer(editor, svg(), 'pointerdown', from);
    pointer(editor, window, 'pointermove', to);
    runFrames();
    const preview = editor.getOverlay().connect?.preview;
    expect(preview?.[0]?.x).toBeCloseTo(a.x + a.w, 1);
    expect(preview?.[0]?.y).toBeCloseTo(to.y, 1);
    pointer(editor, window, 'pointerup', to);
    runFrames();
    expect(edge(store.getState().doc, 'ab').fromAt).toBeCloseTo(0.25, 3);
    await vi.waitFor(() => {
      runFrames();
      const [now] = ends(editor, 'ab');
      expect(now.y).toBeCloseTo(to.y, 1);
    });
  });
});

describe('a press that hardly moves', () => {
  it('leaves an automatic end automatic', async () => {
    const { store, editor } = await open(DOC);
    store.select(['ab']);
    const [from] = ends(editor, 'ab');
    const before = JSON.stringify(store.getState().doc);
    drag(editor, from, { x: from.x, y: from.y + 2 });
    expect(JSON.stringify(store.getState().doc)).toBe(before);
  });
});

/** A diamond wider than tall and a circle, each joined to a box on its
 *  right by a line whose ends the router places. */
const SHAPED: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'd', label: 'D', shape: 'diamond', x: 0, y: 0, w: 200, h: 100 },
    { id: 'c', label: 'C', shape: 'circle', x: 0, y: 300, w: 100, h: 100 },
    { id: 'b', label: 'B', x: 500, y: 150, w: 120, h: 80 },
  ],
  edges: [
    { id: 'db', from: 'd', to: 'b' },
    { id: 'cb', from: 'c', to: 'b' },
  ],
};

/** Presses the `from` handle of `id`, moves through `path` a frame at a
 *  time, and gives what the overlay showed at each point. */
function slideThrough(
  editor: EditorSession,
  id: string,
  path: readonly Point[]
): { handle: Point | undefined; side: string | undefined }[] {
  const [from] = ends(editor, id);
  pointer(editor, svg(), 'pointerdown', from);
  const seen: { handle: Point | undefined; side: string | undefined }[] = [];
  for (const p of path) {
    pointer(editor, window, 'pointermove', p);
    runFrames();
    const c = editor.getOverlay().connect;
    const h = c?.ends[0];
    seen.push({
      handle: h ? { x: h.x, y: h.y } : undefined,
      side: c?.slide?.side,
    });
  }
  return seen;
}

describe('sliding along an outline that is not a box', () => {
  it('follows each slanted edge of a diamond, its place changing smoothly, and the drop holds', async () => {
    const { store, editor } = await open(SHAPED);
    store.select(['db']);
    const before = JSON.stringify(store.getState().doc);
    // Along the upper right edge, from the right tip towards the top one,
    // a little outside it: y = (x - 100) / 2 on the edge.
    const path: Point[] = [];
    for (let x = 190; x >= 130; x -= 6)
      path.push({ x: x + 2, y: (x - 100) / 2 - 4 });
    const seen = slideThrough(editor, 'db', path);
    let last = Number.POSITIVE_INFINITY;
    for (const s of seen) {
      expect(s.side).toBe('top');
      const h = s.handle as Point;
      // On the outline, not on the box.
      expect(Math.abs(h.y - (h.x - 100) / 2)).toBeLessThan(1);
      // Moving one way along the edge, by small steps.
      expect(h.x).toBeLessThan(last);
      if (last !== Number.POSITIVE_INFINITY)
        expect(last - h.x).toBeLessThan(10);
      last = h.x;
    }
    const end = path.at(-1) as Point;
    pointer(editor, window, 'pointerup', end);
    runFrames();
    const e = edge(store.getState().doc, 'db');
    expect(e.fromPort).toBe('top');
    expect(e.fromAt).toBeCloseTo((end.x - 2 + 1) / 200, 1);
    await vi.waitFor(() => {
      runFrames();
      const [now] = ends(editor, 'db');
      expect(Math.abs(now.y - (now.x - 100) / 2)).toBeLessThan(1);
    });
    store.undo();
    expect(JSON.stringify(store.getState().doc)).toBe(before);
  });

  it('keeps the lower right edge on the bottom side', async () => {
    const { store, editor } = await open(SHAPED);
    store.select(['db']);
    const path: Point[] = [];
    for (let x = 190; x >= 140; x -= 10)
      path.push({ x, y: 100 - (x - 100) / 2 });
    const seen = slideThrough(editor, 'db', path);
    for (const s of seen) {
      expect(s.side).toBe('bottom');
      const h = s.handle as Point;
      expect(Math.abs(h.y - (100 - (h.x - 100) / 2))).toBeLessThan(1);
    }
    pointer(editor, window, 'pointerup', path.at(-1) as Point);
    runFrames();
    expect(edge(store.getState().doc, 'db').fromPort).toBe('bottom');
  });

  it('goes round a circle with the handle on it', async () => {
    const { store, editor } = await open(SHAPED);
    store.select(['cb']);
    const path: Point[] = [];
    for (let a = -0.3; a <= 1.2; a += 0.15)
      path.push({ x: 50 + 53 * Math.cos(a), y: 350 + 53 * Math.sin(a) });
    const seen = slideThrough(editor, 'cb', path);
    for (const s of seen) {
      const h = s.handle as Point;
      expect(s.side).toBeDefined();
      expect(Math.abs(Math.hypot(h.x - 50, h.y - 350) - 50)).toBeLessThan(1.5);
    }
    pointer(editor, window, 'pointerup', path.at(-1) as Point);
    runFrames();
    const e = edge(store.getState().doc, 'cb');
    expect(e.fromPort).toBe('bottom');
    expect(e.fromAt).toBeDefined();
  });

  it('a place typed for an end on a diamond is where the canvas draws it', async () => {
    const doc: DiagramDoc = {
      ...SHAPED,
      edges: [{ id: 'db', from: 'd', to: 'b', fromPort: 'top', fromAt: 0.85 }],
    };
    const { store, editor } = await open(doc);
    store.select(['db']);
    const [from] = ends(editor, 'db');
    expect(from.x).toBeCloseTo(170, 0);
    expect(from.y).toBeCloseTo(35, 0);
    const h = editor.getOverlay().connect?.ends[0];
    expect(h).toEqual(
      expect.objectContaining({ setting: 'fixed', side: 'top' })
    );
    // Its mark lies along the slanted edge.
    expect(Math.abs((h?.along?.y ?? 0) / (h?.along?.x ?? 1))).toBeCloseTo(
      0.5,
      2
    );
  });
});
