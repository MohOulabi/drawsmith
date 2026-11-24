// @vitest-environment happy-dom
import type { DiagramDoc, Rect } from '@drawsmith/core';
import { describe, expect, it, vi } from 'vitest';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

// Tidying up from the session: straightened where it is, at once, with
// the drawn boxes and frame titles, gliding there, as one undo step.

/* A row a, b, c, crooked; d and e in a frame, e nudged off d's level; f
   bent to g, both out of the way. */
const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [{ id: 'g', label: 'Group' }],
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 200, y: 6 },
    { id: 'c', label: 'C', x: 400, y: 0 },
    { id: 'd', label: 'D', x: 0, y: 300, group: 'g' },
    { id: 'e', label: 'E', x: 200, y: 304, group: 'g' },
    { id: 'f', label: 'F', x: 800, y: 600 },
    { id: 'h', label: 'H', x: 1000, y: 800 },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'de', from: 'd', to: 'e' },
    { id: 'fh', from: 'f', to: 'h', waypoints: [{ x: 1100, y: 640 }] },
  ],
};

const s = setUpSessions();

function box(editor: EditorSession, id: string): Rect | undefined {
  return editor.getGeometry()?.nodes.find(n => n.id === id);
}

describe('tidying up', () => {
  it('straightens at once, glides, keeps untouched routes, as one undo step', async () => {
    const { store, editor } = await s.open(DOC);
    const route = editor.getGeometry()?.edges.find(e => e.id === 'fh');
    const was = JSON.stringify(store.getState().doc);
    expect(editor.perform({ type: 'command', name: 'tidy' })).toBe(true);
    // Written at once: nothing is laid out in the background.
    expect(editor.isBusy()).toBe(false);
    const doc = store.getState().doc;
    const y = (id: string) => doc.nodes.find(n => n.id === id)?.y;
    expect([y('a'), y('b'), y('c')]).toEqual([0, 0, 0]);
    expect(y('d')).toBe(y('e'));
    expect(doc.nodes.find(n => n.id === 'e')?.group).toBe('g');
    await vi.waitFor(() => expect(box(editor, 'b')?.y).toBe(0));
    // b glides from where it was; f, untouched, does not, and its bent
    // route is kept as drawn.
    const glide = editor.getGlide();
    expect(glide?.from.get('b')).toMatchObject({ y: 6 });
    expect(glide?.from.has('f')).toBe(false);
    expect(editor.getGeometry()?.edges.find(e => e.id === 'fh')).toEqual(route);
    // A second tidy has nothing to do.
    expect(editor.perform({ type: 'command', name: 'tidy' })).toBe(false);
    store.undo();
    expect(JSON.stringify(store.getState().doc)).toBe(was);
    expect(store.getState().canUndo).toBe(false);
  });

  it('straightens only the selection', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['d', 'e']);
    expect(editor.perform({ type: 'command', name: 'tidySelection' })).toBe(
      true
    );
    const doc = store.getState().doc;
    const at = (id: string) => {
      const n = doc.nodes.find(x => x.id === id);
      return [n?.x, n?.y];
    };
    expect(at('b')).toEqual([200, 6]);
    expect(at('d')?.[1]).toBe(at('e')?.[1]);
  });
});
