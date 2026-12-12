// @vitest-environment happy-dom
/* Three plugins written as a host writes them, against the public entries
   only: one that amends what a person does (every node kept on a 20 unit
   grid), one that draws a control tied to the selection with a key of its
   own, and one that follows the session's life. They run beside
   `makeRoom` and the clipboard, in every order, twice, and across
   `setDefinitions`, and each must leave nothing behind once taken off. */

import type { DiagramDoc, DiagramNode } from '@drawsmith/core';
import {
  addNode,
  type DiagramStore,
  deleteElements,
  moveBy,
  type Op,
  relabel,
} from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import type { EditorExtension, EditorSession } from '../edit';
import { makeRoom } from '../make-room';
import { type Sessions, setUpSessions } from './test-session';

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'Top', x: 0, y: 0 },
    { id: 'b', label: 'Below', x: 0, y: 120 },
    { id: 'keep', label: 'Kept', x: 400, y: 0, meta: { pinned: true } },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

const GRID = 20;
const snap = (v: number) => Math.round(v / GRID) * GRID;

/** Keeps every node a person moves on a 20 unit grid, in the same undo
 *  step as the move. */
const onGrid: EditorExtension = (_element, store) => {
  let off = false;
  const stop = store.onOps(event => {
    if (event.transient || event.source !== 'user') return;
    const ops: Op[] = [];
    for (const n of event.doc.nodes) {
      if (n.x === undefined || n.y === undefined) continue;
      if (n.x === snap(n.x) && n.y === snap(n.y)) continue;
      ops.push({ op: 'update', id: n.id, set: { x: snap(n.x), y: snap(n.y) } });
    }
    if (ops.length === 0) return;
    const version = event.version;
    queueMicrotask(() => {
      if (off) return;
      store.apply(ops, { merge: true, ifVersion: version });
    });
  });
  return () => {
    off = true;
    stop();
  };
};

/** A button floating over the corner of the one node selected, and the
 *  key P, which marks the selected nodes as pinned. */
const pinButton: EditorExtension = (element, store, ctx) => {
  const button = document.createElement('button');
  button.dataset.plugin = 'pin';
  button.textContent = 'Pin';
  button.hidden = true;
  element.parentElement?.append(button);
  const pin = () => {
    const ids = store.getState().selection;
    store.apply(
      ids.map(id => ({ op: 'update', id, set: { meta: { pinned: true } } })),
      { step: { label: 'Pinned' } }
    );
  };
  button.addEventListener('click', pin);
  const place = () => {
    const [id, ...rest] = store.getState().selection;
    const box = ctx.geometry()?.nodes.find(n => n.id === id);
    button.hidden = !box || rest.length > 0;
    if (!box) return;
    const at = ctx.toClient(box.x + box.w, box.y);
    button.style.left = `${at.x}px`;
    button.style.top = `${at.y}px`;
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'p' || e.metaKey || e.ctrlKey || e.altKey) return;
    if (store.getState().selection.length === 0) return;
    e.preventDefault();
    pin();
  };
  // Taken before the editor's own keys, which leave a key alone once it
  // is taken.
  element.addEventListener('keydown', onKey, { capture: true });
  const offSel = store.onSelectionChange(place);
  const offShown = ctx.onShown(place);
  const offView = ctx.onView(place);
  return () => {
    offView();
    offShown();
    offSel();
    element.removeEventListener('keydown', onKey, { capture: true });
    button.remove();
  };
};

/** What the life plugin heard, across every session it was attached to. */
let heard: string[] = [];
/** Follows the session's life: attached, a document loaded in place of
 *  the last, read-only switched, and taken off. */
const life: EditorExtension = (element, store) => {
  heard.push('attach');
  element.dataset.life = 'on';
  let readOnly = store.getState().policy.readOnly === true;
  const offChange = store.onChange(e => {
    if (e.source === 'load') heard.push('replaced');
  });
  const offState = store.subscribe(() => {
    const now = store.getState().policy.readOnly === true;
    if (now === readOnly) return;
    readOnly = now;
    heard.push(now ? 'read-only' : 'editable');
  });
  return () => {
    offState();
    offChange();
    delete element.dataset.life;
    heard.push('off');
  };
};

