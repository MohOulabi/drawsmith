// @vitest-environment happy-dom
import type { DiagramDoc, Point, Rect } from '@drawsmith/core';
import { matchSize, resizeBy, rotate } from '@drawsmith/core/edit';
import { rotatedCorners, toPage } from '@drawsmith/core/svg';
import { describe, expect, it, vi } from 'vitest';
import type { SnapHandle } from '../snap';
import {
  askedEdges,
  cursorOf,
  HANDLES,
  type HandleMods,
  resizeTurned,
} from './gestures/handles';
import { fitBox } from './gestures/resize';
import type { Limits } from './limits';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

// Resizing a turned node: the drag is read along the node's own sides,
// the box is worked out there as for an upright one, and what the drag
// holds stays where it is drawn.

const LIM: Limits = { w: 20, h: () => 10 };

const BOXES: Rect[] = [
  { x: 0, y: 0, w: 120, h: 60 },
  { x: 37.25, y: -12.5, w: 80, h: 140 },
  { x: 200, y: 100, w: 41, h: 33 },
];

const DRAGS: Point[] = [
  { x: 30, y: 10 },
  { x: -25, y: 40 },
  { x: 60, y: -35 },
  { x: -50, y: -50 },
  { x: 3, y: 2 },
];

const ANGLES = Array.from({ length: 24 }, (_, i) => i * 15 + 7);

const MODS: HandleMods[] = [
  { alt: false, shift: false },
  { alt: false, shift: true },
  { alt: true, shift: false },
  { alt: true, shift: true },
];

function fitWith(lim: Limits, handle: SnapHandle) {
  return (own: Rect, asked: ReturnType<typeof askedEdges>, m: HandleMods) =>
    fitBox(own, lim, asked, handle, m);
}

function close(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) <= 0.01 && Math.abs(a.y - b.y) <= 0.01;
}

/** The corners of `handle`'s opposite corner or edge: what a plain drag
 *  holds, as indices into `rotatedCorners`. */
function held(handle: SnapHandle): number[] {
  const ids: Record<SnapHandle, number[]> = {
    nw: [2],
    ne: [3],
    se: [0],
    sw: [1],
    n: [2, 3],
    e: [0, 3],
    s: [0, 1],
    w: [1, 2],
  };
  return ids[handle];
}

describe('resizing a turned box', () => {
  it('stores the box whose page corners are the own-frame result turned about the old centre', () => {
    let checked = 0;
    for (const handle of HANDLES)
      for (const angle of ANGLES)
        for (const b of BOXES)
          for (const d of DRAGS)
            for (const mods of MODS) {
              const box = { ...b, angle };
              const stored = resizeTurned(
                box,
                handle,
                d.x,
                d.y,
                mods,
                fitWith(LIM, handle)
              );
              // The own-frame result, worked out by hand the same way.
              const own0 = { x: 0, y: 0, w: b.w, h: b.h };
              const own = fitBox(
                own0,
                LIM,
                askedEdgesFor(box, handle, d, mods.alt),
                handle,
                { ...mods, exact: true }
              );
              const want = [
                { x: own.x, y: own.y },
                { x: own.x + own.w, y: own.y },
                { x: own.x + own.w, y: own.y + own.h },
                { x: own.x, y: own.y + own.h },
              ].map(p => toPage(box, { x: b.x + p.x, y: b.y + p.y }));
              const got = rotatedCorners({ ...stored, angle });
              for (let i = 0; i < 4; i++)
                if (!close(got[i] as Point, want[i] as Point))
                  throw new Error(
                    `${handle} at ${angle} on ${JSON.stringify(b)} by ${JSON.stringify(d)} ${JSON.stringify(mods)}: corner ${i} ${JSON.stringify(got[i])} for ${JSON.stringify(want[i])}`
                  );
              // Sizes stay whole.
              expect(Number.isInteger(stored.w)).toBe(true);
              expect(Number.isInteger(stored.h)).toBe(true);
              checked++;
            }
    expect(checked).toBe(8 * 24 * 3 * 5 * 4);
  });

  it('keeps the opposite corner or edge where it is drawn on a plain drag', () => {
    for (const handle of HANDLES)
      for (const angle of ANGLES)
        for (const b of BOXES)
          for (const d of DRAGS) {
            const box = { ...b, angle };
            const plain = { alt: false, shift: false };
            const stored = resizeTurned(
              box,
              handle,
              d.x,
              d.y,
              plain,
              fitWith(LIM, handle)
            );
            const before = rotatedCorners(box);
            const after = rotatedCorners({ ...stored, angle });
            for (const i of held(handle))
              expect(
                close(after[i] as Point, before[i] as Point),
                `${handle} at ${angle} on ${JSON.stringify(b)}`
              ).toBe(true);
          }
  });

  it('keeps the centre with Alt', () => {
    for (const handle of HANDLES)
      for (const angle of ANGLES) {
        const b = BOXES[1] as Rect;
        const box = { ...b, angle };
        const stored = resizeTurned(
          box,
          handle,
          21,
          -13,
          { alt: true, shift: false },
          fitWith(LIM, handle)
        );
        expect(stored.x + stored.w / 2).toBeCloseTo(b.x + b.w / 2, 2);
        expect(stored.y + stored.h / 2).toBeCloseTo(b.y + b.h / 2, 2);
      }
  });

  it('holds the top edge when a narrower label makes the box taller', () => {
    // Narrower than 80 the label takes 90 units of height.
    const lim: Limits = { w: 20, h: w => (w < 80 ? 90 : 10) };
    const b = { x: 10, y: 20, w: 120, h: 60, angle: 30 };
    const before = rotatedCorners(b);
    const stored = resizeTurned(
      b,
      'e',
      -60 * Math.cos(Math.PI / 6),
      -60 * Math.sin(Math.PI / 6),
      { alt: false, shift: false },
      fitWith(lim, 'e')
    );
    expect(stored.w).toBe(60);
    expect(stored.h).toBe(90);
    const after = rotatedCorners({ ...stored, angle: 30 });
    expect(close(after[0], before[0])).toBe(true);
  });

  it('chooses each cursor by the way the handle faces on the page', () => {
    expect(cursorOf('e', 0)).toBe('ew-resize');
    expect(cursorOf('e', 90)).toBe('ns-resize');
    expect(cursorOf('e', 30)).toBe('nwse-resize');
    expect(cursorOf('n', 45)).toBe('nesw-resize');
    expect(cursorOf('nw', 44)).toBe('ns-resize');
    expect(cursorOf('se', 200)).toBe('nwse-resize');
    expect(cursorOf('w', 350)).toBe('ew-resize');
  });
});

