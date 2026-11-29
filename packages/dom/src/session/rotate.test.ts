// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import { rotate } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import { turnTo } from './gestures/rotate';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

// A node turned by the `rotate` command in a running session: the picture
// turns it, its outline is drawn turned with it, its lines are routed to
// the turned shape, and undo gives back the picture before.

const s = setUpSessions();

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 160, h: 40 },
    { id: 'b', label: 'B', x: 0, y: 300, w: 120, h: 60 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

function nodeBox(editor: EditorSession, id: string) {
  return editor.getGeometry()?.nodes.find(n => n.id === id);
}

function route(editor: EditorSession, id: string) {
  return editor.getGeometry()?.edges.find(e => e.id === id)?.points;
}

describe('a node turned in a session', () => {
  it('is drawn turned, with its outline, points and resize handles turned', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['a']);
    s.runFrames();
    expect(editor.getOverlay().handles.length).toBe(8);
    const before = route(editor, 'ab');
    store.run(rotate, { ids: ['a'], angle: 90 });
    await vi.waitFor(() => expect(nodeBox(editor, 'a')?.angle).toBe(90));
    s.runFrames();
    const overlay = editor.getOverlay();
    expect(overlay.selection[0]).toMatchObject({ id: 'a', angle: 90 });
    expect(overlay.handles.length).toBe(8);
    // Its connection points stand off its turned sides.
    expect(
      (overlay.connect?.ports ?? []).filter(p => p.id === 'a').length
    ).toBe(4);
    const item = editor
      .getScene()
      ?.items.find(i => i.part === 'node' && i.id === 'a');
    expect(item?.rotation).toEqual({ angle: 90, x: 80, y: 20 });
    // Upright the line leaves the bottom at y 40; a quarter turn puts
    // the bottom of the drawn shape at y 100.
    const after = route(editor, 'ab');
    expect(after?.[0]?.y).toBeCloseTo(100, 0);
    expect(after).not.toEqual(before);
    store.undo();
    await vi.waitFor(() =>
      expect(nodeBox(editor, 'a')).not.toHaveProperty('angle')
    );
    expect(route(editor, 'ab')).toEqual(before);
  });

  it('turns nothing while the rotate switch is off', async () => {
    const { store, editor } = await s.open(DOC, {});
    store.setPolicy({ abilities: { rotate: false } });
    const out = store.run(rotate, { ids: ['a'], angle: 30 });
    expect(out).toMatchObject({ ok: true, changed: false });
    expect(nodeBox(editor, 'a')).not.toHaveProperty('angle');
  });
});

/** The rotate handle shown now; fails when there is none. */
function handleOf(editor: EditorSession): Point {
  const h = editor.getOverlay().rotate;
  if (!h) throw new Error('no rotate handle');
  return { x: h.x, y: h.y };
}

/** A press on the rotate handle carried round the node's centre by
 *  `degrees`, clockwise, in `steps` frames, let go unless `release` is
 *  false, with the fields of `init` on every event. */
function turn(
  editor: EditorSession,
  degrees: number,
  {
    steps = 6,
    init = {},
    release = true,
  }: { steps?: number; init?: PointerEventInit; release?: boolean } = {}
): void {
  const h = editor.getOverlay().rotate;
  if (!h) throw new Error('no rotate handle');
  const c = { x: h.cx, y: h.cy };
  const r = Math.hypot(h.x - c.x, h.y - c.y);
  const start = Math.atan2(h.y - c.y, h.x - c.x);
  const at = (t: number): Point => {
    const a = start + (degrees * t * Math.PI) / 180;
    return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) };
  };
  s.pointer(editor, s.svg(), 'pointerdown', at(0), init);
  for (let i = 1; i <= steps; i++) {
    s.pointer(editor, window, 'pointermove', at(i / steps), init);
    s.runFrames();
  }
  if (!release) return;
  s.pointer(editor, window, 'pointerup', at(1), init);
  s.runFrames();
}

function angleOfNode(
  editor: EditorSession,
  store: { getState(): { doc: DiagramDoc } },
  id: string
) {
  return {
    doc: store.getState().doc.nodes.find(n => n.id === id)?.angle,
    drawn: nodeBox(editor, id)?.angle,
  };
}

describe('the angle a drag asks for', () => {
  it('is in whole degrees, pulled onto a quarter turn nearby', () => {
    const plain = { shift: false, free: false };
    expect(turnTo(31.4, plain, 3)).toBe(31);
    expect(turnTo(87.2, plain, 3)).toBe(90);
    expect(turnTo(86.9, plain, 3)).toBe(87);
    expect(turnTo(-2, plain, 3)).toBe(0);
    expect(turnTo(359.6, plain, 3)).toBe(0);
    expect(turnTo(85.5, plain, 5)).toBe(90);
  });

  it('steps by 15 degrees with Shift, and is free with Cmd', () => {
    expect(turnTo(37, { shift: true, free: false }, 3)).toBe(30);
    expect(turnTo(38, { shift: true, free: false }, 3)).toBe(45);
    expect(turnTo(88.4, { shift: false, free: true }, 3)).toBe(88);
    expect(turnTo(88.4, { shift: false, free: false }, 0)).toBe(88);
  });
});

