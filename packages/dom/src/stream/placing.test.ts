// @vitest-environment happy-dom
import type { DiagramDoc, DiagramNode, Id, Rect } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import type { EditorSession } from '../session/session';
import { setUpSessions } from '../session/test-session';
import { createStream, type Stream, type StreamOptions } from './stream';

// Where the boxes a writing writes go while a person edits: what nobody
// touched makes room, what anyone placed holds still, and a complete end
// lays the untouched part out once more as a set.

const t = setUpSessions();

const EMPTY: DiagramDoc = { version: 1, nodes: [], edges: [] };

function node(store: DiagramStore, id: Id): DiagramNode | undefined {
  return store.getState().doc.nodes.find(n => n.id === id);
}

function place(store: DiagramStore, id: Id): { x?: number; y?: number } {
  const n = node(store, id);
  return { x: n?.x, y: n?.y };
}

function places(store: DiagramStore, ids: readonly Id[]) {
  return Object.fromEntries(ids.map(id => [id, place(store, id)]));
}

function drawn(editor: EditorSession, id: Id): Rect | undefined {
  return editor.getGeometry()?.nodes.find(n => n.id === id);
}

/** Whether the picture shows the store's places, for every node. */
function shows(store: DiagramStore, editor: EditorSession): boolean {
  return store.getState().doc.nodes.every(n => {
    const b = drawn(editor, n.id);
    return b !== undefined && b.x === n.x && b.y === n.y;
  });
}

/** Pairs of drawn nodes that overlap. */
function overlaps(editor: EditorSession): string[] {
  const out: string[] = [];
  const list = editor.getGeometry()?.nodes ?? [];
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i] as Rect & { id: Id };
      const b = list[j] as Rect & { id: Id };
      if (
        a.x < b.x + b.w &&
        b.x < a.x + a.w &&
        a.y < b.y + b.h &&
        b.y < a.y + a.h
      )
        out.push(`${a.id} on ${b.id}`);
    }
  return out;
}

async function until(ok: () => boolean): Promise<void> {
  await vi.waitFor(
    () => {
      t.runFrames();
      expect(ok()).toBe(true);
    },
    { interval: 5 }
  );
  t.runFrames();
}

/** Hands the stream `text` and waits until the picture shows `last`
 *  where the store has it, and the writing reads again. */
async function feed(
  s: Stream,
  store: DiagramStore,
  editor: EditorSession,
  text: string,
  last: Id
): Promise<void> {
  s.setSource(text);
  await until(() => !!drawn(editor, last) && shows(store, editor));
  // A glide that moved boxes holds the next read for its length.
  await new Promise(r => setTimeout(r, 340));
  t.runFrames();
}

async function end(
  s: Stream,
  store: DiagramStore,
  editor: EditorSession
): Promise<void> {
  s.end();
  await until(() => !!s.getState().ended && shows(store, editor));
}

function open(doc: DiagramDoc = EMPTY, options: StreamOptions = {}) {
  return t.open(doc).then(r => ({ ...r, s: createStream(r.editor, options) }));
}

