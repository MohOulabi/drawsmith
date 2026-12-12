// @vitest-environment happy-dom
/* A host's layout in the editing session: the editor offers what the
   layout says it keeps, a document that names no layout is drawn by the
   host's default, and both reach a running session in place. */

import type { DiagramDoc, EdgePath, LayoutEngine } from '@drawsmith/core';
import { editingOf, layoutOf } from '@drawsmith/core/document';
import { setWaypoints } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const s = setUpSessions();

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', w: 100, h: 40 },
    { id: 'b', label: 'B', w: 100, h: 40 },
    { id: 'c', label: 'C', w: 100, h: 40 },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'bc', from: 'b', to: 'c' },
  ],
};

/** Nodes in a row, 300 apart, the line from `a` to `b` drawn as a bow of
 *  the layout's own. `editing` is what the layout says it keeps. */
function row(editing?: LayoutEngine['editing']): LayoutEngine {
  return {
    name: 'custom:row',
    ...(editing ? { editing } : {}),
    async run(d) {
      const bow: EdgePath = {
        id: 'ab',
        points: [
          { x: 100, y: 20 },
          { x: 200, y: -40 },
          { x: 300, y: 20 },
        ],
      };
      return {
        doc: {
          ...d,
          nodes: d.nodes.map((n, i) => ({ ...n, x: i * 300, y: 0 })),
        },
        edges: [bow],
      };
    },
  };
}

function xs(editor: EditorSession): number[] {
  return (editor.getGeometry()?.nodes ?? []).map(n => n.x);
}

function pathOf(editor: EditorSession, id: string) {
  return editor.getGeometry()?.edges.find(e => e.id === id)?.points;
}

describe("a host's layout in the editing session", () => {
  it('draws a document that names no layout, with its own line', async () => {
    const { store, editor } = await s.open(DOC, {
      layouts: [row({ byPosition: false, bends: false })],
      defaultLayout: 'custom:row',
    });
    expect(xs(editor)).toEqual([0, 300, 600]);
    expect(pathOf(editor, 'ab')).toEqual([
      { x: 100, y: 20 },
      { x: 200, y: -40 },
      { x: 300, y: 20 },
    ]);
    // The document was given no layout, and the store answers for it.
    const st = store.getState();
    expect(st.doc.layout).toBeUndefined();
    expect(layoutOf(st.doc, st)).toBe('custom:row');
  });

  it('offers no bends and writes no places where the layout keeps neither', async () => {
    const { store, editor } = await s.open(DOC, {
      layouts: [row({ byPosition: false, bends: false })],
      defaultLayout: 'custom:row',
    });
    const st = store.getState();
    expect(editingOf(st.doc, null, st)).toEqual({
      byPosition: false,
      bySize: false,
      model: 'custom:row',
      drawnAs: null,
      bends: false,
      ends: true,
    });
    // The layout places every node each time, so none is written.
    expect(st.doc.nodes.every(n => n.x === undefined)).toBe(true);
    store.select(['bc']);
    expect(editor.getOverlay().bends).toEqual([]);
    const set = store.run(setWaypoints, {
      id: 'bc',
      waypoints: [{ x: 450, y: 90 }],
    });
    expect(set.ok && set.changed).toBe(false);
  });

  it('offers bends and writes places where the layout says nothing', async () => {
    const { store, editor } = await s.open(DOC, {
      layouts: [row()],
      defaultLayout: { flowchart: 'custom:row' },
    });
    await vi.waitFor(() =>
      expect(store.getState().doc.nodes.map(n => n.x)).toEqual([0, 300, 600])
    );
    store.select(['bc']);
    expect(editor.getOverlay().bends.length).toBeGreaterThan(0);
  });

  it('takes another default in place, keeping the history', async () => {
    const layouts = [row({ byPosition: false, bends: false })];
    const { store, editor } = await s.open(DOC, {
      layouts,
      defaultLayout: { flowchart: 'custom:row' },
    });
    expect(xs(editor)).toEqual([0, 300, 600]);
    const before = store.getState().history;
    // One that says the same draws nothing again.
    const scene = editor.getScene();
    editor.setDefinitions({ defaultLayout: { flowchart: 'custom:row' } });
    expect(editor.getScene()).toBe(scene);
    // Without it the document is laid out layered, and edited as plain.
    editor.setDefinitions({ defaultLayout: undefined });
    await vi.waitFor(() => expect(xs(editor)).not.toEqual([0, 300, 600]));
    const st = store.getState();
    expect(st.defaultLayout).toBeUndefined();
    expect(layoutOf(st.doc, st)).toBe('layered');
    expect(editingOf(st.doc, null, st).bends).toBe(true);
    expect(st.history).toBe(before);
  });
});
