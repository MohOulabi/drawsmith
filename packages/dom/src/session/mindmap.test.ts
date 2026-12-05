// @vitest-environment happy-dom
import type { DiagramDoc, Id, Point } from '@drawsmith/core';
import { mindMap } from '@drawsmith/core/kinds';
import { describe, expect, it, vi } from 'vitest';
import type { FieldEvent } from './field';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

// A mind map in the editor: its own keys (Tab adds a child, Enter a
// sibling, Space folds, Escape then Tab leaves), what it says when it
// takes the keyboard, and dragging a topic onto another.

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

const input = (value: string): FieldEvent => ({ type: 'input', value });
const press = (key: string, more: Partial<FieldEvent> = {}): FieldEvent =>
  ({
    type: 'key',
    key,
    shift: false,
    alt: false,
    mod: false,
    composing: false,
    ...more,
  }) as FieldEvent;

/** Each node's children in line order, from the document. */
function kids(editor: EditorSession, doc: DiagramDoc, id: Id): Id[] {
  void editor;
  return doc.edges.filter(e => e.from === id).map(e => e.to);
}

/** Waits for the field of the node just added to open. */
async function fieldOpens(editor: EditorSession): Promise<Id> {
  await vi.waitFor(() => {
    s.runFrames();
    expect(editor.getOverlay().field).not.toBeNull();
  });
  return editor.getOverlay().field?.id as Id;
}