describe('the rotate handle', () => {
  it('stands off the top right corner along its diagonal, turned with the node', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['a']);
    s.runFrames();
    const h = editor.getOverlay().rotate;
    // 22 px out at zoom z: 22 / z / sqrt 2 along each axis.
    const z = editor.viewport.get().zoom;
    const d = 22 / z / Math.SQRT2;
    expect(h?.x).toBeCloseTo(160 + d, 6);
    expect(h?.y).toBeCloseTo(-d, 6);
    expect(h?.corner).toEqual({ x: 160, y: 0 });
    store.run(rotate, { ids: ['a'], angle: 90 });
    await vi.waitFor(() => expect(nodeBox(editor, 'a')?.angle).toBe(90));
    s.runFrames();
    // A quarter turn about (80, 20) takes the top right corner to the
    // bottom right of what is drawn: (100, 100).
    const t = editor.getOverlay().rotate;
    expect(t?.corner.x).toBeCloseTo(100, 6);
    expect(t?.corner.y).toBeCloseTo(100, 6);
    expect(t?.x).toBeCloseTo(100 + d, 6);
    expect(t?.y).toBeCloseTo(100 + d, 6);
  });

  it('is not shown for a locked node, with the switch off, or in a mind map', async () => {
    const locked = {
      ...DOC,
      nodes: DOC.nodes.map(n => (n.id === 'a' ? { ...n, locked: true } : n)),
    };
    const one = await s.open(locked);
    one.store.select(['a']);
    s.runFrames();
    expect(one.editor.getOverlay().rotate).toBeNull();
    one.editor.destroy();
    // Nor for a node in a locked frame, which holds it where it is.
    const framed = await s.open({
      ...DOC,
      groups: [{ id: 'f', label: 'Frame', locked: true }],
      nodes: DOC.nodes.map(n => (n.id === 'a' ? { ...n, group: 'f' } : n)),
    });
    framed.store.select(['a']);
    s.runFrames();
    expect(framed.editor.getOverlay().rotate).toBeNull();
    framed.editor.destroy();
    const two = await s.open(DOC);
    two.store.setPolicy({ abilities: { rotate: false } });
    two.store.select(['a']);
    s.runFrames();
    expect(two.editor.getOverlay().rotate).toBeNull();
    two.editor.destroy();
    const map = await s.open({
      version: 1,
      kind: 'mindmap',
      nodes: [{ id: 'r', label: 'Root' }],
      edges: [],
    });
    map.store.select(['r']);
    s.runFrames();
    expect(map.editor.getOverlay().rotate).toBeNull();
  });

  it('turns the node as it is dragged, its lines following, as one undo step', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['a']);
    s.runFrames();
    const before = route(editor, 'ab');
    const steps = store.getState().history.undo.length;
    turn(editor, 90, { release: false });
    // While dragging the picture turns and the lines follow it.
    expect(nodeBox(editor, 'a')?.angle).toBe(90);
    expect(route(editor, 'ab')?.[0]?.y).toBeCloseTo(100, 0);
    expect(editor.getOverlay().hint).toMatchObject({
      text: '90°',
      away: { x: 80, y: 20 },
    });
    expect(s.svg().style.cursor).toContain('grab');
    s.pointer(editor, window, 'pointerup', handleOf(editor));
    s.runFrames();
    expect(angleOfNode(editor, store, 'a')).toEqual({ doc: 90, drawn: 90 });
    expect(editor.getAnnouncement()).toBe('90°');
    expect(store.getState().history.undo.length).toBe(steps + 1);
    expect(editor.getOverlay().hint).toBeNull();
    store.undo();
    await vi.waitFor(() =>
      expect(nodeBox(editor, 'a')).not.toHaveProperty('angle')
    );
    expect(route(editor, 'ab')).toEqual(before);
    store.redo();
    await vi.waitFor(() => expect(nodeBox(editor, 'a')?.angle).toBe(90));
  });

  it('gives everything back on Escape', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['a']);
    s.runFrames();
    const doc = store.getState().doc;
    const before = route(editor, 'ab');
    turn(editor, 40, { release: false });
    expect(nodeBox(editor, 'a')?.angle).toBe(40);
    s.key('Escape');
    s.runFrames();
    expect(store.getState().doc).toEqual(doc);
    expect(nodeBox(editor, 'a')).not.toHaveProperty('angle');
    expect(route(editor, 'ab')).toEqual(before);
  });

  it('steps by 15 degrees with Shift, pulls to a quarter turn, and is free with Ctrl', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['a']);
    s.runFrames();
    turn(editor, 37, { init: { shiftKey: true } });
    expect(angleOfNode(editor, store, 'a').doc).toBe(30);
    // 30 + 58 is 88: free with Ctrl.
    turn(editor, 58, { init: { ctrlKey: true } });
    expect(angleOfNode(editor, store, 'a').doc).toBe(88);
    // 88 - 86 is 2, pulled onto 0, which takes the field away.
    turn(editor, -86);
    expect(angleOfNode(editor, store, 'a')).toEqual({
      doc: undefined,
      drawn: undefined,
    });
    turn(editor, 58);
    expect(angleOfNode(editor, store, 'a').doc).toBe(58);
    turn(editor, 30);
    // 58 + 30 is 88, pulled onto 90.
    expect(angleOfNode(editor, store, 'a').doc).toBe(90);
  });

  it('turns with no pull where snapping is off', async () => {
    const { store, editor } = await s.open(DOC, { snapping: false });
    store.select(['a']);
    s.runFrames();
    turn(editor, 88);
    expect(angleOfNode(editor, store, 'a').doc).toBe(88);
  });

  it('gives way to a resize handle whose middle is nearer', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['a']);
    s.runFrames();
    const ne = editor.getOverlay().handles.find(h => h.handle === 'ne');
    const h = handleOf(editor);
    if (!ne) throw new Error('no ne handle');
    const z = editor.viewport.get().zoom;
    const cursorAt = (p: Point) => {
      s.pointer(editor, s.svg(), 'pointermove', p);
      s.runFrames();
      return s.svg().style.cursor;
    };
    // Within both reaches, nearer the rotate handle's middle.
    const both = { x: ne.x + 7 / z, y: ne.y - 7 / z };
    expect(Math.hypot(both.x - h.x, both.y - h.y) * z).toBeLessThan(8);
    expect(cursorAt(both)).toContain('grab');
    // Within the resize handle's reach only.
    expect(cursorAt({ x: ne.x + 5 / z, y: ne.y - 5 / z })).toBe('nesw-resize');
    expect(cursorAt(h)).toContain('grab');
  });

  it('stands further out for a finger', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['a']);
    s.runFrames();
    // A tap elsewhere makes the last pointer a finger.
    const touch = { pointerType: 'touch', pointerId: 7 };
    s.pointer(editor, s.svg(), 'pointerdown', { x: 600, y: 600 }, touch);
    s.pointer(editor, window, 'pointerup', { x: 600, y: 600 }, touch);
    s.runFrames();
    store.select(['a']);
    s.runFrames();
    const h = editor.getOverlay().rotate;
    const z = editor.viewport.get().zoom;
    expect(h?.x).toBeCloseTo(160 + 30 / z / Math.SQRT2, 6);
  });
});