describe('growth while a writing is open', () => {
  it('makes room with boxes nobody touched, glides them and fades what arrived', async () => {
    const { store, editor, s } = await open();
    await feed(s, store, editor, 'flowchart TD\n  A --> C\n', 'C');
    const a = place(store, 'A');
    const c = place(store, 'C');
    await feed(s, store, editor, 'flowchart TD\n  A --> B\n  B --> C\n', 'B');
    expect(place(store, 'A')).toEqual(a);
    expect(place(store, 'C').y).toBeGreaterThan(c.y as number);
    expect(overlaps(editor)).toEqual([]);
    const glide = editor.getGlide();
    expect([...(glide?.from.keys() ?? [])]).toEqual(['C']);
    expect([...(glide?.added ?? [])]).toEqual(['B']);
    // The places the editor gave are part of the writing's one step.
    await end(s, store, editor);
    expect(store.getState().history.undo.map(x => x.name.command)).toEqual([
      'stream',
    ]);
  });

  it('holds a box a person moved still, and grows round it', async () => {
    const { store, editor, s } = await open();
    await feed(s, store, editor, 'flowchart TD\n  A --> C\n', 'C');
    const c = place(store, 'C');
    store.apply([{ op: 'update', id: 'C', set: { x: c.x, y: c.y } }]);
    store.apply([
      { op: 'update', id: 'C', set: { x: (c.x as number) + 1, y: c.y } },
    ]);
    const mine = place(store, 'C');
    await feed(s, store, editor, 'flowchart TD\n  A --> B\n  B --> C\n', 'B');
    expect(place(store, 'C')).toEqual(mine);
    await end(s, store, editor);
    expect(place(store, 'C')).toEqual(mine);
  });

  it('bends a line between two written boxes, then the text adds boxes near them: the two boxes hold still', async () => {
    const { store, editor, s } = await open();
    await feed(s, store, editor, 'flowchart TD\n  A --> B\n', 'B');
    const ab = places(store, ['A', 'B']);
    const b = drawn(editor, 'B') as Rect;
    const bend = [{ x: b.x + b.w + 60, y: b.y - 20 }];
    store.apply([{ op: 'update', id: 'link:0', set: { waypoints: bend } }]);
    await feed(
      s,
      store,
      editor,
      'flowchart TD\n  A --> B\n  A --> X\n  X --> B\n  X --> Y\n',
      'Y'
    );
    expect(places(store, ['A', 'B'])).toEqual(ab);
    await end(s, store, editor);
    expect(places(store, ['A', 'B'])).toEqual(ab);
    expect(
      store.getState().doc.edges.find(e => e.id === 'link:0')?.waypoints
    ).toEqual(bend);
  });

  it('undoes a move after other boxes settled where the node was: the untouched one moves clear while the writing grows', async () => {
    const { store, editor, s } = await open();
    await feed(s, store, editor, 'flowchart TD\n  A --> B\n', 'B');
    const a = place(store, 'A');
    store.apply([
      { op: 'update', id: 'A', set: { x: (a.x as number) + 600, y: a.y } },
    ]);
    await until(() => shows(store, editor));
    // N points at B, so it arrives above B, where A was.
    await feed(s, store, editor, 'flowchart TD\n  A --> B\n  N --> B\n', 'N');
    store.undo();
    expect(place(store, 'A')).toEqual(a);
    await feed(
      s,
      store,
      editor,
      'flowchart TD\n  A --> B\n  N --> B\n  B --> Z\n',
      'Z'
    );
    expect(place(store, 'A')).toEqual(a);
    expect(overlaps(editor)).toEqual([]);
  });

  it('presses Auto layout during the writing: every box it moved is pinned and the settle moves none', async () => {
    const { store, editor, s } = await open();
    await feed(
      s,
      store,
      editor,
      'flowchart TD\n  A --> B\n  B --> C\n  C --> D\n',
      'D'
    );
    const before = places(store, ['A', 'B', 'C', 'D']);
    expect(
      editor.perform({
        type: 'command',
        name: 'autoLayout',
        args: { direction: 'LR' },
      })
    ).toBe(true);
    await vi.waitFor(() => expect(editor.isBusy()).toBe(false));
    await until(() => shows(store, editor));
    const laid = places(store, ['A', 'B', 'C', 'D']);
    const moved = (['A', 'B', 'C', 'D'] as const).filter(
      id => laid[id]?.x !== before[id]?.x || laid[id]?.y !== before[id]?.y
    );
    expect(moved.length).toBeGreaterThan(0);
    await feed(
      s,
      store,
      editor,
      'flowchart TD\n  A --> B\n  B --> C\n  C --> D\n  D --> E\n  E --> F\n',
      'F'
    );
    await end(s, store, editor);
    for (const id of moved) expect(place(store, id)).toEqual(laid[id]);
  });
});

