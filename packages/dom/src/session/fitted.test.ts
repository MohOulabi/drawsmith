// @vitest-environment happy-dom
import type { DiagramDoc, Id, Point } from '@drawsmith/core';
import { describe, expect, it } from 'vitest';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const t = setUpSessions();

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 300, y: 0 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

function center(editor: EditorSession, id: Id): Point {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`${id} is not drawn`);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

describe('the fitted view', () => {
  it('stays fitted through presses and drags that move no view', async () => {
    const { editor } = await t.open(DOC);
    const view = editor.viewport.get();
    expect(editor.viewport.isFitted()).toBe(true);

    // A press on a node selects it.
    const a = center(editor, 'a');
    t.pointer(editor, t.svg(), 'pointerdown', a);
    t.pointer(editor, window, 'pointerup', a);
    t.runFrames();
    expect(editor.viewport.isFitted()).toBe(true);

    // A selection box drawn on the empty canvas.
    t.drag(editor, { x: -60, y: 120 }, { x: 420, y: 200 });
    expect(editor.viewport.isFitted()).toBe(true);

    // A node dragged away and back to where it was.
    t.pointer(editor, t.svg(), 'pointerdown', a);
    for (const x of [20, 40, 60, 40, 20, 0]) {
      t.pointer(editor, window, 'pointermove', { x: a.x + x, y: a.y });
      t.runFrames();
    }
    t.pointer(editor, window, 'pointerup', a);
    t.runFrames();
    expect(center(editor, 'a')).toEqual(a);
    expect(editor.viewport.get()).toEqual(view);
    expect(editor.viewport.isFitted()).toBe(true);
  });

  it('keeps the view and stops being fitted when the drawing grows', async () => {
    const { editor } = await t.open(DOC);
    const view = editor.viewport.get();
    const a = center(editor, 'a');
    t.drag(editor, a, { x: a.x, y: a.y + 400 });
    expect(editor.viewport.get()).toEqual(view);
    expect(editor.viewport.isFitted()).toBe(false);
  });
});