/** The edges a drag by `d` on the page asks in the own frame of `box`. */
function askedEdgesFor(
  box: Rect & { angle: number },
  handle: SnapHandle,
  d: Point,
  alt: boolean
) {
  const r = (box.angle * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return askedEdges(
    { x: 0, y: 0, w: box.w, h: box.h },
    handle,
    c * d.x + s * d.y,
    -s * d.x + c * d.y,
    alt
  );
}

const s = setUpSessions();

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 100, y: 100, w: 160, h: 40, angle: 30 },
    { id: 'b', label: 'B', x: 100, y: 400, w: 120, h: 60 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

function docBox(store: { getState(): { doc: DiagramDoc } }, id: string) {
  const n = store.getState().doc.nodes.find(m => m.id === id);
  return {
    x: n?.x as number,
    y: n?.y as number,
    w: n?.w as number,
    h: n?.h as number,
    angle: n?.angle ?? 0,
  };
}

function handleAt(editor: EditorSession, handle: SnapHandle) {
  const m = editor.getOverlay().handles.find(h => h.handle === handle);
  if (!m) throw new Error(`no ${handle} handle`);
  return m;
}

describe('a turned node in a session', () => {
  it('shows eight handles turned with it, with cursors by their page direction', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['a']);
    s.runFrames();
    const handles = editor.getOverlay().handles;
    expect(handles.length).toBe(8);
    for (const h of handles) expect(h.angle).toBe(30);
    // The east handle stands off the middle of the own right side.
    const z = editor.viewport.get().zoom;
    const e = handleAt(editor, 'e');
    const want = toPage(
      { x: 100, y: 100, w: 160, h: 40, angle: 30 },
      { x: 260 + 4 / z, y: 120 }
    );
    expect(e.x).toBeCloseTo(want.x, 6);
    expect(e.y).toBeCloseTo(want.y, 6);
    s.pointer(editor, s.svg(), 'pointermove', { x: e.x, y: e.y });
    s.runFrames();
    expect(s.svg().style.cursor).toBe('nwse-resize');
  });

  it('resizes from a corner holding the opposite corner where it is drawn, as one undo step', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['a']);
    s.runFrames();
    const before = rotatedCorners(docBox(store, 'a'));
    const steps = store.getState().history.undo.length;
    const se = handleAt(editor, 'se');
    s.drag(editor, { x: se.x, y: se.y }, { x: se.x + 40, y: se.y + 30 });
    s.runFrames();
    const now = docBox(store, 'a');
    expect(now.angle).toBe(30);
    expect(now.w).not.toBe(160);
    const after = rotatedCorners(now);
    expect(after[0].x).toBeCloseTo(before[0].x, 2);
    expect(after[0].y).toBeCloseTo(before[0].y, 2);
    expect(store.getState().history.undo.length).toBe(steps + 1);
    // The drawn box is the stored one.
    const drawn = editor.getGeometry()?.nodes.find(n => n.id === 'a');
    expect(drawn).toMatchObject({ x: now.x, y: now.y, w: now.w, h: now.h });
  });

  it('keeps the centre with Alt', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['a']);
    s.runFrames();
    const e = handleAt(editor, 'e');
    s.drag(
      editor,
      { x: e.x, y: e.y },
      { x: e.x + 31, y: e.y + 7 },
      { init: { altKey: true } }
    );
    s.runFrames();
    const now = docBox(store, 'a');
    expect(now.x + now.w / 2).toBeCloseTo(180, 2);
    expect(now.y + now.h / 2).toBeCloseTo(120, 2);
  });

  it('gives way to the rotate handle where its middle is nearer', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['a']);
    s.runFrames();
    const r = editor.getOverlay().rotate;
    if (!r) throw new Error('no rotate handle');
    s.pointer(editor, s.svg(), 'pointermove', { x: r.x, y: r.y });
    s.runFrames();
    expect(s.svg().style.cursor).toContain('grab');
    const ne = handleAt(editor, 'ne');
    s.pointer(editor, s.svg(), 'pointermove', { x: ne.x, y: ne.y });
    s.runFrames();
    // 45 degrees turned by 30 faces 75 degrees: nearest east.
    expect(s.svg().style.cursor).toBe('ew-resize');
  });
});

