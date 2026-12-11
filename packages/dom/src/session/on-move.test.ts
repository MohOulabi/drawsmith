// @vitest-environment happy-dom
import type { DiagramDoc, Point, Rect } from '@drawsmith/core';
import type { MoveQuestion, OnMove } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_LABELS } from '../labels';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

// The host's `onMove` through real pointer and key events on a session:
// a drag asks it every frame, an arrow key every press, and what it
// answers is what the picture shows, what the lines are routed to and
// what the step stores.

const s = setUpSessions();

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [{ id: 'f', label: 'Frame', x: 0, y: 200, w: 600, h: 300 }],
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 40 },
    { id: 'b', label: 'B', x: 300, y: 0, w: 100, h: 40 },
    { id: 'c', label: 'C', x: 40, y: 260, w: 100, h: 40, group: 'f' },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

function box(editor: EditorSession, id: string): Rect {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return { x: b.x, y: b.y, w: b.w, h: b.h };
}

function center(editor: EditorSession, id: string): Point {
  const b = box(editor, id);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

const place = (editor: EditorSession, id: string) => {
  const n = editor.store.getState().doc.nodes.find(m => m.id === id);
  return { x: n?.x, y: n?.y };
};

/** Along x only. */
const alongX: OnMove = q => ({ x: q.to.x, y: q.from.y });

/** Inside the box 0, 200 to 600, 500, as frame f is drawn. */
const insideFrame: OnMove = q => ({
  x: Math.min(Math.max(q.to.x, 0), 600 - q.to.w),
  y: Math.min(Math.max(q.to.y, 200), 500 - q.to.h),
});

describe('onMove on a drag', () => {
  it('asks every frame with the box at the press, and keeps to one axis', async () => {
    const asked: MoveQuestion[] = [];
    const { store, editor } = await s.open(DOC, {
      onMove: q => {
        asked.push(q);
        return alongX(q);
      },
    });
    const from = center(editor, 'a');
    s.drag(editor, from, { x: from.x + 80, y: from.y + 60 }, { mod: true });
    expect(asked.length).toBeGreaterThan(1);
    for (const q of asked) {
      expect(q.via).toBe('pointer');
      expect(q.ids).toEqual(['a']);
      expect(q.from).toEqual({ x: 0, y: 0, w: 100, h: 40 });
    }
    expect(asked.at(-1)?.to).toEqual({ x: 80, y: 60, w: 100, h: 40 });
    expect(place(editor, 'a')).toEqual({ x: 80, y: 0 });
    // One undo step, as any drag.
    expect(store.undo()).toBe(true);
    expect(place(editor, 'a')).toEqual({ x: 0, y: 0 });
    expect(store.getState().canUndo).toBe(false);
  });

  it('shows the place it answers while the drag is held', async () => {
    const { editor } = await s.open(DOC, { onMove: insideFrame });
    selectNow(editor, ['c']);
    const from = center(editor, 'c');
    s.drag(
      editor,
      from,
      { x: from.x + 900, y: from.y + 700 },
      { mod: true, release: false }
    );
    // The picture is drawn where the host put it before anything is let go.
    expect(box(editor, 'c')).toEqual({ x: 500, y: 460, w: 100, h: 40 });
    s.dispatch(window, 'pointerup', editor.viewport.toClient(from.x, from.y));
    s.runFrames();
    expect(place(editor, 'c')).toEqual({ x: 500, y: 460 });
  });

  it('keeps a node in its frame while the pointer leaves it', async () => {
    const { editor } = await s.open(DOC, { onMove: insideFrame });
    const from = center(editor, 'c');
    // Without Cmd, so a drop changes frame by where the thing lands.
    s.drag(editor, from, { x: from.x, y: from.y + 600 });
    const c = editor.store.getState().doc.nodes.find(n => n.id === 'c');
    expect(c?.group).toBe('f');
    expect(c?.y).toBe(460);
  });

  it('moves several selected things as one, asked once a frame with the box round them', async () => {
    const asked: MoveQuestion[] = [];
    const { store, editor } = await s.open(DOC, {
      onMove: q => {
        asked.push(q);
        return alongX(q);
      },
    });
    store.select(['a', 'b']);
    s.runFrames();
    const from = center(editor, 'a');
    s.drag(editor, from, { x: from.x + 50, y: from.y + 90 }, { mod: true });
    expect(asked.at(-1)?.ids).toEqual(['a', 'b']);
    expect(asked.at(-1)?.from).toEqual({ x: 0, y: 0, w: 400, h: 40 });
    expect(place(editor, 'a')).toEqual({ x: 50, y: 0 });
    expect(place(editor, 'b')).toEqual({ x: 350, y: 0 });
  });

  it('leaves a refused drag where it last was allowed', async () => {
    const { store, editor } = await s.open(DOC, {
      onMove: q => (q.to.x > 100 ? false : q.to),
    });
    const from = center(editor, 'a');
    s.drag(
      editor,
      from,
      { x: from.x + 200, y: from.y },
      {
        mod: true,
        steps: 4,
      }
    );
    // Frames at 50 and 100 were allowed; 150 and 200 were not.
    expect(place(editor, 'a')).toEqual({ x: 100, y: 0 });
    // A drag refused from its first frame stores nothing.
    store.undo();
    const before = JSON.stringify(store.getState().doc);
    store.setPolicy({ onMove: () => false });
    s.drag(editor, from, { x: from.x + 200, y: from.y }, { mod: true });
    expect(JSON.stringify(store.getState().doc)).toBe(before);
    expect(store.getState().canRedo).toBe(true);
  });

  it('takes the editor own place when it throws, warning once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { editor } = await s.open(DOC, {
      onMove: () => {
        throw new Error('broken');
      },
    });
    const from = center(editor, 'a');
    s.drag(editor, from, { x: from.x + 30, y: from.y + 20 }, { mod: true });
    expect(place(editor, 'a')).toEqual({ x: 30, y: 20 });
    const again = center(editor, 'a');
    s.drag(editor, again, { x: again.x + 30, y: again.y }, { mod: true });
    expect(place(editor, 'a')).toEqual({ x: 60, y: 20 });
    expect(
      warn.mock.calls.filter(c => String(c[0]).includes('onMove')).length
    ).toBe(1);
  });

  it('drops the guides along an axis the host changed', async () => {
    const { editor } = await s.open(DOC, {
      onMove: q => ({ x: q.from.x, y: q.to.y }),
    });
    const from = center(editor, 'a');
    // b's top lines up with a's: the snap would hold a's top there.
    s.drag(
      editor,
      from,
      { x: from.x + 120, y: from.y + 2 },
      { release: false }
    );
    const guides = editor.getOverlay().guides ?? [];
    expect(guides.length).toBeGreaterThan(0);
    expect(guides.every(g => g.axis === 'y')).toBe(true);
    expect(box(editor, 'a').x).toBe(0);
    s.dispatch(window, 'pointerup', editor.viewport.toClient(from.x, from.y));
  });
});

