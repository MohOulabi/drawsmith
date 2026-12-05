// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import { fromMermaid } from '../../../core/src/mermaid';
import type { EditorSession } from '../session/session';
import { setUpSessions } from '../session/test-session';
import { corpusFile } from '../test-files';
import { createStream } from './stream';

// Boxes with rows, stacks and the other placed kinds written into an
// editor as their text arrives, and a box held while one of its rows is
// selected.

const t = setUpSessions();

const EMPTY: DiagramDoc = { version: 1, nodes: [], edges: [] };

async function until(ok: () => boolean): Promise<void> {
  await vi.waitFor(
    () => {
      t.runFrames();
      expect(ok()).toBe(true);
    },
    { interval: 5, timeout: 15_000 }
  );
  t.runFrames();
}

/** Runs frames for a while, for reads that change nothing to finish. */
async function pump(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    t.runFrames();
    await new Promise(r => setTimeout(r, 5));
  }
}

const rowsOf = (store: DiagramStore, id: string) =>
  store.getState().doc.nodes.find(n => n.id === id)?.compartments;

function drawn(editor: EditorSession, id: string): boolean {
  return !!editor.getGeometry()?.nodes.some(n => n.id === id);
}

const CLASS = `classDiagram
class Order {
  +id: string
  +total: number
  +place()
}
`;

describe('a box with a selected row', () => {
  it('waits while the row is selected, and takes the row added in its middle once let go', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    s.setSource(CLASS);
    await until(() => drawn(editor, 'Order'));
    store.select(['Order'], { row: { id: 'Order', compartment: 0, row: 1 } });
    expect(editor.held().has('Order')).toBe(true);
    // An attribute arrives: it goes at the end of the attributes, which is
    // the middle of the box, above the selected row's neighbour below.
    s.setSource(`${CLASS}Order : +status: string\n`);
    await pump();
    expect(rowsOf(store, 'Order')).toEqual([
      ['+id: string', '+total: number'],
      ['+place()'],
    ]);
    expect(store.getState().row).toEqual({
      id: 'Order',
      compartment: 0,
      row: 1,
    });
    // Let go: the row lands.
    store.select([]);
    await until(() => rowsOf(store, 'Order')?.[0]?.length === 3);
    expect(rowsOf(store, 'Order')).toEqual([
      ['+id: string', '+total: number', '+status: string'],
      ['+place()'],
    ]);
    s.end();
    await until(() => s.getState().ended === 'complete');
  });
});

describe('rows that land after the writing ended', () => {
  it('make room below the box as growth does while it is open, inside the writing', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    const text = `${CLASS}class Line {\n  +qty: number\n}\nOrder --> Line\n`;
    s.setSource(text);
    await until(() => drawn(editor, 'Order') && drawn(editor, 'Line'));
    store.select(['Order'], { row: { id: 'Order', compartment: 0, row: 1 } });
    const more = ['status', 'owner', 'placedAt', 'paidAt', 'note', 'code']
      .map(f => `Order : +${f}: string\n`)
      .join('');
    s.setSource(`${text}${more}`);
    s.end();
    await until(() => s.getState().ended === 'complete');
    const gap = () => {
      const g = editor.getGeometry();
      const o = g?.nodes.find(n => n.id === 'Order');
      const l = g?.nodes.find(n => n.id === 'Line');
      return o && l ? l.y - (o.y + o.h) : Number.NaN;
    };
    expect(gap()).toBeGreaterThanOrEqual(40);
    expect(rowsOf(store, 'Order')?.[0]).toHaveLength(2);
    // Let go after the end: the rows land, and the boxes the writing
    // placed make room as they do for growth while it is open, keeping
    // the room growth keeps (they overlapped before).
    store.select([]);
    await until(() => rowsOf(store, 'Order')?.[0]?.length === 8);
    await until(() => {
      const o = editor.getGeometry()?.nodes.find(n => n.id === 'Order');
      return !!o && o.h > 200 && gap() >= 40;
    });
    // One step, which takes the late rows and the room they made away.
    expect(store.getState().history.undo).toHaveLength(1);
    store.undo();
    expect(store.getState().doc.nodes).toEqual([]);
  });
});

const KINDS: [string, string][] = [
  ['class', 'library-lending.mmd'],
  ['er', 'clinic-appointments.mmd'],
  ['state', 'order-lifecycle.mmd'],
  ['requirement', 'braking-system.mmd'],
  ['c4', 'shop-containers.mmd'],
  ['journey', 'working-day.mmd'],
  ['timeline', 'product-releases.mmd'],
  ['kanban', 'sprint-board.mmd'],
];

describe('each placed kind written in a few lines at a time', () => {
  for (const [kind, file] of KINDS)
    it(`${kind}: ${file} ends as the text says, every box drawn`, async () => {
      const text = corpusFile(`mermaid/${kind}/${file}`);
      const lines = text.split('\n');
      const { store, editor } = await t.open(EMPTY);
      const s = createStream(editor);
      for (let i = 4; i < lines.length; i += 4) {
        s.setSource(`${lines.slice(0, i).join('\n')}\n`);
        await pump();
      }
      s.setSource(text);
      s.end();
      await until(() => s.getState().ended === 'complete');
      const want = fromMermaid(text);
      if (want.status !== 'ok') throw new Error(want.status);
      const doc = store.getState().doc;
      const shape = (d: DiagramDoc) =>
        d.nodes
          .map(n => [n.id, n.label ?? '', JSON.stringify(n.compartments ?? [])])
          .sort();
      expect(shape(doc)).toEqual(shape(want.doc));
      expect(doc.edges.map(e => e.id).sort()).toEqual(
        want.doc.edges.map(e => e.id).sort()
      );
      expect((doc.groups ?? []).map(g => g.id).sort()).toEqual(
        (want.doc.groups ?? []).map(g => g.id).sort()
      );
      await until(() => doc.nodes.every(n => n.hidden || drawn(editor, n.id)));
      // One step, beneath nothing.
      expect(store.getState().history.undo).toHaveLength(1);
    });
});