describe('connection points on a turned node', () => {
  it('stand off its turned sides, pushed out along each side', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['a']);
    s.runFrames();
    store.run(rotate, { ids: ['a'], angle: 90 });
    await vi.waitFor(() => expect(nodeBox(editor, 'a')?.angle).toBe(90));
    s.runFrames();
    const z = editor.viewport.get().zoom;
    const off = 20 / z;
    const points = Object.fromEntries(
      (editor.getOverlay().connect?.ports ?? [])
        .filter(p => p.id === 'a')
        .map(p => [p.port, { x: p.x, y: p.y }])
    );
    // A quarter turn about (80, 20): the own top's middle (80, 0) is at
    // (100, 20) and faces right; the own right's middle (160, 20) is at
    // (80, 100) and faces down.
    expect(points.top?.x).toBeCloseTo(100 + off, 6);
    expect(points.top?.y).toBeCloseTo(20, 6);
    expect(points.right?.x).toBeCloseTo(80, 6);
    expect(points.right?.y).toBeCloseTo(100 + off, 6);
    expect(points.bottom?.x).toBeCloseTo(60 - off, 6);
    expect(points.left?.y).toBeCloseTo(-60 - off, 6);
  });
});

describe('a node of an org chart', () => {
  it('turns by its handle', async () => {
    const org: DiagramDoc = {
      version: 1,
      kind: 'org',
      nodes: [
        { id: 'a', label: 'Lead', x: 0, y: 0, w: 160, h: 40 },
        { id: 'b', label: 'Team', x: 0, y: 300, w: 120, h: 60 },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    };
    const { store, editor } = await s.open(org);
    store.select(['a']);
    s.runFrames();
    expect(editor.getOverlay().rotate).not.toBeNull();
    store.run(rotate, { ids: ['a'], angle: 30 });
    await vi.waitFor(() => expect(nodeBox(editor, 'a')?.angle).toBe(30));
  });
});
