// @vitest-environment happy-dom
import { type DiagramDoc, defineKind, type Point } from '@drawsmith/core';
import { describe, expect, it } from 'vitest';
import { EMPTY_OVERLAY } from './overlay';
import { OVERLAY_NAMES, resolveOverlays, shownConnect } from './overlays';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

// Which overlays are on: one that is off is not in the overlay the
// session hands out and takes no press, from the start or from
// `setOverlays`, and everything not named stays as it is.

const s = setUpSessions();

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 160, h: 80 },
    { id: 'b', label: 'B', x: 0, y: 300, w: 160, h: 80 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

function boxOf(editor: EditorSession, id: string) {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`${id} is not drawn`);
  return b;
}

function press(editor: EditorSession, at: Point): void {
  s.pointer(editor, s.svg(), 'pointerdown', at);
  s.pointer(editor, window, 'pointerup', at);
  s.runFrames();
}

describe('the overlays a session is told are on', () => {
  it('are all on when nothing is said, as one shared answer', () => {
    expect(resolveOverlays(undefined)).toBe(resolveOverlays({}));
    expect(resolveOverlays({ regions: true })).toBe(resolveOverlays({}));
    const some = resolveOverlays({ regions: false });
    for (const name of OVERLAY_NAMES)
      expect(some[name]).toBe(name !== 'regions');
  });

  it('draws what it drew before when none is off', async () => {
    const { store, editor } = await s.open(DOC, { overlays: {} });
    store.select(['a']);
    s.runFrames();
    const o = editor.getOverlay();
    expect(o.selection.map(x => x.id)).toEqual(['a']);
    expect(o.handles.length).toBe(8);
    expect(o.rotate?.id).toBe('a');
    expect(o.connect?.ports.length).toBe(4);
  });

  it('leaves resize handles out and takes no press where one stood', async () => {
    const { store, editor } = await s.open(DOC, {
      overlays: { resizeHandles: false },
    });
    store.select(['a']);
    s.runFrames();
    expect(editor.getOverlay().handles).toEqual([]);
    // The rest of the selection's overlay is as it was.
    expect(editor.getOverlay().selection.length).toBe(1);
    expect(editor.getOverlay().rotate?.id).toBe('a');
    // Where the south-east handle stands when it is on.
    editor.setOverlays(undefined);
    const se = editor.getOverlay().handles.find(h => h.handle === 'se');
    if (!se) throw new Error('no handle');
    editor.setOverlays({ resizeHandles: false });
    const before = boxOf(editor, 'a');
    s.drag(editor, { x: se.x, y: se.y }, { x: se.x + 60, y: se.y + 40 });
    s.runFrames();
    expect(boxOf(editor, 'a').w).toBe(before.w);
    expect(boxOf(editor, 'a').h).toBe(before.h);
    // On again, the same drag resizes.
    editor.setOverlays({});
    store.select(['a']);
    s.runFrames();
    const again = editor.getOverlay().handles.find(h => h.handle === 'se');
    if (!again) throw new Error('no handle');
    s.drag(
      editor,
      { x: again.x, y: again.y },
      { x: again.x + 60, y: again.y + 40 }
    );
    s.runFrames();
    expect(boxOf(editor, 'a').w).toBeGreaterThan(before.w);
  });

  it('leaves connection points out, and a press where one stood draws no line', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['b']);
    s.runFrames();
    const point = editor
      .getOverlay()
      .connect?.ports.find(p => p.id === 'b' && p.port === 'right');
    if (!point) throw new Error('no point');
    editor.setOverlays({ connectPoints: false });
    expect(editor.getOverlay().connect?.ports ?? []).toEqual([]);
    const lines = store.getState().doc.edges.length;
    s.drag(
      editor,
      { x: point.x, y: point.y },
      { x: point.x + 200, y: point.y + 10 }
    );
    s.runFrames();
    expect(store.getState().doc.edges.length).toBe(lines);
    // Nothing is under the pointer there for a cursor or a hover either.
    s.pointer(editor, s.svg(), 'pointermove', { x: point.x, y: point.y });
    s.runFrames();
    expect(editor.getOverlay().pointed ?? null).toBeNull();
    // On again, the point is under the pointer.
    editor.setOverlays(undefined);
    store.select(['b']);
    s.runFrames();
    s.pointer(editor, s.svg(), 'pointermove', { x: point.x + 1, y: point.y });
    s.runFrames();
    expect(editor.getOverlay().pointed?.target).toEqual({
      kind: 'port',
      id: 'b',
      port: 'right',
    });
  });

  it('leaves the rotate handle and a line’s handles out with their presses', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['a']);
    s.runFrames();
    const turn = editor.getOverlay().rotate;
    if (!turn) throw new Error('no rotate handle');
    editor.setOverlays({ rotateHandle: false, lineHandles: false });
    expect(editor.getOverlay().rotate).toBeNull();
    s.drag(editor, { x: turn.x, y: turn.y }, { x: turn.x + 5, y: turn.y + 90 });
    s.runFrames();
    expect(boxOf(editor, 'a').angle ?? 0).toBe(0);
    store.select(['ab']);
    s.runFrames();
    const o = editor.getOverlay();
    expect(o.bends).toEqual([]);
    expect(o.connect?.ends ?? []).toEqual([]);
    // The line is still outlined as selected.
    expect(o.selection.map(x => x.id)).toEqual(['ab']);
  });

  it('draws no outline with the selection off, and still selects', async () => {
    const { store, editor } = await s.open(DOC, {
      overlays: { selection: false },
    });
    const a = boxOf(editor, 'a');
    press(editor, { x: a.x + a.w / 2, y: a.y + a.h / 2 });
    expect(store.getState().selection).toEqual(['a']);
    expect(editor.getOverlay().selection).toEqual([]);
    expect(editor.getOverlay().handles.length).toBe(8);
    s.pointer(editor, s.svg(), 'pointermove', { x: 80, y: 340 });
    s.runFrames();
    expect(editor.getOverlay().hover).toBeNull();
  });

  it('draws no rectangle with the marquee off, and the drag still selects', async () => {
    const { store, editor } = await s.open(DOC, {
      overlays: { marquee: false },
    });
    s.drag(editor, { x: -40, y: -40 }, { x: 220, y: 140 }, { release: false });
    s.runFrames();
    expect(editor.getOverlay().marquee).toBeNull();
    s.pointer(editor, window, 'pointerup', { x: 220, y: 140 });
    s.runFrames();
    expect(store.getState().selection).toEqual(['a']);
  });

  it('opens no text field with the field off', async () => {
    const { store, editor } = await s.open(DOC, {
      overlays: { textField: false },
    });
    store.select(['a']);
    s.runFrames();
    s.key('Enter');
    s.runFrames();
    expect(editor.getOverlay().field).toBeNull();
    editor.setOverlays({});
    s.key('Enter');
    s.runFrames();
    expect(editor.getOverlay().field?.id).toBe('a');
  });

  it('says which handle the pointer rests on and which a press holds', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['a']);
    s.runFrames();
    const se = editor.getOverlay().handles.find(h => h.handle === 'se');
    if (!se) throw new Error('no handle');
    s.pointer(editor, s.svg(), 'pointermove', { x: se.x, y: se.y });
    s.runFrames();
    expect(editor.getOverlay().pointed).toEqual({
      target: { kind: 'handle', id: 'a', handle: 'se' },
      pressed: false,
    });
    s.drag(
      editor,
      { x: se.x, y: se.y },
      { x: se.x + 30, y: se.y + 30 },
      { release: false }
    );
    s.runFrames();
    expect(editor.getOverlay().pointed).toMatchObject({
      target: { kind: 'handle', handle: 'se' },
      pressed: true,
    });
    s.pointer(editor, window, 'pointerup', { x: se.x + 30, y: se.y + 30 });
    s.runFrames();
    s.pointer(editor, s.svg(), 'pointermove', { x: 400, y: 200 });
    s.runFrames();
    expect(editor.getOverlay().pointed ?? null).toBeNull();
  });
});

