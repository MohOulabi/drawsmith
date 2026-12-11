// @vitest-environment happy-dom
/* A lifeline's header dragged above the top row, and the first lifeline
   dragged out past the first one's place: nothing holds it at the edge of
   the diagram. It goes where the pointer takes it, the region round it
   grows to hold it, and everything else stays where it is drawn, in one
   undo step; in a whole sequence document as in a region on a canvas.
   Up and Down take a selected header up and down as a drag does. */

import type { DiagramDoc, NodeBox } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const s = setUpSessions();

const SEQ: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Web app', shape: 'lifeline' },
    { id: 'b', label: 'API', shape: 'lifeline' },
    { id: 'c', label: 'Payments', shape: 'lifeline' },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'order' },
    { id: 'm1', from: 'b', to: 'c', variant: 'message', label: 'charge' },
    { id: 'm2', from: 'c', to: 'a', variant: 'message', label: 'receipt' },
  ],
};

const CANVAS: DiagramDoc = {
  version: 1,
  groups: [{ id: 'seq', frame: false, layout: { name: 'sequence' } }],
  nodes: [
    { id: 'box', label: 'Box', x: -360, y: 0, w: 120, h: 60 },
    ...SEQ.nodes.map(n => ({ ...n, group: 'seq' })),
  ],
  edges: SEQ.edges,
};

function box(editor: EditorSession, id: string): NodeBox {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  return b;
}

const middle = (b: NodeBox) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

const steps = (store: DiagramStore) => store.getState().history.undo.length;

const lineY = (editor: EditorSession, id: string) =>
  editor.getGeometry()?.edges.find(e => e.id === id)?.points[0]?.y;

/** Every drawn box and line but `id`'s, to compare before and after. */
function rest(editor: EditorSession, id: string) {
  const g = editor.getGeometry();
  return {
    nodes: g?.nodes
      .filter(n => n.id !== id)
      .map(n => ({ id: n.id, x: n.x, y: n.y, w: n.w, h: n.h })),
    lines: ['m0', 'm1', 'm2'].map(m => lineY(editor, m)),
  };
}

for (const [name, doc] of [
  ['a sequence document', SEQ],
  ['a sequence region', CANVAS],
] as const) {
  describe(`no wall round ${name}`, () => {
    it('takes a header above the top row, the rest staying', async () => {
      const { store, editor } = await s.open(doc);
      s.runFrames();
      const b0 = box(editor, 'b');
      const others = rest(editor, 'b');
      const region0 = editor.getGeometry()?.regions?.[0];
      const before = steps(store);
      const at = middle(b0);
      s.drag(editor, at, { x: at.x, y: at.y - 70 });
      s.runFrames();
      const b1 = box(editor, 'b');
      expect(b1.y).toBeCloseTo(b0.y - 70, 0);
      expect(b1.x).toBe(b0.x);
      expect(rest(editor, 'b')).toEqual(others);
      expect(steps(store)).toBe(before + 1);
      if (region0) {
        const region1 = editor.getGeometry()?.regions?.[0];
        expect(region1?.y).toBeLessThanOrEqual(b1.y);
        expect(region1?.y).toBeLessThan(region0.y);
      }
      store.undo();
      s.runFrames();
      expect(store.getState().doc.nodes.find(n => n.id === 'b')?.drop).toBe(
        undefined
      );
      await vi.waitFor(() => expect(box(editor, 'b').y).toBe(b0.y));
      editor.destroy();
    });

    it('takes a header up past the top row by the arrow keys, the rest staying', async () => {
      const { store, editor } = await s.open(doc);
      s.runFrames();
      const b0 = box(editor, 'b');
      const others = rest(editor, 'b');
      store.select(['b']);
      s.runFrames();
      for (let i = 0; i < 3; i++) {
        s.key('ArrowUp', { shiftKey: true });
        s.runFrames();
      }
      await vi.waitFor(() => expect(box(editor, 'b').y).toBeLessThan(b0.y));
      const node = store.getState().doc.nodes.find(n => n.id === 'b');
      expect(node?.drop).toBeLessThan(0);
      expect(box(editor, 'b').y).toBe(b0.y + (node?.drop ?? 0));
      expect(rest(editor, 'b')).toEqual(others);
      s.key('ArrowDown');
      s.runFrames();
      await vi.waitFor(() =>
        expect(store.getState().doc.nodes.find(n => n.id === 'b')?.drop).toBe(
          (node?.drop ?? 0) + 1
        )
      );
      editor.destroy();
    });

    it('takes the first lifeline out to the left, the rest staying', async () => {
      const { store, editor } = await s.open(doc);
      s.runFrames();
      const a0 = box(editor, 'a');
      const others = rest(editor, 'a');
      const at = middle(a0);
      s.drag(editor, at, { x: at.x - 90, y: at.y });
      s.runFrames();
      const a1 = box(editor, 'a');
      expect(a1.x).toBeCloseTo(a0.x - 90, 0);
      expect(a1.y).toBe(a0.y);
      expect(rest(editor, 'a')).toEqual(others);
      expect(store.getState().doc.nodes.map(n => n.id)).toEqual(
        doc.nodes.map(n => n.id)
      );
      editor.destroy();
    });
  });
}