describe('the settle', () => {
  /* Forty boxes a person placed in a grid, far from where the writing
     lands, and twelve the text writes. */
  const PLACED: DiagramDoc = {
    version: 1,
    nodes: Array.from({ length: 40 }, (_, i) => ({
      id: `p${i}`,
      label: `P${i}`,
      x: (i % 8) * 160,
      y: Math.floor(i / 8) * 100,
    })),
    edges: [],
  };
  const TWELVE = `flowchart TD\n${Array.from(
    { length: 11 },
    (_, i) => `  w${i} --> w${i + 1}\n`
  ).join('')}`;
  const IDS = Array.from({ length: 12 }, (_, i) => `w${i}`);

  it('leaves the forty a person placed and lays the twelve out together, in the writing’s step', async () => {
    const { store, editor, s } = await open(PLACED);
    const mine = places(
      store,
      PLACED.nodes.map(n => n.id)
    );
    await feed(s, store, editor, TWELVE, 'w11');
    await end(s, store, editor);
    expect(s.getState().ended).toBe('complete');
    expect(
      places(
        store,
        PLACED.nodes.map(n => n.id)
      )
    ).toEqual(mine);
    expect(overlaps(editor)).toEqual([]);
    for (const id of IDS) expect(node(store, id)?.x).toBeDefined();
    expect(store.getState().history.undo.map(x => x.name.command)).toEqual([
      'stream',
    ]);
    // One undo takes the writing back whole, settle and all.
    store.undo();
    expect(store.getState().doc.nodes).toHaveLength(40);
  });

  it('lays out once more what grew out of shape, and glides it there', async () => {
    const lines = [
      'flowchart TD',
      '  A --> B',
      '  A --> C',
      '  C --> D',
      '  B --> D',
      '  A --> E',
      '  E --> D',
    ];
    const { store, editor, s } = await open();
    for (let i = 2; i <= lines.length; i++)
      await feed(s, store, editor, `${lines.slice(0, i).join('\n')}\n`, 'A');
    await until(() => !!drawn(editor, 'E'));
    const ids = ['A', 'B', 'C', 'D', 'E'];
    const grew = places(store, ids);
    expect(grew.A?.x).not.toBe(grew.C?.x);
    await end(s, store, editor);
    // The root stands over the middle of its three children now.
    expect(place(store, 'A').x).toBe(place(store, 'C').x);
    expect(place(store, 'B')).toEqual(grew.B);
    expect([...(editor.getGlide()?.from.keys() ?? [])]).toEqual(['A']);
    // A view that followed the writing follows the settle too.
    expect(editor.viewport.isFitted()).toBe(true);
    expect(overlaps(editor)).toEqual([]);
  });

  it('with `keep`, moves nothing at the end', async () => {
    const { store, editor, s } = await open(EMPTY, { settle: 'keep' });
    await feed(s, store, editor, TWELVE, 'w11');
    const grew = places(store, IDS);
    await end(s, store, editor);
    expect(places(store, IDS)).toEqual(grew);
  });

  it('never settles a writing that was stopped', async () => {
    const { store, editor, s } = await open();
    await feed(s, store, editor, TWELVE, 'w11');
    const grew = places(store, IDS);
    s.stop();
    await new Promise(r => setTimeout(r, 50));
    t.runFrames();
    expect(places(store, IDS)).toEqual(grew);
  });

  it('changes nothing for one box', async () => {
    const { store, editor, s } = await open();
    await feed(s, store, editor, 'flowchart TD\n  A\n', 'A');
    const a = place(store, 'A');
    await end(s, store, editor);
    expect(place(store, 'A')).toEqual(a);
  });

  it('runs at once when the text ends during a drag, and leaves the dragged box', async () => {
    const { store, editor, s } = await open();
    await feed(s, store, editor, TWELVE, 'w11');
    const b = drawn(editor, 'w3') as Rect;
    const at = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    t.drag(editor, at, { x: at.x + 500, y: at.y }, { release: false });
    const held = place(store, 'w3');
    s.end();
    await until(() => s.getState().ended === 'complete');
    // Ended while the pointer is still down.
    expect(editor.held().has('w3')).toBe(true);
    expect(place(store, 'w3')).toEqual(held);
    t.pointer(editor, window, 'pointerup', { x: at.x + 500, y: at.y });
    t.runFrames();
  });

  it('reports the box round what was written', async () => {
    const { store, editor, s } = await open(PLACED);
    await feed(s, store, editor, TWELVE, 'w11');
    const bounds = s.getState().bounds as Rect;
    expect(bounds).toBeDefined();
    for (const id of IDS) {
      const b = drawn(editor, id) as Rect;
      expect(b.x).toBeGreaterThanOrEqual(bounds.x);
      expect(b.y).toBeGreaterThanOrEqual(bounds.y);
      expect(b.x + b.w).toBeLessThanOrEqual(bounds.x + bounds.w);
      expect(b.y + b.h).toBeLessThanOrEqual(bounds.y + bounds.h);
    }
    // Only what was written: a person's box far from it is outside.
    expect(bounds.w).toBeLessThan(2000);
  });
});