describe('sizing a turned node by command', () => {
  it('keeps its own top left corner where it is drawn with resizeBy and matchSize', async () => {
    const { store } = await s.open(DOC);
    const corner = () => rotatedCorners(docBox(store, 'a'))[0];
    const before = corner();
    store.run(resizeBy, { ids: ['a'], by: { x: 30, y: 21 } });
    expect(docBox(store, 'a')).toMatchObject({ w: 190, h: 61 });
    expect(corner().x).toBeCloseTo(before.x, 2);
    expect(corner().y).toBeCloseTo(before.y, 2);
    store.run(matchSize, { ids: ['b', 'a'] });
    expect(docBox(store, 'a')).toMatchObject({ w: 120, h: 60 });
    expect(corner().x).toBeCloseTo(before.x, 2);
    expect(corner().y).toBeCloseTo(before.y, 2);
    // Back and forth leaves no drift.
    for (let i = 0; i < 10; i++) {
      store.run(resizeBy, { ids: ['a'], by: { x: 7, y: 3 } });
      store.run(resizeBy, { ids: ['a'], by: { x: -7, y: -3 } });
    }
    expect(corner().x).toBeCloseTo(before.x, 1);
    expect(corner().y).toBeCloseTo(before.y, 1);
  });
});

describe('a live turn through a quarter turn', () => {
  it('rounds the place only for the angle it ends on', async () => {
    const odd: DiagramDoc = {
      ...DOC,
      nodes: [
        { id: 'a', label: 'A', x: 100, y: 100, w: 161, h: 40 },
        DOC.nodes[1] as DiagramDoc['nodes'][number],
      ],
    };
    const { store, editor } = await s.open(odd);
    store.select(['a']);
    s.runFrames();
    const h = editor.getOverlay().rotate;
    if (!h) throw new Error('no rotate handle');
    const c = { x: h.cx, y: h.cy };
    const r = Math.hypot(h.x - c.x, h.y - c.y);
    const start = Math.atan2(h.y - c.y, h.x - c.x);
    const at = (deg: number): Point => {
      const a = start + (deg * Math.PI) / 180;
      return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) };
    };
    s.pointer(editor, s.svg(), 'pointerdown', at(0));
    for (const deg of [30, 60, 90, 110, 120]) {
      s.pointer(editor, window, 'pointermove', at(deg));
      s.runFrames();
    }
    s.pointer(editor, window, 'pointerup', at(120));
    s.runFrames();
    expect(docBox(store, 'a')).toMatchObject({ x: 100, y: 100, angle: 120 });
    // Ending on a quarter turn puts the drawn box on whole units.
    store.run(rotate, { ids: ['a'], angle: 90 });
    await vi.waitFor(() => expect(docBox(store, 'a').angle).toBe(90));
    expect(docBox(store, 'a').x).not.toBe(100);
  });
});

describe('typing into a turned node', () => {
  it('keeps its own top left corner where it is drawn as it grows, with and without a size', async () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'fixed', label: 'A', x: 100, y: 100, w: 100, h: 50, angle: 40 },
        { id: 'free', label: 'B', x: 300, y: 300, angle: 125 },
      ],
      edges: [],
    };
    const { store, editor } = await s.open(doc);
    const drawn = (id: string) => {
      const b = editor.getGeometry()?.nodes.find(n => n.id === id);
      if (!b) throw new Error(`no ${id}`);
      return b;
    };
    for (const id of ['fixed', 'free']) {
      const before = drawn(id);
      const corner = rotatedCorners(before)[0];
      store.select([id]);
      s.key('Enter');
      const words = 'A label far too long for a box of a hundred units';
      for (let i = 4; i <= words.length; i += 9)
        editor.field({ type: 'input', value: words.slice(0, i) });
      editor.field({ type: 'input', value: words });
      s.runFrames();
      const after = drawn(id);
      expect(after.w * after.h).toBeGreaterThan(before.w * before.h);
      const now = rotatedCorners(after)[0];
      expect(now.x).toBeCloseTo(corner.x, 1);
      expect(now.y).toBeCloseTo(corner.y, 1);
      editor.field({
        type: 'key',
        key: 'Enter',
        shift: false,
        alt: false,
        mod: false,
        composing: false,
      });
      s.runFrames();
      const kept = drawn(id);
      const end = rotatedCorners(kept)[0];
      expect(end.x).toBeCloseTo(corner.x, 1);
      expect(end.y).toBeCloseTo(corner.y, 1);
    }
  });
});
