// @vitest-environment happy-dom
/* A host's own element taking over a control of the canvas: its press
   handed to the gesture behind the control leaves the document as the
   same drag on the library's own control does, by mouse and by finger,
   with the overlay shown or off; and a command run live from a control
   of the host's own is one undo step. */

import type { DiagramDoc, Point } from '@drawsmith/core';
import type { resize } from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import {
  EDITED_TIMELINE,
  timelineDoc,
} from '../../../core/src/kinds/test-timeline';
import type { EditorOptions, EditorSession } from './session';
import type { BeginAction, BeginItems } from './takeover';
import { setUpSessions } from './test-session';

const s = setUpSessions();

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 60 },
    { id: 'b', label: 'B', x: 300, y: 240, w: 120, h: 60 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

/** A button of the host's, outside the svg, that hands its press on. */
function knob<A extends BeginAction>(
  editor: EditorSession,
  action: A,
  item: () => BeginItems[A],
  took: boolean[] = []
): HTMLButtonElement {
  const button = document.createElement('button');
  button.addEventListener('pointerdown', e =>
    took.push(editor.begin(action, item(), e))
  );
  document.body.append(button);
  return button;
}

/** A press on `on` at canvas point `from`, moved by `by` in five frames
 *  and let go, the fields of `init` on every event. */
function dragFrom(
  editor: EditorSession,
  on: EventTarget,
  from: Point,
  by: Point,
  init: PointerEventInit = {}
): void {
  s.pointer(editor, on, 'pointerdown', from, init);
  for (let i = 1; i <= 5; i++) {
    const p = { x: from.x + (by.x * i) / 5, y: from.y + (by.y * i) / 5 };
    s.pointer(editor, window, 'pointermove', p, init);
    s.runFrames();
  }
  s.pointer(editor, window, 'pointerup', {
    x: from.x + by.x,
    y: from.y + by.y,
  });
  s.runFrames();
}

/** The documents a drag on the library's control and on the host's
 *  element leave, each in a fresh session prepared by `ready`. */
async function both(
  doc: DiagramDoc,
  ready: (editor: EditorSession) => void,
  run: (editor: EditorSession, on: EventTarget | null) => void,
  host: (editor: EditorSession) => EventTarget,
  options: Partial<EditorOptions> = {}
): Promise<{ library: DiagramDoc; hosted: DiagramDoc }> {
  const a = await s.open(doc, options);
  ready(a.editor);
  s.runFrames();
  run(a.editor, null);
  const library = a.store.getState().doc;
  a.editor.destroy();
  const b = await s.open(doc, options);
  ready(b.editor);
  s.runFrames();
  run(b.editor, host(b.editor));
  return { library, hosted: b.store.getState().doc };
}

const node = (d: DiagramDoc, id: string) => d.nodes.find(n => n.id === id);

describe("a host's element taking over a control", () => {
  it('resizes as the handle does, from anywhere, by mouse and by finger', async () => {
    for (const pointerType of ['mouse', 'touch'] as const) {
      let handle: Point = { x: 0, y: 0 };
      const by = { x: 40, y: 30 };
      const out = await both(
        DOC,
        editor => {
          editor.store.select(['a']);
          s.runFrames();
          const h = editor.getOverlay().handles.find(m => m.handle === 'se');
          if (h) handle = { x: h.x, y: h.y };
        },
        (editor, on) =>
          dragFrom(
            editor,
            on ?? s.svg(),
            on ? { x: 600, y: 500 } : handle,
            by,
            { pointerType }
          ),
        editor => knob(editor, 'resize', () => ({ handle: 'se' }))
      );
      expect(node(out.library, 'a')).toMatchObject({ w: 160, h: 90 });
      expect(out.hosted).toEqual(out.library);
      // With the handles off, the host's element still resizes, and the
      // handles stay undrawn.
      const off = await s.open(DOC, { overlays: { resizeHandles: false } });
      off.store.select(['a']);
      s.runFrames();
      expect(off.editor.getOverlay().handles).toEqual([]);
      const button = knob(off.editor, 'resize', () => ({ handle: 'se' }));
      dragFrom(off.editor, button, { x: 600, y: 500 }, by, { pointerType });
      expect(off.store.getState().doc).toEqual(out.library);
      expect(off.editor.getOverlay().handles).toEqual([]);
      off.editor.destroy();
    }
  });

  it('turns as the rotate handle does, from further out on the same line', async () => {
    let h: Point = { x: 0, y: 0 };
    const centre = { x: 60, y: 30 };
    const out = await both(
      DOC,
      editor => {
        editor.store.select(['a']);
        s.runFrames();
        const r = editor.getOverlay().rotate;
        if (r) h = { x: r.x, y: r.y };
      },
      (editor, on) => {
        // The pointer swings a quarter turn about the centre.
        const from = on
          ? {
              x: centre.x + 2 * (h.x - centre.x),
              y: centre.y + 2 * (h.y - centre.y),
            }
          : h;
        const r = { x: from.x - centre.x, y: from.y - centre.y };
        const to = { x: centre.x - r.y, y: centre.y + r.x };
        dragFrom(editor, on ?? s.svg(), from, {
          x: to.x - from.x,
          y: to.y - from.y,
        });
      },
      editor => knob(editor, 'rotate', () => ({}))
    );
    expect(node(out.library, 'a')?.angle).toBe(90);
    expect(out.hosted).toEqual(out.library);
  });

  it('connects from a point as the connection point does', async () => {
    let port: Point = { x: 0, y: 0 };
    const out = await both(
      { ...DOC, edges: [] },
      editor => {
        editor.store.select(['a']);
        s.runFrames();
        const p = editor
          .getOverlay()
          .connect?.ports.find(q => q.id === 'a' && q.port === 'right');
        if (p) port = { x: p.x, y: p.y };
      },
      (editor, on) => {
        const to = { x: 360, y: 270 };
        dragFrom(editor, on ?? s.svg(), port, {
          x: to.x - port.x,
          y: to.y - port.y,
        });
      },
      editor => knob(editor, 'connect', () => ({ id: 'a', port: 'right' }))
    );
    expect(out.library.edges).toHaveLength(1);
    expect(out.library.edges[0]).toMatchObject({ from: 'a', to: 'b' });
    expect(out.hosted).toEqual(out.library);
  });

  it('moves an end of a line to another box as its end handle does', async () => {
    const three: DiagramDoc = {
      ...DOC,
      nodes: [
        ...DOC.nodes,
        { id: 'c', label: 'C', x: 600, y: 240, w: 120, h: 60 },
      ],
    };
    let end: Point = { x: 0, y: 0 };
    const out = await both(
      three,
      editor => {
        editor.store.select(['ab']);
        s.runFrames();
        const h = editor.getOverlay().connect?.ends.find(m => m.end === 'to');
        if (h) end = { x: h.x, y: h.y };
      },
      (editor, on) => {
        const to = { x: 660, y: 270 };
        dragFrom(editor, on ?? s.svg(), end, {
          x: to.x - end.x,
          y: to.y - end.y,
        });
      },
      editor => knob(editor, 'reconnect', () => ({ end: 'to' as const }))
    );
    expect(out.library.edges[0]).toMatchObject({ from: 'a', to: 'c' });
    expect(out.hosted).toEqual(out.library);
  });

  it('bends a line as its middle handle does', async () => {
    let bend: Point = { x: 0, y: 0 };
    let index = 0;
    const out = await both(
      DOC,
      editor => {
        editor.store.select(['ab']);
        s.runFrames();
        // The middle of the upright stretch, which slides sideways.
        const b = editor
          .getOverlay()
          .bends.find(m => m.middle && m.index === 1);
        if (b) {
          bend = { x: b.x, y: b.y };
          index = b.index;
        }
      },
      (editor, on) =>
        dragFrom(editor, on ?? s.svg(), on ? { x: 700, y: 50 } : bend, {
          x: -40,
          y: 0,
        }),
      editor => knob(editor, 'bend', () => ({ index, type: 'middle' as const }))
    );
    expect(out.library.edges[0]?.waypoints?.length).toBeGreaterThan(0);
    expect(out.hosted).toEqual(out.library);
  });

  it("starts a kind's own move from its grip", async () => {
    const doc = timelineDoc();
    const milestone: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map(n =>
        n.id === 'launch' ? { ...n, shape: 'diamond' as const } : n
      ),
    };
    let grip: Point = { x: 0, y: 0 };
    const out = await both(
      milestone,
      editor => {
        editor.store.select(['launch']);
        s.runFrames();
        const h = editor
          .getOverlay()
          .kindHandles.find(m => m.name === 'shiftMilestone');
        if (h) grip = { x: h.x, y: h.y };
      },
      (editor, on) => dragFrom(editor, on ?? s.svg(), grip, { x: 20, y: 0 }),
      editor =>
        knob(editor, 'move', () => ({ id: 'launch', name: 'shiftMilestone' })),
      { kinds: [EDITED_TIMELINE] }
    );
    expect(node(out.library, 'launch')?.meta?.shift).toBe(20);
    expect(out.hosted).toEqual(out.library);
  });

  it('gives Escape to the drag and takes the press only once', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['a']);
    s.runFrames();
    const took: boolean[] = [];
    const button = knob(editor, 'resize', () => ({ handle: 'se' }), took);
    const before = store.getState().doc;
    s.pointer(editor, button, 'pointerdown', { x: 600, y: 500 });
    expect(took).toEqual([true]);
    expect(document.activeElement).toBe(s.svg());
    s.pointer(editor, window, 'pointermove', { x: 640, y: 530 });
    s.runFrames();
    expect(node(store.getState().doc, 'a')?.w).toBe(160);
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
    );
    s.pointer(editor, window, 'pointerup', { x: 640, y: 530 });
    s.runFrames();
    expect(store.getState().doc).toEqual(before);
    // Nothing selected that has handles: nothing takes the press.
    store.select([]);
    s.runFrames();
    s.pointer(editor, button, 'pointerdown', { x: 600, y: 500 });
    s.pointer(editor, window, 'pointerup', { x: 600, y: 500 });
    expect(took).toEqual([true, false]);
  });
});

describe('a command run live', () => {
  it('shows each update and is one undo step', async () => {
    const { store, editor } = await s.open(DOC);
    const live = editor.live<Parameters<typeof resize>[1]>('resize');
    expect(live?.open).toBe(true);
    // One at a time.
    expect(editor.live('resize')).toBeNull();
    for (const w of [130, 150, 170]) {
      live?.update({ id: 'a', box: { x: 0, y: 0, w, h: 60 } });
      s.runFrames();
      expect(node(store.getState().doc, 'a')?.w).toBe(w);
    }
    live?.commit();
    expect(live?.open).toBe(false);
    expect(node(store.getState().doc, 'a')?.w).toBe(170);
    store.undo();
    expect(store.getState().doc).toEqual(DOC);
  });

  it('takes every update back when cancelled, and knows no other names', async () => {
    const { store, editor } = await s.open(DOC);
    expect(editor.live('noSuchCommand')).toBeNull();
    const live = editor.live('resize');
    live?.update({ id: 'a', box: { x: 0, y: 0, w: 200, h: 60 } });
    s.runFrames();
    live?.cancel();
    s.runFrames();
    expect(store.getState().doc).toEqual(DOC);
    expect(store.getState().canUndo).toBe(false);
  });
});