function middle(editor: EditorSession, id: Id): Point {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

describe("a mind map's keys", () => {
  it('Tab adds a child and opens its text; Enter there commits it', async () => {
    const { store, editor } = await s.open(MAP);
    store.select(['b']);
    const e = keyDown('Tab');
    expect(e.defaultPrevented).toBe(true);
    const made = store.getState().selection[0] as Id;
    expect(kids(editor, store.getState().doc, 'b')).toEqual([made]);
    expect(await fieldOpens(editor)).toBe(made);
    editor.field(input('Child'));
    expect(editor.field(press('Enter'))).toBe('handled');
    expect(editor.getOverlay().field).toBeNull();
    expect(store.getState().doc.nodes.find(n => n.id === made)?.label).toBe(
      'Child'
    );
  });

  it('Tab in the field commits it and adds a child of that topic', async () => {
    const { store, editor } = await s.open(MAP);
    store.select(['b']);
    keyDown('Tab');
    const first = await fieldOpens(editor);
    editor.field(input('Under beta'));
    expect(editor.field(press('Tab'))).toBe('handled');
    const doc = store.getState().doc;
    expect(doc.nodes.find(n => n.id === first)?.label).toBe('Under beta');
    const second = store.getState().selection[0] as Id;
    expect(kids(editor, doc, first)).toEqual([second]);
  });

  it('Enter on a selected topic adds a sibling after it; F2 edits it', async () => {
    const { store, editor } = await s.open(MAP);
    store.select(['a1']);
    keyDown('Enter');
    const made = store.getState().selection[0] as Id;
    expect(kids(editor, store.getState().doc, 'a')).toEqual(['a1', made, 'a2']);
    expect(await fieldOpens(editor)).toBe(made);
    editor.field(press('Escape'));
    store.select(['a2']);
    keyDown('F2');
    expect(editor.getOverlay().field?.id).toBe('a2');
  });

  it('Enter opens the new sibling in the look of its place, its source kept', async () => {
    const { store, editor } = await s.open(MAP);
    store.select(['a1']);
    const drawn = editor
      .getScene()
      ?.items.find(i => i.id === 'a1' && i.part === 'node')
      ?.elements.find(e => e.type === 'text');
    keyDown('F2');
    const own = editor.getOverlay().field;
    expect(own?.id).toBe('a1');
    // The field over a topic is in the text the topic is drawn in.
    expect(drawn && 'fontWeight' in drawn ? drawn.fontWeight : 0).toBe(
      own?.fontWeight
    );
    editor.field(press('Escape'));
    store.select(['a1']);
    keyDown('Enter');
    const made = await fieldOpens(editor);
    expect(made).not.toBe('a1');
    expect(kids(editor, store.getState().doc, 'a')).toEqual(['a1', made, 'a2']);
    expect(store.getState().doc.nodes.find(n => n.id === 'a1')?.label).toBe(
      'One'
    );
    // A leaf as its siblings are, never the root's bolder text.
    const field = editor.getOverlay().field;
    expect(field?.fontWeight).toBe(own?.fontWeight);
    expect(field?.fontSize).toBe(own?.fontSize);
    // Enter in the field keeps what was typed and adds nothing.
    editor.field(input('Three'));
    expect(editor.field(press('Enter'))).toBe('handled');
    const doc = store.getState().doc;
    expect(doc.nodes.find(n => n.id === made)?.label).toBe('Three');
    expect(doc.nodes.length).toBe(MAP.nodes.length + 1);
    expect(editor.getOverlay().field).toBeNull();
  });

  it('Shift+Tab outdents, Alt with Up and Down reorder, Space folds', async () => {
    const { store } = await s.open(MAP);
    store.select(['a2']);
    keyDown('ArrowUp', { altKey: true });
    expect(kids(null as never, store.getState().doc, 'a')).toEqual([
      'a2',
      'a1',
    ]);
    keyDown('Tab', { shiftKey: true });
    expect(kids(null as never, store.getState().doc, 'r')).toEqual([
      'a',
      'a2',
      'b',
    ]);
    store.select(['a']);
    keyDown(' ');
    expect(store.getState().doc.nodes.find(n => n.id === 'a')?.collapsed).toBe(
      true
    );
    keyDown(' ');
    expect(
      store.getState().doc.nodes.find(n => n.id === 'a')?.collapsed
    ).toBeUndefined();
  });

  it('builds a three-level map from an empty one with the keyboard alone', async () => {
    const { store, editor } = await s.open({
      version: 1,
      kind: 'mindmap',
      nodes: [],
      edges: [],
    });
    // Type: the first topic, its text started with the key.
    expect(keyDown('P').defaultPrevented).toBe(true);
    const root = await fieldOpens(editor);
    expect(editor.getOverlay().field?.initial).toBe('P');
    editor.field(input('Plan'));
    // Tab: a child; type; Tab: a grandchild; type; Enter commits.
    editor.field(press('Tab'));
    const child = await fieldOpens(editor);
    editor.field(input('Build'));
    editor.field(press('Tab'));
    const grand = await fieldOpens(editor);
    editor.field(input('Tests'));
    editor.field(press('Enter'));
    // Enter: a sibling of the grandchild; type; Enter.
    keyDown('Enter');
    const sib = await fieldOpens(editor);
    editor.field(input('Docs'));
    editor.field(press('Enter'));
    const doc = store.getState().doc;
    const label = (id: Id) => doc.nodes.find(n => n.id === id)?.label;
    expect([root, child, grand, sib].map(label)).toEqual([
      'Plan',
      'Build',
      'Tests',
      'Docs',
    ]);
    expect(kids(editor, doc, root)).toEqual([child]);
    expect(kids(editor, doc, child)).toEqual([grand, sib]);
  });

  it('arrows move to the parent, a child and a sibling, as drawn', async () => {
    const { store, editor } = await s.open(MAP);
    const right = (id: Id) => middle(editor, id).x > middle(editor, 'r').x;
    // Alpha's branch is on the right: in to its parent, out to a child.
    expect(right('a')).toBe(true);
    store.select(['a']);
    keyDown('ArrowRight');
    expect(store.getState().selection).toEqual(['a1']);
    keyDown('ArrowDown');
    expect(store.getState().selection).toEqual(['a2']);
    keyDown('ArrowUp');
    expect(store.getState().selection).toEqual(['a1']);
    keyDown('ArrowLeft');
    keyDown('ArrowLeft');
    expect(store.getState().selection).toEqual(['r']);
    // Beta is on the left: Left from the root reaches it.
    keyDown('ArrowLeft');
    expect(store.getState().selection).toEqual(['b']);
  });

  it('a letter edits the selected topic, else picks a tool; Space folds, else pans', async () => {
    const { store, editor } = await s.open(MAP);
    // A topic selected: a letter types into it, as everywhere.
    store.select(['a1']);
    expect(keyDown('l').defaultPrevented).toBe(true);
    expect(editor.getOverlay().field).toMatchObject({ id: 'a1', initial: 'l' });
    editor.field(press('Escape'));
    expect(editor.getTool()).toBe('select');
    // Nothing selected: the letter is its tool's.
    store.clearSelection();
    keyDown('l');
    expect(editor.getTool()).toBe('connect');
    keyDown('v');
    expect(editor.getTool()).toBe('select');
    // Space with a topic selected folds it, and is not held for panning.
    store.select(['a']);
    keyDown(' ');
    expect(store.getState().doc.nodes.find(n => n.id === 'a')?.collapsed).toBe(
      true
    );
    expect(s.svg().style.cursor).not.toBe('grab');
    s.svg().dispatchEvent(
      new KeyboardEvent('keyup', { key: ' ', bubbles: true })
    );
    // With nothing selected, Space held pans, as everywhere.
    store.clearSelection();
    const before = JSON.stringify(store.getState().doc);
    keyDown(' ');
    s.runFrames();
    expect(s.svg().style.cursor).toBe('grab');
    expect(JSON.stringify(store.getState().doc)).toBe(before);
    s.svg().dispatchEvent(
      new KeyboardEvent('keyup', { key: ' ', bubbles: true })
    );
  });

  it('starts the first topic of an empty map with any letter, tool keys too', async () => {
    const { store, editor } = await s.open({
      version: 1,
      kind: 'mindmap',
      nodes: [],
      edges: [],
    });
    expect(keyDown('v').defaultPrevented).toBe(true);
    expect(store.getState().doc.nodes).toHaveLength(1);
    await fieldOpens(editor);
    expect(editor.getOverlay().field?.initial).toBe('v');
  });

  it('lets Escape then Tab leave the canvas', async () => {
    const { store } = await s.open(MAP);
    store.select(['a']);
    keyDown('Escape');
    const tab = keyDown('Tab');
    expect(tab.defaultPrevented).toBe(false);
    expect(store.getState().doc.nodes).toHaveLength(MAP.nodes.length);
  });

  it('says once how its keys go when it takes the keyboard', async () => {
    const { editor } = await s.open(MAP);
    s.svg().dispatchEvent(new FocusEvent('focus'));
    expect(editor.getAnnouncement()).toBe(mindMap.words?.keysHelp);
  });

  it('takes Tab again once a topic is chosen after Escape', async () => {
    const { store } = await s.open(MAP);
    store.select(['a']);
    keyDown('Escape');
    store.select(['b']);
    expect(keyDown('Tab').defaultPrevented).toBe(true);
    expect(store.getState().doc.nodes).toHaveLength(MAP.nodes.length + 1);
  });

  it('leaves Tab to the page in every other diagram', async () => {
    const { store } = await s.open({ ...MAP, kind: 'flowchart' });
    store.select(['a']);
    expect(keyDown('Tab').defaultPrevented).toBe(false);
    expect(store.getState().doc.nodes).toHaveLength(MAP.nodes.length);
  });
});

describe('dragging a topic', () => {
  it('moves it, with its branch, under the topic it is dropped on', async () => {
    const { store, editor } = await s.open(MAP);
    // Opened as one mind map region on a free canvas.
    const loaded = store.getState().doc;
    s.drag(editor, middle(editor, 'a'), middle(editor, 'b'));
    const doc = store.getState().doc;
    expect(kids(editor, doc, 'b')).toEqual(['a']);
    expect(kids(editor, doc, 'a')).toEqual(['a1', 'a2']);
    expect(store.getState().history.undo).toHaveLength(1);
    expect(store.undo()).toBe(true);
    expect(store.getState().doc).toEqual(loaded);
  });

  it('outlines the target while dragging and shows where it lands', async () => {
    const { editor } = await s.open(MAP);
    const from = middle(editor, 'b');
    const to = middle(editor, 'a');
    s.pointer(editor, s.svg(), 'pointerdown', from);
    for (let i = 1; i <= 4; i++)
      s.pointer(editor, window, 'pointermove', {
        x: from.x + ((to.x - from.x) * i) / 4,
        y: from.y + ((to.y - from.y) * i) / 4,
      });
    s.runFrames();
    const o = editor.getOverlay();
    expect(o.drop).toMatchObject({ type: 'node', id: 'a' });
    expect(o.insert).not.toBeNull();
    expect(o.ghost).not.toBeNull();
    // Escape takes it back.
    keyDown('Escape');
    s.pointer(editor, window, 'pointerup', to);
    expect(editor.getOverlay().drop).toBeNull();
  });

  it('drops between two siblings', async () => {
    const { store, editor } = await s.open({
      ...MAP,
      nodes: [...MAP.nodes, { id: 'a3', label: 'Three' }],
      edges: [...MAP.edges, { id: 'aa3', from: 'a', to: 'a3' }],
    });
    const g = editor.getGeometry();
    const one = g?.nodes.find(n => n.id === 'a1');
    const two = g?.nodes.find(n => n.id === 'a2');
    if (!one || !two) throw new Error('not drawn');
    const gap = {
      x: one.x + one.w / 2,
      y: (one.y + one.h + two.y) / 2,
    };
    s.drag(editor, middle(editor, 'a3'), gap);
    expect(kids(editor, store.getState().doc, 'a')).toEqual(['a1', 'a3', 'a2']);
  });

  it('moves under another topic with a finger too', async () => {
    const { store, editor } = await s.open(MAP);
    const from = middle(editor, 'a');
    const to = middle(editor, 'b');
    const touch = { pointerType: 'touch', isPrimary: true } as const;
    s.pointer(editor, s.svg(), 'pointerdown', from, touch);
    for (let i = 1; i <= 6; i++) {
      s.pointer(
        editor,
        window,
        'pointermove',
        {
          x: from.x + ((to.x - from.x) * i) / 6,
          y: from.y + ((to.y - from.y) * i) / 6,
        },
        touch
      );
      s.runFrames();
    }
    s.pointer(editor, window, 'pointerup', to, touch);
    s.runFrames();
    expect(kids(editor, store.getState().doc, 'b')).toEqual(['a']);
  });

  it('asks the connection rule about the new line, and says a refusal', async () => {
    const { store, editor } = await s.open(MAP, {
      canConnect: q =>
        q.from.id === 'b' ? { allowed: false, reason: 'Beta is full' } : true,
    });
    const loaded = store.getState().doc;
    s.drag(editor, middle(editor, 'a'), middle(editor, 'b'));
    expect(store.getState().doc).toEqual(loaded);
    expect(editor.getConnectionRefusal()?.reason).toBe('Beta is full');
  });

  it('does nothing dropped on its own branch', async () => {
    const { store, editor } = await s.open(MAP);
    const loaded = store.getState().doc;
    s.drag(editor, middle(editor, 'a'), middle(editor, 'a1'));
    expect(store.getState().doc).toEqual(loaded);
  });
});