describe('what connecting draws with overlays off', () => {
  const connect = {
    ports: [
      { id: 'a', port: 'top', x: 0, y: 0, active: false, hovered: false },
    ],
    ends: [],
    preview: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ],
    target: null,
    side: null,
    head: true,
    refused: null,
    slide: null,
  };
  const all = resolveOverlays(undefined);

  it('is the same object when all three are on', () => {
    expect(shownConnect(connect, all)).toBe(connect);
    expect(shownConnect(null, all)).toBeNull();
    expect(EMPTY_OVERLAY.connect).toBeNull();
  });

  it('keeps the points without the preview, and the preview without the points', () => {
    const noPreview = shownConnect(
      connect,
      resolveOverlays({ connectPreview: false })
    );
    expect(noPreview?.ports).toBe(connect.ports);
    expect(noPreview?.preview).toBeNull();
    const noPoints = shownConnect(
      connect,
      resolveOverlays({ connectPoints: false })
    );
    expect(noPoints?.ports).toEqual([]);
    expect(noPoints?.preview).toBe(connect.preview);
    expect(
      shownConnect(
        connect,
        resolveOverlays({ connectPoints: false, connectPreview: false })
      )
    ).toBeNull();
  });
});

describe('resize handles where the layout gives every node its size', () => {
  it('are left out, and shown again where the kind keeps sizes', async () => {
    const sized = (bySize: boolean) =>
      defineKind({ name: 'custom:sized', editing: { bySize } });
    const doc: DiagramDoc = { ...DOC, kind: 'custom:sized' };
    const { store, editor } = await s.open(doc, { kinds: [sized(false)] });
    store.select(['a']);
    s.runFrames();
    expect(editor.getOverlay().handles).toEqual([]);
    expect(editor.getOverlay().selection.length).toBe(1);
    editor.setDefinitions({ kinds: [sized(true)] });
    store.select([]);
    store.select(['a']);
    s.runFrames();
    expect(editor.getOverlay().handles.length).toBe(8);
  });
});
