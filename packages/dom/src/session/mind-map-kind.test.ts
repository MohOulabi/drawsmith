// @vitest-environment happy-dom
/* The library's mind map as a kind: an editor edits mind maps by it, a
   host gives it to show its plus handles, and a kind started from it
   changes one thing and keeps the rest. Then the doors it goes through,
   each with a kind of a host's own. */

import {
  type DiagramDoc,
  defineKind,
  type Id,
  type Kind,
  type Point,
} from '@drawsmith/core';
import { mindMap } from '@drawsmith/core/kinds';
import { describe, expect, it, vi } from 'vitest';
import {
  EDITED_TIMELINE,
  timelineDoc,
} from '../../../core/src/kinds/test-timeline';
import { DEFAULT_BINDINGS, defaultBindings, kindBindings } from '../keys';
import { DEFAULT_LABELS, mergeLabels } from '../labels';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const MAP: DiagramDoc = {
  version: 1,
  kind: 'mindmap',
  nodes: [
    { id: 'r', label: 'Root' },
    { id: 'a', label: 'Alpha' },
    { id: 'a1', label: 'One' },
    { id: 'a2', label: 'Two' },
    { id: 'b', label: 'Beta' },
  ],
  edges: [
    { id: 'ra', from: 'r', to: 'a', toHead: 'none' },
    { id: 'aa1', from: 'a', to: 'a1', toHead: 'none' },
    { id: 'aa2', from: 'a', to: 'a2', toHead: 'none' },
    { id: 'rb', from: 'r', to: 'b', toHead: 'none' },
  ],
};

const s = setUpSessions();

