// @vitest-environment happy-dom
import type { DiagramDoc, DiagramNode, Id, Point } from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import type { EditorSession } from '../session/session';
import { setUpSessions } from '../session/test-session';
import { createStream, type Stream } from './stream';

// A writing of Mermaid text into a session in happy-dom, while a person
// edits through real pointer and key events.

const t = setUpSessions();

const EMPTY: DiagramDoc = { version: 1, nodes: [], edges: [] };

const LINES = [
  'flowchart TD',
  '  A[Start] --> B[Check]',
  '  B --> C[Pay]',
  '  C --> D[Ship]',
  '  D --> E[Done]',
];

function node(store: DiagramStore, id: Id): DiagramNode | undefined {
  return store.getState().doc.nodes.find(n => n.id === id);
}

function drawn(editor: EditorSession, id: Id): boolean {
  return !!editor.getGeometry()?.nodes.some(n => n.id === id);
}

function center(editor: EditorSession, id: Id): Point {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`${id} is not drawn`);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

/** Runs frames until `ok` holds. */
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

/** Runs frames for a while, for reads that change nothing to finish. */
async function pump(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    t.runFrames();
    await new Promise(r => setTimeout(r, 5));
  }
}

/** Hands the stream the first `n` lines and a newline, and waits for the
 *  picture to show the last box they name. */
async function feed(
  s: Stream,
  editor: EditorSession,
  n: number,
  last: Id
): Promise<void> {
  s.setSource(`${LINES.slice(0, n).join('\n')}\n`);
  await until(() => drawn(editor, last));
}

function names(store: DiagramStore): (string | undefined)[] {
  return store.getState().history.undo.map(s => s.name.command);
}

describe('a writing on its own', () => {
  it('grows the diagram piece by piece as one step, and ends it with its name', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    expect(s.getState()).toMatchObject({ status: 'idle', streaming: true });
    s.setSource('flowchart TD\n  A[Sta');
    await until(() => s.getState().status === 'loading');
    expect(store.getState().history.undo).toHaveLength(0);
    await feed(s, editor, 2, 'B');
    expect(store.getState().streaming).toBe(true);
    await feed(s, editor, 4, 'D');
    expect(s.getState()).toMatchObject({
      status: 'ok',
      added: { nodes: 4, edges: 3, groups: 0 },
      newest: 'link:2',
    });
    // The last line, unfinished, lands when the text is complete.
    s.setSource(`${LINES.join('\n')}`);
    s.end();
    await until(() => s.getState().ended === 'complete');
    expect(node(store, 'E')?.label).toBe('Done');
    expect(store.getState().streaming).toBe(false);
    expect(store.getState().history.undo).toEqual([
      expect.objectContaining({ name: { command: 'stream', value: 9 } }),
    ]);
    expect(store.getState().doc.direction).toBe('TB');
    expect(store.undo()).toBe(true);
    expect(store.getState().doc.nodes).toHaveLength(0);
  });

  it('takes empty text as nothing new', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    await feed(s, editor, 2, 'B');
    s.setSource('');
    s.setSource('   ');
    s.end();
    await until(() => s.getState().ended === 'complete');
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual(['A', 'B']);
  });

  it('ends a writing that never had text as complete with nothing written', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    s.end();
    expect(s.getState()).toMatchObject({
      status: 'empty',
      ended: 'complete',
      streaming: false,
    });
    expect(store.getState().history.undo).toHaveLength(0);
  });

  it('stops on a type it cannot read, writing nothing', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    s.setSource('gantt\n  title Plan\n');
    await until(() => s.getState().ended === 'stopped');
    expect(s.getState()).toMatchObject({
      status: 'unsupported',
      type: 'gantt',
    });
    expect(store.getState().history.undo).toHaveLength(0);
  });

  it('stopped after ten batches leaves what was written as one step', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    let text = 'flowchart TD\n';
    for (let i = 0; i < 10; i++) {
      text += `  n${i}[N${i}]\n`;
      s.setSource(text);
      await until(() => drawn(editor, `n${i}`));
    }
    s.setSource(`${text}  x[Half`);
    s.stop();
    expect(s.getState().ended).toBe('stopped');
    expect(names(store)).toEqual(['stream']);
    expect(store.getState().doc.nodes).toHaveLength(10);
    // Nothing more is read.
    s.setSource(`${text}  y[More]\n`);
    t.runFrames();
    expect(node(store, 'y')).toBeUndefined();
  });

  it('is stopped by a load', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    await feed(s, editor, 2, 'B');
    store.load(EMPTY);
    expect(s.getState().ended).toBe('stopped');
  });
});

