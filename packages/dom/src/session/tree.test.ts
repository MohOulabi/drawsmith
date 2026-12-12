// @vitest-environment happy-dom
import type { DiagramDoc, EdgePath, Rect } from '@drawsmith/core';
import { moveBy } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

// A tree document in the editor behaves as a graph document does: laid out
// once by the tree layout with its places written in, then moved, resized
// and connected freely, and laid out again as a tree by Auto layout.

/* A small org chart: one head, two leads, five reports. */
const ORG: DiagramDoc = {
  version: 1,
  kind: 'org',
  nodes: [
    { id: 'head', label: 'Head' },
    { id: 'a', label: 'Lead A' },
    { id: 'b', label: 'Lead B' },
    { id: 'a1', label: 'A one' },
    { id: 'a2', label: 'A two' },
    { id: 'a3', label: 'A three' },
    { id: 'b1', label: 'B one' },
    { id: 'b2', label: 'B two' },
  ],
  edges: [
    { id: 'ha', from: 'head', to: 'a', toHead: 'none' },
    { id: 'hb', from: 'head', to: 'b', toHead: 'none' },
    { id: 'a1e', from: 'a', to: 'a1', toHead: 'none' },
    { id: 'a2e', from: 'a', to: 'a2', toHead: 'none' },
    { id: 'a3e', from: 'a', to: 'a3', toHead: 'none' },
    { id: 'b1e', from: 'b', to: 'b1', toHead: 'none' },
    { id: 'b2e', from: 'b', to: 'b2', toHead: 'none' },
  ],
};

const s = setUpSessions();

function box(editor: EditorSession, id: string): Rect | undefined {
  return editor.getGeometry()?.nodes.find(n => n.id === id);
}

function path(editor: EditorSession, id: string): EdgePath | undefined {
  return editor.getGeometry()?.edges.find(e => e.id === id);
}

describe('a tree document in the editor', () => {
  it('is laid out as a tree once, with its places written in', async () => {
    const { store, editor } = await s.open(ORG);
    const doc = store.getState().doc;
    expect(doc.nodes.every(n => n.x !== undefined)).toBe(true);
    expect(store.getState().canUndo).toBe(false);
    // Rows, and the lines from the head sharing their stem.
    expect(box(editor, 'a')?.y).toBe(box(editor, 'b')?.y);
    expect(box(editor, 'a1')?.y).toBe(box(editor, 'b2')?.y);
    const ha = path(editor, 'ha')?.points;
    const hb = path(editor, 'hb')?.points;
    expect(ha?.slice(0, 2)).toEqual(hb?.slice(0, 2));
  });

  it('moves a node freely and keeps the lines it does not touch', async () => {
    const { store, editor } = await s.open(ORG);
    const kept = JSON.stringify(path(editor, 'a1e'));
    const before = box(editor, 'b2') as Rect;
    store.run(moveBy, { ids: ['b2'], by: { x: 300, y: 120 } });
    await vi.waitFor(() => expect(box(editor, 'b2')?.x).toBe(before.x + 300));
    s.runFrames();
    expect(box(editor, 'b2')?.y).toBe(before.y + 120);
    // The line to a1 had nothing to do with it.
    expect(JSON.stringify(path(editor, 'a1e'))).toBe(kept);
  });

  it('is laid out as a tree again by Auto layout', async () => {
    const { store, editor } = await s.open(ORG);
    const fresh = JSON.stringify(editor.getGeometry()?.nodes);
    store.run(moveBy, { ids: ['a2', 'b'], by: { x: 250, y: 90 } });
    await vi.waitFor(() =>
      expect(JSON.stringify(editor.getGeometry()?.nodes)).not.toBe(fresh)
    );
    expect(editor.perform({ type: 'command', name: 'autoLayout' })).toBe(true);
    await vi.waitFor(() => expect(editor.isBusy()).toBe(false));
    await vi.waitFor(() =>
      expect(JSON.stringify(editor.getGeometry()?.nodes)).toBe(fresh)
    );
  });

  it('stacks leaves when asked', async () => {
    const { editor } = await s.open(ORG, { stackLeavesOver: 2 });
    // Three reports under A stand in a column; two under B stay in a row.
    expect(box(editor, 'a1')?.x).toBe(box(editor, 'a3')?.x);
    expect((box(editor, 'a3')?.y ?? 0) > (box(editor, 'a1')?.y ?? 0)).toBe(
      true
    );
    expect(box(editor, 'b1')?.y).toBe(box(editor, 'b2')?.y);
  });
});