const nodeOf = (store: DiagramStore, id: string): DiagramNode =>
  store.getState().doc.nodes.find(n => n.id === id) as DiagramNode;

async function settled(s: Sessions, store: DiagramStore): Promise<void> {
  let was = -1;
  await vi.waitFor(async () => {
    s.runFrames();
    await Promise.resolve();
    const now = store.getState().version;
    const same = now === was;
    was = now;
    expect(same).toBe(true);
  });
}

/** Every order of a list. */
function orders<T>(list: readonly T[]): T[][] {
  if (list.length <= 1) return [[...list]];
  return list.flatMap((x, i) =>
    orders([...list.slice(0, i), ...list.slice(i + 1)]).map(r => [x, ...r])
  );
}

const PLUGINS = [onGrid, pinButton, life, makeRoom] as const;

describe('plugins written as a host writes them', () => {
  const s = setUpSessions();
  const pinIn = () =>
    s.svg().parentElement?.querySelectorAll('[data-plugin="pin"]') ?? [];

  /** Runs each plugin's part once on a running session. */
  async function exercise(store: DiagramStore, editor: EditorSession) {
    // The grid amends a move into the same undo step.
    const steps = store.getState().history.undo.length;
    store.run(moveBy, { ids: ['a'], by: { x: 7, y: 3 } });
    await settled(s, store);
    expect(nodeOf(store, 'a')).toMatchObject({ x: 0, y: 0 });
    expect(store.getState().history.undo.length).toBe(steps + 1);
    // makeRoom still moves what is below a node that grew, onto the grid.
    store.run(relabel, { id: 'a', label: 'A label\nover\nthree lines' });
    await settled(s, store);
    expect(nodeOf(store, 'b').y).toBeGreaterThan(120);
    expect((nodeOf(store, 'b').y as number) % GRID).toBe(0);
    // The button follows the selection and the key pins.
    store.select(['b']);
    expect(pinIn()).toHaveLength(1);
    expect((pinIn()[0] as HTMLButtonElement).hidden).toBe(false);
    const before = (pinIn()[0] as HTMLElement).style.left;
    editor.viewport.panBy(50, 0);
    s.runFrames();
    expect((pinIn()[0] as HTMLElement).style.left).not.toBe(before);
    s.key('p');
    expect(nodeOf(store, 'b').meta).toEqual({ pinned: true });
    // The key did not open a text field over the node.
    expect(editor.getOverlay().field ?? null).toBeNull();
  }

  it('work together in every order', async () => {
    for (const order of orders(PLUGINS)) {
      heard = [];
      const { store, editor } = await s.open(DOC, { extensions: order });
      await exercise(store, editor);
      editor.destroy();
      expect(pinIn()).toHaveLength(0);
      expect(heard).toEqual(['attach', 'off']);
      expect(s.svg().dataset.life).toBeUndefined();
    }
  });

  it('are added and taken off while the editor runs, twice', async () => {
    heard = [];
    const { store, editor } = await s.open(DOC);
    for (let round = 0; round < 2; round++) {
      editor.setDefinitions({ extensions: [...PLUGINS] });
      await exercise(store, editor);
      store.load({ ...DOC });
      store.setPolicy({ readOnly: true });
      store.setPolicy({});
      editor.setDefinitions({ extensions: [] });
      expect(pinIn()).toHaveLength(0);
      // Nothing of a plugin taken off still runs.
      store.run(moveBy, { ids: ['a'], by: { x: 7, y: 3 } });
      await settled(s, store);
      expect(nodeOf(store, 'a').x).toBe(7);
      store.load({ ...DOC });
      editor.viewport.panBy(10, 0);
    }
    expect(heard).toEqual([
      'attach',
      'replaced',
      'read-only',
      'editable',
      'off',
      'attach',
      'replaced',
      'read-only',
      'editable',
      'off',
    ]);
  });

  it('keep working across a change of the other definitions', async () => {
    heard = [];
    const { store, editor } = await s.open(DOC, { extensions: [...PLUGINS] });
    editor.setDefinitions({ shapes: [], rules: [] });
    editor.setDefinitions({ extensions: [...PLUGINS].reverse() });
    await exercise(store, editor);
    expect(heard).toEqual(['attach']);
    expect(pinIn()).toHaveLength(1);
  });
});