describe('a writing while a person edits', () => {
  it('leaves a person’s move, rename and delete, and Undo takes back only theirs', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    await feed(s, editor, 3, 'C');
    const a = center(editor, 'A');
    t.drag(editor, a, { x: a.x + 300, y: a.y + 40 });
    const moved = { x: node(store, 'A')?.x, y: node(store, 'A')?.y };
    store.apply([{ op: 'update', id: 'B', set: { label: 'Mine' } }]);
    store.select(['C']);
    store.apply([{ op: 'remove', id: 'C' }]);
    await feed(s, editor, 5, 'E');
    expect(node(store, 'A')).toMatchObject(moved);
    expect(node(store, 'B')?.label).toBe('Mine');
    expect(node(store, 'C')).toBeUndefined();
    // The lines to the deleted box are left out; the rest grows.
    expect(store.getState().doc.edges.map(e => `${e.from}>${e.to}`)).toEqual([
      'A>B',
      'D>E',
    ]);
    s.end();
    await until(() => s.getState().ended === 'complete');
    expect(names(store)).toEqual([undefined, undefined, 'moveBy', 'stream']);
    store.undo();
    store.undo();
    store.undo();
    expect(node(store, 'A')).toMatchObject({ label: 'Start' });
    expect(node(store, 'B')?.label).toBe('Check');
    expect(node(store, 'C')?.label).toBe('Pay');
    expect(node(store, 'E')?.label).toBe('Done');
  });

  it('brings back what a person undid and lands its lines', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    await feed(s, editor, 3, 'C');
    store.apply([{ op: 'remove', id: 'C' }]);
    await feed(s, editor, 4, 'D');
    expect(store.getState().doc.edges.some(e => e.to === 'D')).toBe(false);
    store.undo();
    await until(() => store.getState().doc.edges.some(e => e.to === 'D'));
    expect(node(store, 'C')).toBeDefined();
  });

  it('takes back what the text no longer says, and leaves what a person touched', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    await feed(s, editor, 4, 'D');
    store.apply([{ op: 'update', id: 'C', set: { label: 'Mine' } }], {
      source: 'user',
    });
    // The text is written again without its last two lines.
    s.setSource(`${LINES.slice(0, 2).join('\n')}\n`);
    await until(() => !node(store, 'D'));
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual(['A', 'B', 'C']);
    expect(store.getState().doc.edges.map(e => [e.from, e.to])).toEqual([
      ['A', 'B'],
    ]);
  });

  it('gives fresh ids from the store’s own source', async () => {
    let n = 0;
    const own = createDiagramStore({
      doc: { version: 1, nodes: [{ id: 'A', x: 0, y: 0 }], edges: [] },
      idFactory: () => kind => `${kind}-${++n}`,
    });
    const { editor } = await t.open(EMPTY, { store: own });
    const s = createStream(editor);
    await feed(s, editor, 2, 'B');
    expect(own.getState().doc.nodes.map(n => n.id)).toEqual([
      'A',
      'node-1',
      'B',
    ]);
    expect(own.getState().doc.edges).toMatchObject([
      { from: 'node-1', to: 'B' },
    ]);
  });

  it('keeps a rename through undo and redo across a rewording', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    await feed(s, editor, 2, 'B');
    store.apply([{ op: 'update', id: 'A', set: { label: 'Mine' } }]);
    s.setSource('flowchart TD\n  A[Begin] --> B[Check]\n');
    await until(() => s.getState().status === 'ok');
    t.runFrames();
    expect(node(store, 'A')?.label).toBe('Mine');
    store.undo();
    await until(() => node(store, 'A')?.label === 'Begin');
    store.redo();
    expect(node(store, 'A')?.label).toBe('Mine');
  });

  it('says so when the text opens a box a person renamed as a frame, written beside it', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    const first = 'stateDiagram-v2\n  Idle --> Active\n';
    s.setSource(first);
    await until(() => drawn(editor, 'Active'));
    store.apply([{ op: 'update', id: 'Active', set: { label: 'Running' } }]);
    s.setSource(`${first}  state Active {\n    Ready --> Busy\n  }\n`);
    await until(() => drawn(editor, 'Busy'));
    expect(node(store, 'Active')?.label).toBe('Running');
    expect(node(store, 'Ready')?.group).not.toBeUndefined();
    expect(
      s.getState().warnings.filter(w => w.code === 'stream-frame-beside')
    ).toMatchObject([{ id: 'Active' }]);
    s.end();
    await until(() => s.getState().ended === 'complete');
  });

  it('a recolour undone after the text’s own style takes back only the fill', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    await feed(s, editor, 2, 'B');
    store.apply([
      { op: 'update', id: 'A', set: { style: { fill: '#ff0000' } } },
    ]);
    s.setSource(
      'flowchart TD\n  A[Start] --> B[Check]\n  style A color:#333333\n'
    );
    await until(() => node(store, 'A')?.style?.textColor === '#333333');
    store.undo();
    expect(node(store, 'A')?.style).toEqual({ textColor: '#333333' });
  });

  it('a frame dragged while a member is reworded: the wording waits, and lands after let go or Escape', async () => {
    const frame = (label: string) =>
      `flowchart TD\n  subgraph F[Frame]\n    M[${label}]\n    N[Other]\n  end\n  X\n`;
    for (const release of ['up', 'Escape'] as const) {
      const { store, editor } = await t.open(EMPTY);
      const s = createStream(editor);
      s.setSource(frame('Member'));
      await until(() => drawn(editor, 'X'));
      store.select(['F']);
      const f = editor.getGeometry()?.groups.find(g => g.id === 'F');
      if (!f) throw new Error('F is not drawn');
      const title = { x: f.x + 12, y: f.y + 8 };
      t.drag(
        editor,
        title,
        { x: title.x + 60, y: title.y },
        { release: false }
      );
      s.setSource(frame('Reworded'));
      // The member is held: its wording waits.
      await pump();
      expect(node(store, 'M')?.label).toBe('Member');
      if (release === 'up') {
        t.pointer(editor, window, 'pointerup', { x: title.x + 60, y: title.y });
        t.runFrames();
      } else t.key('Escape');
      await until(() => node(store, 'M')?.label === 'Reworded');
      s.end();
      await until(() => s.getState().ended === 'complete');
      if (release === 'up') {
        // Undo of the drag moves the frame back and changes no label.
        expect(names(store)).toEqual(['moveBy', 'stream']);
        store.undo();
        expect(node(store, 'M')?.label).toBe('Reworded');
      } else expect(names(store)).toEqual(['stream']);
      editor.destroy();
    }
  });

  for (const how of ['end', 'stop'] as const)
    it(`brings back a box deleted before the ${how === 'end' ? 'end' : 'stop'} with its lines, through Undo, Redo and Undo again`, async () => {
      const { store, editor } = await t.open(EMPTY);
      const s = createStream(editor);
      await feed(s, editor, 3, 'C');
      store.apply([{ op: 'remove', id: 'C' }], { source: 'user' });
      await feed(s, editor, 4, 'D');
      if (how === 'end') s.end();
      else s.stop();
      await until(() => s.getState().ended !== undefined);
      const toD = () => store.getState().doc.edges.some(e => e.to === 'D');
      expect(toD()).toBe(false);
      store.undo();
      await until(toD);
      store.redo();
      await until(() => !node(store, 'C') && !toD());
      store.undo();
      await until(toD);
      expect(names(store)).toEqual(['stream']);
    });

  it('runs no late merge once the writing is undone, nor after it is redone', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    await feed(s, editor, 3, 'C');
    s.end();
    await until(() => s.getState().ended === 'complete');
    store.undo();
    expect(store.getState().doc.nodes).toEqual([]);
    await pump();
    expect(store.getState().doc.nodes).toEqual([]);
    store.redo();
    const after = store.getState().doc;
    await pump();
    expect(store.getState().doc).toBe(after);
  });

  it('ends while a text field is open: the step closes, and the waiting change lands when it closes', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    await feed(s, editor, 2, 'B');
    store.select(['A']);
    t.key('Enter');
    t.runFrames();
    expect(editor.getOverlay().field?.id).toBe('A');
    s.setSource('flowchart TD\n  A[Begin] --> B[Check]\n');
    s.end();
    await until(() => s.getState().ended === 'complete');
    expect(store.getState().streaming).toBe(false);
    expect(node(store, 'A')?.label).toBe('Start');
    editor.field({
      type: 'key',
      key: 'Escape',
      shift: false,
      alt: false,
      mod: false,
      composing: false,
    });
    await until(() => node(store, 'A')?.label === 'Begin');
    expect(names(store)).toEqual(['stream']);
  });

  it('drags a sequence message in time and a lifeline live while a batch lands: each keeps its place and the batch lands round it', async () => {
    const SEQ = [
      'sequenceDiagram',
      '  A->>B: order',
      '  B->>C: charge',
      '  C->>B: charged',
      '  B->>A: placed',
      '  C->>D: ship',
    ];
    const text = (n: number) => `${SEQ.slice(0, n).join('\n')}\n`;
    const edges = (store: DiagramStore) =>
      store.getState().doc.edges.map(e => e.id);
    const lifelines = (store: DiagramStore) =>
      store.getState().doc.nodes.map(n => n.id);
    const points = (editor: EditorSession, id: Id): readonly Point[] => {
      const p = editor.getGeometry()?.edges.find(e => e.id === id)?.points;
      if (!p) throw new Error(`${id} is not drawn`);
      return p;
    };

    // The last message is dragged above the first.
    {
      const { store, editor } = await t.open(EMPTY);
      const s = createStream(editor);
      s.setSource(text(5));
      await until(() => editor.getGeometry()?.edges.length === 4);
      const p = points(editor, 'message:3');
      const from = {
        x: ((p[0] as Point).x + (p.at(-1) as Point).x) / 2,
        y: (p[0] as Point).y,
      };
      const to = {
        x: from.x,
        y: (points(editor, 'message:0')[0] as Point).y - 20,
      };
      t.drag(editor, from, to, { release: false });
      t.runFrames();
      // The move runs live and holds what it moved.
      expect(edges(store)[0]).toBe('message:3');
      expect(editor.held().has('message:3')).toBe(true);
      s.setSource(text(6));
      await until(() => edges(store).includes('message:4'));
      // The text says the new message comes after the one held, in time,
      // and the person moved only that one: it goes last.
      expect(edges(store)).toEqual([
        'message:3',
        'message:0',
        'message:1',
        'message:2',
        'message:4',
      ]);
      t.pointer(editor, window, 'pointerup', to);
      t.runFrames();
      s.end();
      await until(() => s.getState().ended === 'complete');
      await until(() => !!editor.getGeometry()?.nodes.some(n => n.id === 'D'));
      expect(edges(store)).toEqual([
        'message:3',
        'message:0',
        'message:1',
        'message:2',
        'message:4',
      ]);
      expect(names(store)).toEqual(['moveMessage', 'stream']);
      expect(points(editor, 'message:4').length).toBeGreaterThan(1);
      editor.destroy();
    }

    // The first lifeline is dragged past the last.
    {
      const { store, editor } = await t.open(EMPTY);
      const s = createStream(editor);
      s.setSource(text(5));
      await until(() => editor.getGeometry()?.edges.length === 4);
      const box = (id: Id) => {
        const b = editor.getGeometry()?.nodes.find(n => n.id === id);
        if (!b) throw new Error(`${id} is not drawn`);
        return b;
      };
      const a = box('A');
      const c = box('C');
      const from = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
      const to = { x: c.x + c.w + 40, y: from.y };
      t.drag(editor, from, to, { release: false });
      t.runFrames();
      expect(editor.held().has('A')).toBe(true);
      s.setSource(text(6));
      await until(() => lifelines(store).includes('D'));
      t.pointer(editor, window, 'pointerup', to);
      t.runFrames();
      s.end();
      await until(() => s.getState().ended === 'complete');
      await until(() => !!editor.getGeometry()?.nodes.some(n => n.id === 'D'));
      const order = lifelines(store);
      expect(order.indexOf('A')).toBeGreaterThan(order.indexOf('C'));
      expect(names(store)).toEqual(['moveLifeline', 'stream']);
      editor.destroy();
    }
  });
});

