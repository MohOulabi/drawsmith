// @vitest-environment happy-dom
import type { DiagramDoc, Point, Rect } from '@drawsmith/core';
import type { OnResize, ResizeQuestion } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_LABELS } from '../labels';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

// The host's `onResize` through real pointer and key events on a session:
// a drag of a handle asks it every frame with the box at the press, a key
// that sizes every press, and what it answers is what the picture shows
// while the drag is held and what the step stores.

const s = setUpSessions();

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 40 },
    { id: 'b', label: 'B', x: 300, y: 0, w: 100, h: 40 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

function drawn(editor: EditorSession, id: string): Rect {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return { x: b.x, y: b.y, w: b.w, h: b.h };
}

const stored = (editor: EditorSession, id: string) => {
  const n = editor.store.getState().doc.nodes.find(m => m.id === id);
  return { x: n?.x, y: n?.y, w: n?.w, h: n?.h };
};

function handleAt(editor: EditorSession, handle: string): Point {
  const m = editor.getOverlay().handles.find(h => h.handle === handle);
  if (!m) throw new Error(`no ${handle} handle`);
  return { x: m.x, y: m.y };
}

function selectNow(editor: EditorSession, ids: string[]): void {
  editor.store.select(ids);
  s.runFrames();
}

/** Each box as the editor would have it, at most 160 wide. */
const narrow: OnResize = q =>
  Object.fromEntries(
    q.ids.map(id => {
      const b = q.to[id] as Rect;
      return [id, { ...b, w: Math.min(160, b.w) }];
    })
  );

describe('onResize on a handle drag', () => {
  it('asks every frame with the box at the press, and the outline shows what it keeps', async () => {
    const asked: ResizeQuestion[] = [];
    const { store, editor } = await s.open(DOC, {
      onResize: q => {
        asked.push(q);
        return narrow(q);
      },
    });
    selectNow(editor, ['a']);
    const from = handleAt(editor, 'e');
    s.drag(
      editor,
      from,
      { x: from.x + 200, y: from.y },
      { mod: true, release: false }
    );
    expect(asked.length).toBeGreaterThan(1);
    for (const q of asked) {
      expect(q.via).toBe('pointer');
      expect(q.ids).toEqual(['a']);
      expect(q.from).toEqual({ a: { x: 0, y: 0, w: 100, h: 40 } });
    }
    expect(asked.at(-1)?.to.a?.w).toBe(300);
    // While the drag is held the picture, and the handles round it, are
    // at the width the host keeps.
    expect(drawn(editor, 'a').w).toBe(160);
    expect(handleAt(editor, 'e').x).toBeLessThan(from.x + 100);
    s.dispatch(
      window,
      'pointerup',
      editor.viewport.toClient(from.x + 200, from.y)
    );
    s.runFrames();
    expect(stored(editor, 'a')).toEqual({ x: 0, y: 0, w: 160, h: 40 });
    // One undo step, as any drag.
    expect(store.undo()).toBe(true);
    expect(stored(editor, 'a').w).toBe(100);
    expect(store.getState().canUndo).toBe(false);
  });

  it('leaves a refused drag at the last size allowed, and says so once', async () => {
    const { store, editor } = await s.open(DOC, {
      onResize: q => ((q.to.a?.w ?? 0) > 150 ? false : q.to),
    });
    selectNow(editor, ['a']);
    const from = handleAt(editor, 'e');
    const announced: string[] = [];
    editor.subscribe(() => announced.push(editor.getAnnouncement()));
    s.drag(editor, from, { x: from.x + 200, y: from.y }, { mod: true });
    // Frames at 140 and 180 wide: the second was refused, and the rest.
    expect(stored(editor, 'a').w).toBe(140);
    // Said once, though three frames were refused.
    const said = announced.filter(
      (a, i) => a === DEFAULT_LABELS.resizeRefused && announced[i - 1] !== a
    );
    expect(said).toHaveLength(1);
    // A drag refused from its first frame stores nothing.
    store.undo();
    const before = JSON.stringify(store.getState().doc);
    store.setPolicy({ onResize: () => false });
    selectNow(editor, ['a']);
    const again = handleAt(editor, 'e');
    s.drag(editor, again, { x: again.x + 200, y: again.y }, { mod: true });
    expect(JSON.stringify(store.getState().doc)).toBe(before);
  });

  it('asks a resize of several together about each part', async () => {
    const asked: ResizeQuestion[] = [];
    const { editor } = await s.open(DOC, {
      onResize: q => {
        asked.push(q);
        return narrow(q);
      },
    });
    selectNow(editor, ['a', 'b']);
    const from = handleAt(editor, 'e');
    s.drag(editor, from, { x: from.x + 400, y: from.y }, { mod: true });
    const q = asked.at(-1);
    expect(q?.via).toBe('pointer');
    expect(q?.ids).toEqual(['a', 'b']);
    expect(q?.from.b).toEqual({ x: 300, y: 0, w: 100, h: 40 });
    expect(stored(editor, 'a').w).toBe(160);
    expect(stored(editor, 'b').w).toBe(160);
  });

  it('takes the editor own size when it throws, warning once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { editor } = await s.open(DOC, {
      onResize: () => {
        throw new Error('broken');
      },
    });
    selectNow(editor, ['a']);
    const from = handleAt(editor, 'e');
    s.drag(editor, from, { x: from.x + 60, y: from.y }, { mod: true });
    expect(stored(editor, 'a').w).toBe(160);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

describe('onResize on the keys that size', () => {
  it('asks each press as keys, lands on a grid of the host own, and says a refusal', async () => {
    const via: string[] = [];
    const { store, editor } = await s.open(DOC, {
      onResize: q => {
        via.push(q.via);
        return Object.fromEntries(
          q.ids.map(id => {
            const b = q.to[id] as Rect;
            return [id, { ...b, w: Math.ceil(b.w / 25) * 25 }];
          })
        );
      },
    });
    selectNow(editor, ['a']);
    s.key('ArrowRight', { ctrlKey: true });
    s.key('ArrowRight', { ctrlKey: true });
    s.runFrames();
    expect(stored(editor, 'a').w).toBe(150);
    expect(new Set(via)).toEqual(new Set(['keys']));
    store.setPolicy({ onResize: () => false });
    s.key('Escape');
    selectNow(editor, ['a']);
    const view = editor.viewport.get();
    s.key('ArrowRight', { ctrlKey: true });
    s.runFrames();
    expect(stored(editor, 'a').w).toBe(150);
    expect(editor.getAnnouncement()).toBe(DEFAULT_LABELS.resizeRefused);
    expect(editor.viewport.get()).toEqual(view);
  });
});
