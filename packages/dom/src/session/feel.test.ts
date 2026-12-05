// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_FEEL, resolveFeel, sameFeel } from './feel';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 300, y: 0 },
  ],
  edges: [],
};

const s = setUpSessions();

function box(editor: EditorSession, id: string) {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return b;
}

function middle(editor: EditorSession, id: string): Point {
  const b = box(editor, id);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

function placeOf(store: DiagramStore, id: string): Point {
  const n = store.getState().doc.nodes.find(m => m.id === id);
  return { x: n?.x ?? Number.NaN, y: n?.y ?? Number.NaN };
}

/** Moves the pointer over a canvas point with nothing pressed. */
function hover(editor: EditorSession, at: Point): void {
  s.pointer(editor, s.svg(), 'pointermove', at);
  s.runFrames();
}

describe('resolveFeel', () => {
  it('is the default itself when nothing is given', () => {
    expect(resolveFeel(undefined)).toBe(DEFAULT_FEEL);
  });

  it('lays what is given over the default, group by group', () => {
    const f = resolveFeel({ connect: { hit: 30 }, drag: { after: 9 } });
    expect(f.connect).toEqual({ ...DEFAULT_FEEL.connect, hit: 30 });
    expect(f.drag).toEqual({ ...DEFAULT_FEEL.drag, after: 9 });
    expect(f.resize).toEqual(DEFAULT_FEEL.resize);
    expect(
      sameFeel(f, resolveFeel({ connect: { hit: 30 }, drag: { after: 9 } }))
    ).toBe(true);
    expect(sameFeel(f, DEFAULT_FEEL)).toBe(false);
  });

  it('keeps numbers in range and passes over values of the wrong kind', () => {
    const f = resolveFeel({
      resize: { hit: -5, size: 10_000 },
      view: { minZoom: 0, maxZoom: Number.NaN },
      touch: { longPress: 1 },
      hover: { outline: 'no' as unknown as boolean },
      connect: { show: 'sometimes' as unknown as 'hover' },
      marquee: { rule: 'near' as unknown as 'inside' },
      cursors: { grab: '' },
    });
    expect(f.resize.hit).toBe(0);
    expect(f.resize.size).toBe(400);
    expect(f.view.minZoom).toBe(0.01);
    expect(f.view.maxZoom).toBe(DEFAULT_FEEL.view.maxZoom);
    expect(f.touch.longPress).toBe(100);
    expect(f.hover.outline).toBe(true);
    expect(f.connect.show).toBe(DEFAULT_FEEL.connect.show);
    expect(f.marquee.rule).toBe('touch-nodes');
    expect(resolveFeel({ marquee: { rule: 'touch' } }).marquee.rule).toBe(
      'touch'
    );
    expect(f.cursors.grab).toBe(DEFAULT_FEEL.cursors.grab);
  });
});

describe('feel in a session', () => {
  it('starts with the default and gives the overlay the same record', async () => {
    const { editor } = await s.open(DOC);
    expect(editor.getFeel()).toBe(DEFAULT_FEEL);
    expect(editor.getOverlay().feel).toBe(DEFAULT_FEEL);
  });

  it('waits for drag.after before a press moves a node', async () => {
    const { store, editor } = await s.open(DOC, {
      feel: { drag: { after: 30 } },
    });
    const at = middle(editor, 'a');
    // 20 px on screen at the view's zoom: a click under this feel.
    const z = editor.viewport.get().zoom;
    s.drag(editor, at, { x: at.x + 20 / z, y: at.y });
    expect(placeOf(store, 'a')).toEqual({ x: 0, y: 0 });
    expect(store.getState().selection).toEqual(['a']);
    // Past it, the node moves.
    s.drag(editor, at, { x: at.x + 60 / z, y: at.y });
    expect(placeOf(store, 'a').x).toBeGreaterThan(0);
  });

  it('takes a new feel in place, from the next press', async () => {
    const { store, editor } = await s.open(DOC);
    const at = middle(editor, 'a');
    const z = editor.viewport.get().zoom;
    editor.setFeel({ drag: { after: 30 } });
    expect(editor.getFeel().drag.after).toBe(30);
    expect(editor.getStatus()).toBe('ok');
    s.drag(editor, at, { x: at.x + 20 / z, y: at.y });
    expect(placeOf(store, 'a')).toEqual({ x: 0, y: 0 });
    editor.setFeel(undefined);
    expect(editor.getFeel()).toBe(DEFAULT_FEEL);
    s.drag(editor, at, { x: at.x + 20 / z, y: at.y });
    expect(placeOf(store, 'a').x).toBeGreaterThan(0);
  });

  it('shows connection points only where connect.show says', async () => {
    const { store, editor } = await s.open(DOC, {
      feel: { connect: { show: 'selected' } },
    });
    hover(editor, middle(editor, 'a'));
    expect(editor.getOverlay().connect?.ports ?? []).toEqual([]);
    store.select(['b']);
    hover(editor, middle(editor, 'a'));
    expect((editor.getOverlay().connect?.ports ?? []).map(p => p.id)).toEqual([
      'b',
      'b',
      'b',
      'b',
    ]);
    editor.setFeel({ connect: { show: 'never' } });
    hover(editor, middle(editor, 'b'));
    expect(editor.getOverlay().connect?.ports ?? []).toEqual([]);
  });

  it('stands points connect.offset out and finds them within connect.hit', async () => {
    const offset = 30;
    const { store, editor } = await s.open(DOC, {
      feel: { connect: { offset, hit: 40 } },
    });
    expect(editor.getOverlay().feel.connect.size).toBe(8);
    hover(editor, middle(editor, 'a'));
    const z = editor.viewport.get().zoom;
    const a = box(editor, 'a');
    const right = editor
      .getOverlay()
      .connect?.ports.find(p => p.id === 'a' && p.port === 'right');
    expect(right?.x).toBeCloseTo(a.x + a.w + offset / z, 5);
    // 15 px past the point: beyond the default's reach of 8, within 20.
    const from = { x: (right?.x ?? 0) + 15 / z, y: right?.y ?? 0 };
    s.drag(editor, from, middle(editor, 'b'));
    const edges = store.getState().doc.edges;
    expect(edges).toHaveLength(1);
    expect(edges[0]).toMatchObject({ from: 'a', to: 'b', fromPort: 'right' });
  });

  it('draws resize handles at resize.size and finds them within resize.hit', async () => {
    const { store, editor } = await s.open(DOC, {
      feel: { resize: { size: 14, hit: 32 } },
    });
    store.select(['a']);
    s.runFrames();
    const o = editor.getOverlay();
    expect(o.feel.resize).toEqual({ size: 14, hit: 32, offset: 4 });
    const se = o.handles.find(h => h.handle === 'se');
    if (!se) throw new Error('no handle');
    const was = box(editor, 'a');
    const z = editor.viewport.get().zoom;
    // 12 px past the handle each way: outside the default's 8, inside 16.
    const from = { x: se.x + 12 / z, y: se.y + 12 / z };
    s.drag(editor, from, { x: from.x + 40 / z, y: from.y + 40 / z });
    const now = store.getState().doc.nodes.find(n => n.id === 'a');
    expect(now?.w ?? 0).toBeGreaterThan(was.w);
    expect(now?.h ?? 0).toBeGreaterThan(was.h);
    expect(placeOf(store, 'a')).toEqual({ x: 0, y: 0 });
  });

  it('holds the view within view.maxZoom, changed in place', async () => {
    const { editor } = await s.open(DOC, { feel: { view: { maxZoom: 2 } } });
    expect(editor.zoomLimits().max).toBe(2);
    editor.viewport.zoomTo(6);
    expect(editor.viewport.get().zoom).toBe(2);
    editor.setFeel({ view: { maxZoom: 5 } });
    expect(editor.zoomLimits().max).toBe(5);
    editor.viewport.zoomTo(6);
    expect(editor.viewport.get().zoom).toBe(5);
  });

  it('hides the outline under the pointer with hover.outline off', async () => {
    const { editor } = await s.open(DOC);
    hover(editor, middle(editor, 'a'));
    expect(editor.getOverlay().hover).not.toBeNull();
    editor.setFeel({ hover: { outline: false } });
    hover(editor, middle(editor, 'b'));
    expect(editor.getOverlay().hover).toBeNull();
  });
});

describe('feel for a finger', () => {
  it('takes touch.longPress before a resting finger is a long press', async () => {
    const { editor } = await s.open(DOC, {
      feel: { touch: { longPress: 200 } },
    });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const asked: unknown[] = [];
      editor.onContextMenu(r => asked.push(r));
      s.pointer(editor, s.svg(), 'pointerdown', middle(editor, 'b'), {
        pointerType: 'touch',
      });
      vi.advanceTimersByTime(150);
      expect(asked).toHaveLength(0);
      vi.advanceTimersByTime(60);
      expect(asked).toHaveLength(1);
      s.pointer(editor, window, 'pointerup', middle(editor, 'b'), {
        pointerType: 'touch',
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