function keyDown(k: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const e = new KeyboardEvent('keydown', {
    key: k,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  s.svg().dispatchEvent(e);
  return e;
}

const kids = (doc: DiagramDoc, id: Id): Id[] =>
  doc.edges.filter(e => e.from === id).map(e => e.to);

function middle(editor: EditorSession, id: Id): Point {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

function click(editor: EditorSession, at: Point) {
  s.pointer(editor, s.svg(), 'pointerdown', at);
  s.pointer(editor, window, 'pointerup', at);
  s.runFrames();
}

const handles = (editor: EditorSession) =>
  editor.getOverlay().kindHandles.map(h => h.name);

describe('the mind map kind in an editor', () => {
  it('brings the mind map’s keys of the default bindings', () => {
    const own = DEFAULT_BINDINGS.filter(
      b => (b as { kind?: string }).kind === 'mindmap'
    );
    expect(own).toEqual(kindBindings([mindMap]));
    expect(own).toEqual([
      { keys: 'Tab', command: 'addChild', kind: 'mindmap' },
      { keys: 'Enter', command: 'addSibling', kind: 'mindmap' },
      { keys: 'Shift+Tab', command: 'outdent', kind: 'mindmap' },
      {
        keys: 'Alt+ArrowUp',
        command: 'moveSibling',
        args: { dir: 'before' },
        kind: 'mindmap',
      },
      {
        keys: 'Alt+ArrowDown',
        command: 'moveSibling',
        args: { dir: 'after' },
        kind: 'mindmap',
      },
      { keys: 'Space', command: 'setCollapsed', kind: 'mindmap' },
      {
        keys: 'ArrowLeft',
        action: { type: 'selectLeft' },
        repeat: true,
        kind: 'mindmap',
      },
      {
        keys: 'ArrowRight',
        action: { type: 'selectRight' },
        repeat: true,
        kind: 'mindmap',
      },
      {
        keys: 'ArrowUp',
        action: { type: 'selectUp' },
        repeat: true,
        kind: 'mindmap',
      },
      {
        keys: 'ArrowDown',
        action: { type: 'selectDown' },
        repeat: true,
        kind: 'mindmap',
      },
    ]);
  });

  it('gives a kind of its name the place of its keys, none twice', () => {
    const mine = defineKind({
      extends: mindMap,
      name: mindMap.name,
      keys: { Tab: null },
    });
    const list = defaultBindings([mine]).filter(
      b => (b as { kind?: string }).kind === 'mindmap'
    );
    expect(list).toEqual(kindBindings([mine]));
    expect(list.some(b => b.keys === 'Tab')).toBe(false);
  });

  it('shows its plus handles only where the host gives it', async () => {
    const bare = await s.open(MAP);
    bare.store.select(['a1']);
    s.runFrames();
    expect(handles(bare.editor)).toEqual([]);
    bare.editor.destroy();

    const { store, editor } = await s.open(MAP, { kinds: [mindMap] });
    store.select(['a1']);
    s.runFrames();
    expect(handles(editor)).toEqual(['addChild', 'addSibling']);
    expect(editor.getOverlay().kindHandles.map(h => h.word)).toEqual([
      DEFAULT_LABELS.commands.addChild,
      DEFAULT_LABELS.commands.addSibling,
    ]);
    // The root has no sibling to add, and two topics show none.
    store.select(['r']);
    s.runFrames();
    expect(handles(editor)).toEqual(['addChild']);
    store.select(['a1', 'a2']);
    s.runFrames();
    expect(handles(editor)).toEqual([]);
  });

  it('adds a child at a press on the plus, with its field open', async () => {
    const { store, editor } = await s.open(MAP, { kinds: [mindMap] });
    store.select(['a1']);
    s.runFrames();
    const plus = editor
      .getOverlay()
      .kindHandles.find(h => h.name === 'addChild');
    if (!plus) throw new Error('no plus');
    click(editor, { x: plus.x, y: plus.y });
    const doc = store.getState().doc;
    const [made] = store.getState().selection;
    expect(doc.nodes).toHaveLength(MAP.nodes.length + 1);
    expect(kids(doc, 'a1')).toEqual([made]);
    await vi.waitFor(() => {
      s.runFrames();
      expect(editor.getOverlay().field?.id).toBe(made);
    });
    // The handles step aside while the text is typed.
    expect(handles(editor)).toEqual([]);
  });
});

describe('a kind started from the mind map', () => {
  it('moves only the plus it says, and keeps the rest', async () => {
    const FAR = 60;
    const mine = defineKind({
      extends: mindMap,
      name: mindMap.name,
      handles: (ctx, thing) =>
        (mindMap.handles?.(ctx, thing) ?? []).map(h =>
          h.name === 'addChild' ? { ...h, offset: { x: FAR, y: 0 } } : h
        ),
    });
    const marks = async (kind: Kind) => {
      const { store, editor } = await s.open(MAP, { kinds: [kind] });
      store.select(['a1']);
      s.runFrames();
      const out = editor.getOverlay().kindHandles;
      const zoom = editor.getOverlay().zoom;
      editor.destroy();
      return { out, zoom };
    };
    const ours = await marks(mindMap);
    const theirs = await marks(mine);
    const [child, sibling] = ours.out;
    const [farChild, sameSibling] = theirs.out;
    expect(sameSibling).toEqual(sibling);
    expect(farChild?.y).toBe(child?.y);
    expect((farChild?.x ?? 0) - (child?.x ?? 0)).toBeCloseTo(
      (FAR - 18) / theirs.zoom
    );

    // Its keys and its drag are the mind map's still.
    const { store, editor } = await s.open(MAP, { kinds: [mine] });
    store.select(['b']);
    expect(keyDown('Tab').defaultPrevented).toBe(true);
    expect(store.getState().doc.nodes).toHaveLength(MAP.nodes.length + 1);
    store.undo();
    s.runFrames();
    s.drag(editor, middle(editor, 'a'), middle(editor, 'b'));
    expect(kids(store.getState().doc, 'b')).toEqual(['a']);
  });

  it('with the topic move left out, takes no topic under another', async () => {
    const mine = defineKind({
      extends: mindMap,
      name: mindMap.name,
      editing: { moves: { topic: null } },
    });
    expect(mine.editing?.moves).toBeUndefined();
    const { store, editor } = await s.open(MAP, { kinds: [mine] });
    const loaded = store.getState().doc;
    s.drag(editor, middle(editor, 'a'), middle(editor, 'b'));
    expect(store.getState().doc.edges).toEqual(loaded.edges);
    expect(editor.getOverlay().drop).toBeNull();
    // The rest is the mind map's still.
    store.select(['b']);
    keyDown('Tab');
    expect(kids(store.getState().doc, 'b')).toHaveLength(1);
  });
});

describe('what a kind of a host’s own says through the same doors', () => {
  it('says its keys once when the canvas takes the keyboard', async () => {
    const kind = defineKind({
      extends: EDITED_TIMELINE,
      name: EDITED_TIMELINE.name,
      words: { keysHelp: 'Timeline. Enter adds an event.' },
    });
    const { store, editor } = await s.open(timelineDoc(), { kinds: [kind] });
    s.svg().dispatchEvent(new FocusEvent('focus'));
    expect(editor.getAnnouncement()).toBe('Timeline. Enter adds an event.');
    store.select(['launch']);
    s.runFrames();
    const after = editor.getAnnouncement();
    s.svg().dispatchEvent(new FocusEvent('focus'));
    expect(editor.getAnnouncement()).toBe(after);
  });

  it('says a host’s word for it in place of the kind’s own', async () => {
    const { editor } = await s.open(MAP, {
      labels: mergeLabels({
        kinds: { mindmap: { words: { keysHelp: 'A map.' } } },
      }),
    });
    s.svg().dispatchEvent(new FocusEvent('focus'));
    expect(editor.getAnnouncement()).toBe('A map.');
  });

  it('adds the first node of an empty document at a typed character', async () => {
    const { store, editor } = await s.open(
      timelineDoc({ nodes: [], edges: [] }),
      { kinds: [EDITED_TIMELINE] }
    );
    expect(keyDown('x').defaultPrevented).toBe(true);
    const [made] = store.getState().selection;
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual([made]);
    await vi.waitFor(() => {
      s.runFrames();
      expect(editor.getOverlay().field?.id).toBe(made);
    });
  });

  it('leaves a typed character alone where the kind adds nothing', async () => {
    const kind = defineKind({
      extends: EDITED_TIMELINE,
      name: EDITED_TIMELINE.name,
      editing: { add: () => null },
    });
    const { store } = await s.open(timelineDoc({ nodes: [], edges: [] }), {
      kinds: [kind],
    });
    keyDown('x');
    expect(store.getState().doc.nodes).toEqual([]);
  });

  it('does what its Tab does after Tab in a text field', async () => {
    const kind = defineKind({
      extends: EDITED_TIMELINE,
      name: EDITED_TIMELINE.name,
      keys: { Tab: 'addAfter' },
    });
    const { store, editor } = await s.open(timelineDoc(), { kinds: [kind] });
    store.select(['launch']);
    s.runFrames();
    keyDown('F2');
    await vi.waitFor(() => {
      s.runFrames();
      expect(editor.getOverlay().field).not.toBeNull();
    });
    editor.field({
      type: 'key',
      key: 'Tab',
      shift: false,
      alt: false,
      mod: false,
      composing: false,
    });
    expect(store.getState().doc.nodes).toHaveLength(4);
  });

  it('walks where the kind says with a key bound to a walk', async () => {
    const kind = defineKind({
      extends: EDITED_TIMELINE,
      name: EDITED_TIMELINE.name,
      editing: {
        // Up always goes to the first event, wherever it is drawn.
        walk: (unit, _from, way) =>
          way === 'up' ? unit.nodes[0]?.id : undefined,
        order: doc => doc.nodes.map(n => n.id).reverse(),
      },
      keys: { ArrowUp: { walk: 'up' } },
    });
    const { store } = await s.open(timelineDoc(), { kinds: [kind] });
    store.select(['today']);
    s.runFrames();
    expect(keyDown('ArrowUp').defaultPrevented).toBe(true);
    expect(store.getState().selection).toEqual(['founded']);
  });

  it('copies with Alt held where the move says it copies', async () => {
    const seen: (boolean | undefined)[] = [];
    const base = EDITED_TIMELINE.editing?.moves?.event;
    if (!base) throw new Error('no event move');
    const kind = defineKind({
      extends: EDITED_TIMELINE,
      name: EDITED_TIMELINE.name,
      editing: {
        moves: {
          event: {
            ...base,
            copies: true,
            land(ctx, ids, pointer) {
              seen.push(pointer.copy);
              return base.land(ctx, ids, pointer);
            },
          },
        },
      },
    });
    const { store, editor } = await s.open(timelineDoc(), { kinds: [kind] });
    const from = middle(editor, 'founded');
    const to = middle(editor, 'today');
    s.drag(editor, from, { x: to.x + 80, y: to.y }, { init: { altKey: true } });
    const doc = store.getState().doc;
    expect(seen.at(-1)).toBe(true);
    expect(doc.nodes).toHaveLength(4);
    // The event stays, and its copy lands where it was let go.
    expect(doc.nodes.map(n => n.id)).toEqual(
      expect.arrayContaining(['founded', 'launch', 'today'])
    );
    expect(store.getState().history.undo).toHaveLength(1);
  });

  it('takes no press for a move that needs a switch that is off', async () => {
    const base = EDITED_TIMELINE.editing?.moves?.event;
    if (!base) throw new Error('no event move');
    const kind = defineKind({
      extends: EDITED_TIMELINE,
      name: EDITED_TIMELINE.name,
      editing: { moves: { event: { ...base, needs: ['connect'] } } },
    });
    const { store, editor } = await s.open(timelineDoc(), {
      kinds: [kind],
      abilities: { connect: false },
    });
    const loaded = store.getState().doc;
    const to = middle(editor, 'today');
    s.drag(editor, middle(editor, 'founded'), { x: to.x + 80, y: to.y });
    expect(store.getState().doc).toBe(loaded);
  });

  it('tells a move which things are locked', async () => {
    const base = EDITED_TIMELINE.editing?.moves?.event;
    if (!base) throw new Error('no event move');
    const locked: boolean[] = [];
    const kind = defineKind({
      extends: EDITED_TIMELINE,
      name: EDITED_TIMELINE.name,
      editing: {
        moves: {
          event: {
            ...base,
            of: (el, ctx) => {
              locked.push(ctx.locked(el.id));
              return true;
            },
          },
        },
      },
    });
    const doc = timelineDoc();
    const { editor } = await s.open(
      {
        ...doc,
        nodes: doc.nodes.map(n =>
          n.id === 'launch' ? { ...n, locked: true } : n
        ),
      },
      { kinds: [kind] }
    );
    s.pointer(editor, s.svg(), 'pointerdown', middle(editor, 'launch'));
    s.pointer(editor, window, 'pointerup', middle(editor, 'launch'));
    s.pointer(editor, s.svg(), 'pointerdown', middle(editor, 'today'));
    s.pointer(editor, window, 'pointerup', middle(editor, 'today'));
    expect(locked).toContain(true);
    expect(locked).toContain(false);
  });
});