describe('onMove on a document laid out when it opens', () => {
  it('reads the places written on load from the document it is given', async () => {
    const flow: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      direction: 'LR',
      nodes: [
        { id: 'cart', label: 'Cart' },
        { id: 'pay', label: 'Pay' },
      ],
      edges: [{ id: 'e', from: 'cart', to: 'pay' }],
    };
    const { editor } = await s.open(flow, {
      onMove: ({ to, doc }) => {
        const cart = doc.nodes.find(n => n.id === 'cart');
        return cart?.x !== undefined && to.x < cart.x ? false : to;
      },
    });
    const cartX = place(editor, 'cart').x as number;
    const payX = place(editor, 'pay').x as number;
    expect(payX).toBeGreaterThan(cartX);
    const from = center(editor, 'pay');
    s.drag(
      editor,
      from,
      { x: from.x - (payX - cartX) - 200, y: from.y },
      { mod: true, steps: 20 }
    );
    const x = place(editor, 'pay').x as number;
    expect(x).toBeGreaterThanOrEqual(cartX);
    expect(x).toBeLessThan(payX);
  });
});

describe('a refused move said', () => {
  it('once a drag, however many frames are refused', async () => {
    const { editor } = await s.open(DOC, {
      onMove: q => (q.to.x > 100 ? false : q.to),
    });
    const announced: string[] = [];
    editor.subscribe(() => announced.push(editor.getAnnouncement()));
    const from = center(editor, 'a');
    s.drag(
      editor,
      from,
      { x: from.x + 200, y: from.y },
      { mod: true, steps: 4 }
    );
    const said = announced.filter(
      (a, i) => a === DEFAULT_LABELS.moveRefused && announced[i - 1] !== a
    );
    expect(said).toHaveLength(1);
  });

  it('by an arrow key the host refuses', async () => {
    const { store, editor } = await s.open(DOC, { onMove: () => false });
    store.select(['a']);
    s.runFrames();
    s.key('ArrowRight');
    s.runFrames();
    expect(editor.getAnnouncement()).toBe(DEFAULT_LABELS.moveRefused);
    expect(place(editor, 'a')).toEqual({ x: 0, y: 0 });
  });
});

describe('onMove on the arrow keys', () => {
  it('asks each press as keys, and a refused press moves nothing and pans nothing', async () => {
    const asked: string[] = [];
    const { store, editor } = await s.open(DOC, {
      onMove: q => {
        asked.push(q.via);
        return alongX(q);
      },
    });
    store.select(['a']);
    s.runFrames();
    const view = editor.viewport.get();
    s.key('ArrowRight');
    s.key('ArrowRight');
    s.key('ArrowDown');
    s.runFrames();
    expect(place(editor, 'a')).toEqual({ x: 2, y: 0 });
    expect(new Set(asked)).toEqual(new Set(['keys']));
    store.setPolicy({ onMove: () => false });
    s.key('Escape');
    store.select(['a']);
    s.key('ArrowRight');
    s.runFrames();
    expect(place(editor, 'a')).toEqual({ x: 2, y: 0 });
    expect(editor.viewport.get()).toEqual(view);
  });

  it('lands a run of presses on a grid of the host own', async () => {
    const grid: OnMove = q => {
      const to = (v: number, was: number) =>
        v > was
          ? Math.ceil(v / 40) * 40
          : v < was
            ? Math.floor(v / 40) * 40
            : v;
      return { x: to(q.to.x, q.from.x), y: to(q.to.y, q.from.y) };
    };
    const { store, editor } = await s.open(DOC, { onMove: grid });
    store.select(['a']);
    s.runFrames();
    s.key('ArrowRight');
    s.key('ArrowRight');
    s.key('ArrowDown');
    s.runFrames();
    expect(place(editor, 'a')).toEqual({ x: 80, y: 40 });
  });
});

function selectNow(editor: EditorSession, ids: string[]): void {
  editor.store.select(ids);
  s.runFrames();
}