const isPinned = (n: DiagramNode) =>
  (n.meta as { pinned?: boolean } | undefined)?.pinned === true;

/** Keeps every pinned node: a change that would take one away, or move
 *  one, is refused before it lands, whoever makes it. */
const keepPinned: EditorExtension = (_element, _store, ctx) => {
  ctx.addPolicy({
    canChange: ({ doc, after }) => {
      for (const n of doc.nodes.filter(isPinned)) {
        const now = after.nodes.find(m => m.id === n.id);
        if (!now) return { allowed: false, reason: 'pinned' };
        if (now.x !== n.x || now.y !== n.y)
          return { allowed: false, reason: 'pinned' };
      }
      return true;
    },
  });
};

class Data {
  readonly items = new Map<string, string>();
  setData(type: string, value: string): void {
    this.items.set(type, value);
  }
  getData(type: string): string {
    return this.items.get(type) ?? '';
  }
}

describe('plugins that answer the store’s policy', () => {
  const s = setUpSessions();

  const center = (editor: EditorSession, id: string) => {
    const b = editor.getGeometry()?.nodes.find(n => n.id === id);
    if (!b) throw new Error(`no box for ${id}`);
    return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  };

  it('refuse a delete of a pinned node by key, command, cut and undo', async () => {
    const said: string[] = [];
    const { store, editor } = await s.open(DOC, {
      extensions: [keepPinned],
      onClipboard: r => said.push(`${r.operation} ${r.status}`),
    });
    const before = store.getState().doc;
    // By key.
    store.select(['keep']);
    s.key('Delete');
    expect(store.getState().doc).toBe(before);
    // By command, through the session as a control would.
    expect(editor.perform({ type: 'command', name: 'deleteElements' })).toBe(
      false
    );
    expect(store.run(deleteElements, { ids: ['keep'] })).toMatchObject({
      refusal: { by: 'canChange', reason: 'pinned' },
    });
    // By cut, which then writes nothing.
    const data = new Data();
    const cut = new Event('cut', { bubbles: true, cancelable: true });
    Object.defineProperty(cut, 'clipboardData', { value: data });
    s.svg().dispatchEvent(cut);
    expect(data.items.size).toBe(0);
    expect(said).toEqual(['cut refused']);
    expect(store.getState().doc).toBe(before);
    expect(store.getState().canUndo).toBe(false);
    // By undo of its creation, which leaves the step to undo and redo.
    store.run(addNode, {
      node: { id: 'new', label: 'New', meta: { pinned: true } },
      at: { x: 0, y: 300 },
    });
    await settled(s, store);
    const history = store.getState().history;
    expect(store.undo()).toBe(false);
    expect(store.getState().history).toBe(history);
    expect(nodeOf(store, 'new')).toBeDefined();
    // Unpinned nodes still go.
    store.select(['b']);
    s.key('Delete');
    expect(store.getState().doc.nodes.map(n => n.id)).not.toContain('b');
  });

  it('end a refused drag clean, the picture as the document', async () => {
    const { store, editor } = await s.open(DOC, { extensions: [keepPinned] });
    const from = center(editor, 'keep');
    const sources: string[] = [];
    store.onOps(e => sources.push(e.source));
    s.drag(editor, from, { x: from.x + 120, y: from.y + 80 });
    s.runFrames();
    expect(nodeOf(store, 'keep')).toMatchObject({ x: 400, y: 0 });
    expect(center(editor, 'keep')).toEqual(from);
    expect(store.getState().gesture).toBe(false);
    expect(store.getState().canUndo).toBe(false);
    expect(sources.at(-1)).toBe('cancel');
    const overlay = editor.getOverlay();
    expect(overlay.drop).toBeNull();
    expect(overlay.guides).toHaveLength(0);
    // A drag of another node still lands.
    const a = center(editor, 'a');
    s.drag(editor, a, { x: a.x + 60, y: a.y });
    s.runFrames();
    expect(nodeOf(store, 'a').x).toBe(60);
  });

  it('are asked in the order attached, then the host’s, in every order', async () => {
    let asked: string[] = [];
    const plugin =
      (name: string): EditorExtension =>
      (_element, _store, ctx) => {
        ctx.addPolicy({
          canChange: () => {
            asked.push(name);
            return true;
          },
          onMove: q => {
            asked.push(`${name} move`);
            return { x: q.to.x + 1, y: q.to.y };
          },
        });
      };
    const one = plugin('one');
    const two = plugin('two');
    for (const order of orders([one, two])) {
      const names = order.map(p => (p === one ? 'one' : 'two'));
      asked = [];
      const { store, editor } = await s.open(DOC, {
        extensions: order,
        canChange: () => {
          asked.push('host');
          return true;
        },
        onMove: q => {
          asked.push('host move');
          return q.to;
        },
      });
      store.run(relabel, { id: 'a', label: 'A' });
      expect(asked).toEqual([...names, 'host']);
      asked = [];
      // Through the session, which gives the boxes as they are drawn.
      editor.perform({
        type: 'command',
        name: 'moveBy',
        args: { ids: ['a'], by: { x: 10, y: 0 } },
      });
      // The session asks before it runs, and the store as it runs.
      expect(asked.slice(0, 3)).toEqual([
        ...names.map(n => `${n} move`),
        'host move',
      ]);
      expect(asked.slice(-3)).toEqual([...names, 'host']);
      // Each plugin's amendment is kept: 10, then one each.
      expect(nodeOf(store, 'a').x).toBe(12);
      // The host's policy given again replaces its own alone.
      asked = [];
      store.setPolicy({
        canChange: () => {
          asked.push('host2');
          return true;
        },
      });
      store.run(relabel, { id: 'a', label: 'A2' });
      expect(asked).toEqual([...names, 'host2']);
      editor.destroy();
      // Taken off with the session: the host's alone is asked.
      asked = [];
      store.run(relabel, { id: 'a', label: 'A3' });
      expect(asked).toEqual(['host2']);
    }
  });

  it('let go of their rule when taken off', async () => {
    const { store, editor } = await s.open(DOC, { extensions: [keepPinned] });
    expect(store.run(deleteElements, { ids: ['keep'] }).ok).toBe(true);
    expect(nodeOf(store, 'keep')).toBeDefined();
    editor.setDefinitions({ extensions: [] });
    expect(store.getState().policy.canChange).toBeUndefined();
    store.run(deleteElements, { ids: ['keep'] });
    expect(store.getState().doc.nodes.map(n => n.id)).not.toContain('keep');
  });

  it('keep their answers when the host writes its policy', async () => {
    const { store, editor } = await s.open(DOC, {
      extensions: [keepPinned],
      readOnly: false,
    });
    store.setPolicy({ abilities: { move: false } });
    store.setPolicy({ ...store.getState().policy, abilities: {} });
    expect(store.run(deleteElements, { ids: ['keep'] })).toMatchObject({
      refusal: { by: 'canChange' },
    });
    // Read-only still wins over every answer.
    store.setPolicy({ readOnly: true });
    expect(store.run(deleteElements, { ids: ['keep'] })).toMatchObject({
      refusal: { by: 'readOnly' },
    });
    editor.destroy();
  });
});