describe('a writing that extends the canvas', () => {
  const OPENING = 'flowchart TD\n  A[Start] --> B[Check]\n  B --> C[Pay]\n';

  async function opened(): Promise<{
    store: DiagramStore;
    editor: EditorSession;
  }> {
    const first = await t.open(EMPTY);
    const s = createStream(first.editor);
    s.setSource(OPENING);
    s.end();
    await until(() => s.getState().ended === 'complete');
    return first;
  }

  it('adds only what the answer has more than the canvas, joined to it', async () => {
    const { store, editor } = await opened();
    const before = store.getState().doc;
    const s = createStream(editor, { extend: true });
    s.setSource(`${OPENING}  C --> D[(Database)]\n  A -->|again| C\n`);
    s.end();
    await until(() => s.getState().ended === 'complete');
    const doc = store.getState().doc;
    expect(doc.nodes.map(n => n.id)).toEqual(['A', 'B', 'C', 'D']);
    for (const n of before.nodes)
      expect(doc.nodes.find(m => m.id === n.id)).toMatchObject({
        label: n.label,
      });
    expect(doc.edges.map(e => [e.from, e.to])).toEqual([
      ['A', 'B'],
      ['B', 'C'],
      ['C', 'D'],
      ['A', 'C'],
    ]);
    expect(s.getState()).toMatchObject({
      added: { nodes: 1, edges: 2, groups: 0 },
      warnings: [],
    });
    // One undo takes back only what was added.
    expect(store.undo()).toBe(true);
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual(['A', 'B', 'C']);
  });

  it('refers only to what was there when it opened', async () => {
    const { store, editor } = await opened();
    const s = createStream(editor, { extend: true });
    // A box the person adds afterwards under an id the answer then uses.
    store.apply([
      { op: 'add', node: { id: 'D', label: 'Mine', x: 0, y: 400 } },
    ]);
    s.setSource(`${OPENING}  C --> D[Database]\n`);
    s.end();
    await until(() => s.getState().ended === 'complete');
    const doc = store.getState().doc;
    expect(node(store, 'D')?.label).toBe('Mine');
    const db = doc.nodes.find(n => n.label === 'Database');
    expect(db?.id).not.toBe('D');
    expect(doc.edges.at(-1)).toMatchObject({ from: 'C', to: db?.id });
  });

  it('says what it left, and without extend the answer lands beside', async () => {
    const { store, editor } = await opened();
    const s = createStream(editor, { extend: {} });
    s.setSource('flowchart TD\n  A[Begin] --> B[Check]\n');
    s.end();
    await until(() => s.getState().ended === 'complete');
    expect(node(store, 'A')?.label).toBe('Start');
    expect(s.getState().warnings).toMatchObject([
      { code: 'extend-changes-ignored', count: 1 },
    ]);
    const beside = createStream(editor);
    beside.setSource(OPENING);
    beside.end();
    await until(() => beside.getState().ended === 'complete');
    expect(store.getState().doc.nodes).toHaveLength(6);
  });
});
