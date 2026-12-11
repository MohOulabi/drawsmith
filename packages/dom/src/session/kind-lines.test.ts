// @vitest-environment happy-dom
/* A document laid out whole by a kind whose layout sets every place and
   draws its own lines: the picture follows the document after each change,
   by the kind's key, by a command run on the store, and by undo, and the
   lines are the layout's, never kept from the picture before. */

import {
  type DiagramDoc,
  defineKind,
  type EdgePath,
  type LayoutResult,
} from '@drawsmith/core';
import { type KindCommands, type Op, runCommand } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const s = setUpSessions();

/** The room between two columns and between two rows. */
const COLUMN = 200;
const ROW = 50;

/** Columns in `nodes` order, and a row per line in `edges` order, each
 *  line drawn straight across at its row. */
function rows(doc: DiagramDoc): LayoutResult {
  const x = new Map(doc.nodes.map((n, i) => [n.id, i * COLUMN]));
  const edges = doc.edges.map(
    (e, i): EdgePath => ({
      id: e.id,
      points: [
        { x: (x.get(e.from) ?? 0) + 50, y: 100 + i * ROW },
        { x: (x.get(e.to) ?? 0) + 50, y: 100 + i * ROW },
      ],
    })
  );
  return {
    doc: {
      ...doc,
      nodes: doc.nodes.map(n => ({
        ...n,
        x: x.get(n.id) ?? 0,
        y: 0,
        w: 100,
        h: 100 + doc.edges.length * ROW,
      })),
    },
    edges,
  };
}

/** Moves the first selected line a row later. */
const later: KindCommands[string] = {
  run(ctx) {
    const { unit } = ctx;
    const id = unit.selection.find(x => unit.edge(x));
    const at = ctx.doc.edges.findIndex(e => e.id === id);
    if (id === undefined || at < 0 || at === ctx.doc.edges.length - 1)
      return { ops: [] };
    const ops: Op[] = [{ op: 'reorder', id, to: at + 1 }];
    return { ops, select: [id] };
  },
};

const ROWS = defineKind({
  name: 'custom:rows',
  layout: {
    run: async doc => rows(doc),
    runNow: doc => rows(doc),
  },
  editing: { byPosition: false, bends: false },
  commands: { later } satisfies KindCommands,
  keys: { 'Alt+ArrowDown': 'later' },
});

function rowsDoc(): DiagramDoc {
  return {
    version: 1,
    kind: 'custom:rows',
    nodes: [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ],
    edges: [
      { id: 'one', from: 'a', to: 'b', label: 'One' },
      { id: 'two', from: 'b', to: 'a', label: 'Two' },
      { id: 'three', from: 'a', to: 'b', label: 'Three' },
    ],
  };
}

/** The lines as drawn, top to bottom. */
function drawnOrder(editor: EditorSession): string[] {
  const edges = [...(editor.getGeometry()?.edges ?? [])];
  edges.sort((p, q) => (p.points[0]?.y ?? 0) - (q.points[0]?.y ?? 0));
  return edges.map(e => e.id);
}

const docOrder = (doc: DiagramDoc) => doc.edges.map(e => e.id);

describe('a kind whose layout draws its own lines', () => {
  it("draws the lines again after the kind's key moves one", async () => {
    const { store, editor } = await s.open(rowsDoc(), { kinds: [ROWS] });
    expect(drawnOrder(editor)).toEqual(['one', 'two', 'three']);
    store.select(['one']);
    s.key('ArrowDown', { altKey: true });
    expect(docOrder(store.getState().doc)).toEqual(['two', 'one', 'three']);
    await vi.waitFor(() => {
      s.runFrames();
      expect(drawnOrder(editor)).toEqual(['two', 'one', 'three']);
    });
    // Each line on its own row, as the layout draws it.
    const y = (id: string) =>
      editor.getGeometry()?.edges.find(e => e.id === id)?.points[0]?.y;
    expect([y('two'), y('one'), y('three')]).toEqual([100, 150, 200]);
  });

  it('draws the lines again after a command run on the store, and undo', async () => {
    const { store, editor } = await s.open(rowsDoc(), { kinds: [ROWS] });
    store.select(['two']);
    runCommand(store, undefined, 'custom:rows/later', {});
    expect(docOrder(store.getState().doc)).toEqual(['one', 'three', 'two']);
    await vi.waitFor(() => {
      s.runFrames();
      expect(drawnOrder(editor)).toEqual(['one', 'three', 'two']);
    });
    store.undo();
    await vi.waitFor(() => {
      s.runFrames();
      expect(drawnOrder(editor)).toEqual(['one', 'two', 'three']);
    });
  });

  it('draws a line added beside the others on its own row', async () => {
    const { store, editor } = await s.open(rowsDoc(), { kinds: [ROWS] });
    store.apply([
      {
        op: 'add',
        edge: { id: 'zero', from: 'b', to: 'a', label: 'Zero' },
        at: 0,
      },
    ]);
    await vi.waitFor(() => {
      s.runFrames();
      expect(drawnOrder(editor)).toEqual(['zero', 'one', 'two', 'three']);
    });
  });
});
