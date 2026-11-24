// @vitest-environment happy-dom
/* Auto layout under a host's layout: it runs that layout again and writes
   its places, a locked node stays and the rest is laid out round it, and
   a layout that sets every place itself leaves Auto layout nothing to
   do, since the session lays out again after each change. */

import type { DiagramDoc, EdgePath, LayoutEngine } from '@drawsmith/core';
import { moveBy } from '@drawsmith/core/edit';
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

/** Nodes in a row from the origin, 300 apart, the line from `a` to `b` a
 *  bow of the layout's own. Like an adapter over a layout library, it
 *  lays everything out afresh each time and then moves the result so that
 *  the nodes in the drawing before are, on average, where they were. */
function row(editing?: LayoutEngine['editing']): LayoutEngine {
  return {
    name: 'custom:row',
    ...(editing ? { editing } : {}),
    async run(d, { sizes, previous }) {
      const shown = sizes.nodes.map(n => n.id);
      const at = new Map(shown.map((id, i) => [id, i * 300]));
      let dx = 0;
      let dy = 0;
      let count = 0;
      for (const was of previous?.nodes ?? []) {
        const x = at.get(was.id);
        if (x === undefined) continue;
        dx += was.x - x;
        dy += was.y;
        count++;
      }
      if (count > 0) {
        dx = Math.round(dx / count);
        dy = Math.round(dy / count);
      }
      const a = at.get('a');
      const b = at.get('b');
      const bow: EdgePath[] =
        a === undefined || b === undefined
          ? []
          : [
              {
                id: 'ab',
                points: [
                  { x: a + 100 + dx, y: 20 + dy },
                  { x: (a + b + 100) / 2 + dx, y: -40 + dy },
                  { x: b + dx, y: 20 + dy },
                ],
              },
            ];
      return {
        doc: {
          ...d,
          nodes: d.nodes.map(n => {
            const x = at.get(n.id);
            return x === undefined ? n : { ...n, x: x + dx, y: dy };
          }),
        },
        edges: bow,
      };
    },
  };
}

function places(editor: EditorSession): [string, number, number][] {
  return (editor.getGeometry()?.nodes ?? []).map(n => [n.id, n.x, n.y]);
}

function pathOf(editor: EditorSession, id: string) {
  return editor.getGeometry()?.edges.find(e => e.id === id)?.points;
}

async function autoLayout(editor: EditorSession): Promise<void> {
  expect(editor.perform({ type: 'command', name: 'autoLayout' })).toBe(true);
  await vi.waitFor(() => expect(editor.isBusy()).toBe(false));
}

describe("Auto layout under a host's layout", () => {
  it('runs the layout again and writes its places, with its own line', async () => {
    const { store, editor } = await s.open(DOC, {
      layouts: [row()],
      defaultLayout: 'custom:row',
    });
    await vi.waitFor(() =>
      expect(store.getState().doc.nodes.map(n => n.x)).toEqual([0, 300, 600])
    );
    // A person drags two nodes away. Their lines are the router's now.
    store.run(moveBy, { ids: ['a', 'c'], by: { x: 40, y: 260 } });
    await vi.waitFor(() =>
      expect(places(editor)).toEqual([
        ['a', 40, 260],
        ['b', 300, 0],
        ['c', 640, 260],
      ])
    );
    expect(pathOf(editor, 'ab')?.[1]?.y).not.toBe(-40);

    await autoLayout(editor);
    await vi.waitFor(() =>
      expect(places(editor)).toEqual([
        ['a', 0, 0],
        ['b', 300, 0],
        ['c', 600, 0],
      ])
    );
    expect(store.getState().doc.nodes.map(n => [n.x, n.y])).toEqual([
      [0, 0],
      [300, 0],
      [600, 0],
    ]);
    expect(pathOf(editor, 'ab')).toEqual([
      { x: 100, y: 20 },
      { x: 200, y: -40 },
      { x: 300, y: 20 },
    ]);
    // One undo step puts the dragged nodes back.
    store.undo();
    expect(store.getState().doc.nodes.map(n => n.y)).toEqual([260, 0, 260]);
  });

  it('leaves a locked node where it is and lays the rest out round it', async () => {
    const doc: DiagramDoc = {
      ...DOC,
      nodes: [
        { id: 'a', label: 'A', w: 100, h: 40, x: 10, y: 400 },
        { id: 'b', label: 'B', w: 100, h: 40, x: 1000, y: 500, locked: true },
        { id: 'c', label: 'C', w: 100, h: 40, x: 50, y: 90 },
      ],
    };
    const { store, editor } = await s.open(doc, {
      layouts: [row()],
      defaultLayout: 'custom:row',
    });
    await autoLayout(editor);
    // The row is where the locked node is: `b` at its own place, and the
    // others 300 either side of it.
    await vi.waitFor(() =>
      expect(store.getState().doc.nodes.map(n => [n.id, n.x, n.y])).toEqual([
        ['a', 700, 500],
        ['b', 1000, 500],
        ['c', 1300, 500],
      ])
    );
  });

  it('has nothing to do where the layout sets every place itself', async () => {
    const { store, editor } = await s.open(DOC, {
      layouts: [row({ byPosition: false, bends: false })],
      defaultLayout: 'custom:row',
    });
    expect(editor.perform({ type: 'command', name: 'autoLayout' })).toBe(false);
    expect(editor.isBusy()).toBe(false);
    expect(store.getState().doc.nodes.every(n => n.x === undefined)).toBe(true);

    // The session lays out again after a change: with `b` gone, `c` takes
    // its place in the row.
    store.select(['b']);
    expect(editor.perform({ type: 'command', name: 'deleteElements' })).toBe(
      true
    );
    await vi.waitFor(() =>
      expect(places(editor)).toEqual([
        ['a', 0, 0],
        ['c', 300, 0],
      ])
    );
    expect(store.getState().doc.nodes.every(n => n.x === undefined)).toBe(true);
  });
});
