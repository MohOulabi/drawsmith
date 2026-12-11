// @vitest-environment happy-dom
/* The library's sequence diagram as a kind in an editor: a kind of its
   name given by the host takes its place, changes one move or takes one
   out, and keeps the rest. */

import { type DiagramDoc, defineKind, type NodeBox } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { sequence } from '@drawsmith/core/kinds';
import { describe, expect, it } from 'vitest';
import { mergeLabels } from '../labels';
import { CONNECT_TOOL } from './gestures/connect';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const s = setUpSessions();

const SEQ: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Web app', shape: 'lifeline' },
    { id: 'b', label: 'Orders', shape: 'lifeline' },
    { id: 'c', label: 'Payments', shape: 'lifeline' },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'order' },
    { id: 'm1', from: 'b', to: 'c', variant: 'message', label: 'charge' },
  ],
};

function head(editor: EditorSession, id: string): NodeBox {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  return b;
}

const stem = (editor: EditorSession, id: string): number =>
  head(editor, id).x + head(editor, id).w / 2;

function line(editor: EditorSession, id: string): number {
  const y = editor.getGeometry()?.edges.find(e => e.id === id)?.points[0]?.y;
  if (y === undefined) throw new Error(`no ${id}`);
  return y;
}

const lifelines = (store: DiagramStore) =>
  store
    .getState()
    .doc.nodes.filter(n => n.shape === 'lifeline')
    .map(n => n.id);

const messages = (store: DiagramStore) =>
  store
    .getState()
    .doc.edges.filter(e => e.variant === 'message')
    .map(e => e.id);

/** A drag of the header of `id` by `dx`. */
function dragHead(editor: EditorSession, id: string, dx: number): void {
  const b = head(editor, id);
  const from = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  s.drag(editor, from, { x: from.x + dx, y: from.y });
  s.runFrames();
}

/** A drag from the stem of `from` to the stem of `to`, between the two
 *  messages. */
function drawLine(editor: EditorSession, from: string, to: string): void {
  const y = (line(editor, 'm0') + line(editor, 'm1')) / 2;
  s.drag(editor, { x: stem(editor, from), y }, { x: stem(editor, to), y });
  s.runFrames();
}

describe('a kind of the host’s named sequence', () => {
  it('edits as the library’s does when it changes nothing', async () => {
    const mine = defineKind({ extends: sequence, name: 'sequence' });
    for (const kinds of [undefined, [mine]]) {
      const { store, editor } = await s.open(SEQ, kinds ? { kinds } : {});
      drawLine(editor, 'a', 'c');
      expect(messages(store)).toHaveLength(3);
      expect(editor.getAnnouncement()).toBe(
        'Added a message from Web app to Payments'
      );
      store.undo();
      s.runFrames();
      dragHead(editor, 'a', stem(editor, 'c') - stem(editor, 'a') + 40);
      expect(lifelines(store)).toEqual(['b', 'c', 'a']);
      editor.destroy();
    }
  });

  it('changes one move and keeps the rest', async () => {
    const lifeline = sequence.editing?.moves?.lifeline;
    if (!lifeline) throw new Error('no lifeline move');
    const mine = defineKind({
      extends: sequence,
      name: 'sequence',
      words: { first: 'It goes first.' },
      editing: {
        moves: {
          // Wherever a lifeline is let go, it goes first.
          lifeline: {
            ...lifeline,
            live: false,
            land: (ctx, ids) => ({
              run: {
                command: 'moveLifeline',
                args: { id: ids[0], index: 0 },
              },
              word: ctx.words.first ?? '',
            }),
          },
        },
      },
    });
    const { store, editor } = await s.open(SEQ, { kinds: [mine] });
    dragHead(editor, 'b', 30);
    expect(lifelines(store)).toEqual(['b', 'a', 'c']);
    expect(editor.getAnnouncement()).toBe('It goes first.');
    // A message is still drawn from a stem.
    drawLine(editor, 'a', 'c');
    expect(messages(store)).toHaveLength(3);
  });

  it('takes one move out and keeps the rest', async () => {
    const mine = defineKind({
      extends: sequence,
      name: 'sequence',
      editing: { moves: { draw: null } },
    });
    const { store, editor } = await s.open(SEQ, { kinds: [mine] });
    drawLine(editor, 'a', 'c');
    expect(messages(store)).toEqual(['m0', 'm1']);
    // The tail's handle is the sequence diagram's still.
    store.select(['b']);
    s.runFrames();
    expect(editor.getOverlay().handles.map(h => h.handle)).toContain('tail');
  });
});

/* The same diagram with a bar, a note and a fragment, as a region beside
   a box. */
const PARTS: DiagramDoc = {
  version: 1,
  groups: [{ id: 'seq', frame: false, layout: { name: 'sequence' } }],
  nodes: [
    { id: 'box', label: 'Box', x: -400, y: 0, w: 120, h: 60 },
    ...SEQ.nodes.map(n => ({ ...n, group: 'seq' })),
    {
      id: 'bar',
      shape: 'rect',
      lifeline: 'b',
      messageRange: { from: 0, to: 1 },
      group: 'seq',
    },
    {
      id: 'note',
      label: 'a note',
      shape: 'note',
      lifeline: 'a',
      messageRange: { from: 1, to: 1 },
      group: 'seq',
    },
    {
      id: 'loop',
      label: 'loop',
      shape: 'fragment',
      messageRange: { from: 1, to: 1 },
      group: 'seq',
    },
  ],
  edges: [...SEQ.edges],
};

/** The end of the tail of lifeline `id`. */
function tailEnd(editor: EditorSession, id: string): { x: number; y: number } {
  const b = head(editor, id);
  return { x: b.x + b.w / 2, y: b.y + b.h + (b.stem ?? 0) };
}

describe('the sequence diagram’s words take numbers in the editor’s language', () => {
  const lengthen = async (labels?: Parameters<typeof mergeLabels>[0]) => {
    const { store, editor } = await s.open(SEQ, {
      ...(labels ? { labels: mergeLabels(labels) } : {}),
    });
    store.select(['c']);
    s.runFrames();
    const from = tailEnd(editor, 'c');
    s.drag(editor, from, { x: from.x, y: from.y + 80 });
    return editor.getAnnouncement();
  };

  it('writes a tail’s length in Western digits in English', async () => {
    expect(await lengthen()).toMatch(/^The tail of Payments is [0-9]+ long\.$/);
  });

  it('writes a tail’s length in Arabic digits in Arabic', async () => {
    const said = await lengthen({
      number: n => n.toLocaleString('ar-u-nu-arab'),
      kinds: {
        sequence: { words: { tailLength: 'طول ذيل {name} {length}.' } },
      },
    });
    expect(said).toMatch(/^طول ذيل Payments [٠-٩٬]+\.$/);
  });
});

describe('a message or a lifeline at a limit', () => {
  it('shows the stop while dragged up and says why at the drop', async () => {
    const { store, editor } = await s.open(SEQ);
    s.runFrames();
    const y = line(editor, 'm0');
    const x = (stem(editor, 'a') + stem(editor, 'b')) / 2;
    s.drag(editor, { x, y }, { x, y: y - 60 }, { release: false });
    s.runFrames();
    expect(editor.getOverlay().stop).not.toBeNull();
    s.pointer(editor, window, 'pointerup', { x, y: y - 60 });
    s.runFrames();
    expect(messages(store)).toEqual(['m0', 'm1']);
    expect(line(editor, 'm0')).toBe(y);
    expect(editor.getAnnouncement()).toBe(
      'A message cannot go above the first row.'
    );
  });

  it('says why when Up is pressed on the first message, and Down on the last', async () => {
    const { store, editor } = await s.open(SEQ);
    store.select(['m0']);
    s.runFrames();
    s.key('ArrowUp');
    s.runFrames();
    expect(messages(store)).toEqual(['m0', 'm1']);
    expect(editor.getAnnouncement()).toBe(
      'A message cannot go above the first row.'
    );
    store.select(['m1']);
    s.runFrames();
    s.key('ArrowDown');
    s.runFrames();
    expect(messages(store)).toEqual(['m0', 'm1']);
    expect(editor.getAnnouncement()).toBe(
      'A message cannot go below the last row.'
    );
  });

  it('says why when a lifeline is stepped past the first or the last', async () => {
    const { store, editor } = await s.open(SEQ);
    store.select(['a']);
    s.runFrames();
    s.key('ArrowLeft');
    s.runFrames();
    expect(lifelines(store)).toEqual(['a', 'b', 'c']);
    expect(editor.getAnnouncement()).toBe('It is already the first lifeline.');
    store.select(['c']);
    s.runFrames();
    s.key('ArrowRight');
    s.runFrames();
    expect(lifelines(store)).toEqual(['a', 'b', 'c']);
    expect(editor.getAnnouncement()).toBe('It is already the last lifeline.');
  });
});

describe('what resizing a lifeline says', () => {
  it('says a tail dragged as a sentence with the lifeline’s name', async () => {
    const { store, editor } = await s.open(SEQ);
    store.select(['c']);
    s.runFrames();
    const from = tailEnd(editor, 'c');
    s.drag(editor, from, { x: from.x, y: from.y + 80 });
    s.runFrames();
    const stem = head(editor, 'c').stem ?? 0;
    expect(editor.getAnnouncement()).toBe(
      `The tail of Payments is ${stem} long.`
    );
  });

  it('says a header resized by its handles as a node’s resize is said', async () => {
    const { store, editor } = await s.open(PARTS);
    const said = (id: string) => {
      store.select([id]);
      s.runFrames();
      const e = editor.getOverlay().handles.find(h => h.handle === 'e');
      if (!e) throw new Error('no handle');
      s.drag(editor, e, { x: e.x + 20, y: e.y }, { mod: true });
      s.runFrames();
      return editor.getAnnouncement();
    };
    // A node's resize is named so, and the header's is said in the same
    // words.
    said('box');
    expect(store.getState().history.undo[0]?.name).toMatchObject({
      command: 'resize',
      names: ['Box'],
    });
    expect(said('b')).toBe('Resized Orders');
  });
});

describe('Shift while a message or a tail is dragged', () => {
  it('moves a message dragged further across than down', async () => {
    const { store, editor } = await s.open(PARTS);
    const a = line(editor, 'm0');
    const b = line(editor, 'm1');
    const x = (stem(editor, 'b') + stem(editor, 'c')) / 2;
    s.drag(
      editor,
      { x, y: b },
      { x: x + 4 * (b - a), y: a - 20 },
      { init: { shiftKey: true } }
    );
    expect(messages(store)).toEqual(['m1', 'm0']);
  });

  it('lengthens a tail dragged further across than down', async () => {
    const { store, editor } = await s.open(SEQ);
    store.select(['c']);
    s.runFrames();
    const was = head(editor, 'c').stem ?? 0;
    const from = tailEnd(editor, 'c');
    s.drag(
      editor,
      from,
      { x: from.x + 200, y: from.y + 80 },
      { init: { shiftKey: true } }
    );
    expect(store.getState().doc.nodes.find(n => n.id === 'c')?.stem).toBe(
      was + 80
    );
  });

  it('still keeps a lifeline to one axis', async () => {
    const { store, editor } = await s.open(PARTS);
    const b = head(editor, 'a');
    const from = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    s.drag(
      editor,
      from,
      { x: from.x + 20, y: from.y + 60 },
      { init: { shiftKey: true } }
    );
    // Down only: its header drops, and it keeps its column.
    const a = store.getState().doc.nodes.find(n => n.id === 'a');
    expect(a?.drop ?? 0).toBeGreaterThan(0);
    expect(a?.room).toBeUndefined();
    expect(lifelines(store)).toEqual(['a', 'b', 'c']);
  });
});

describe('the connect tool on a sequence diagram', () => {
  for (const part of ['bar', 'note', 'loop']) {
    it(`starts nothing on a ${part === 'loop' ? 'fragment' : part}`, async () => {
      const { store, editor } = await s.open(PARTS);
      const before = store.getState().doc;
      editor.setTool(CONNECT_TOOL);
      const b = head(editor, part);
      // A fragment is pressed on its tab, the rest in their middle.
      const from =
        part === 'loop'
          ? { x: b.x + 8, y: b.y + 6 }
          : { x: b.x + b.w / 2, y: b.y + b.h / 2 };
      const to = { x: stem(editor, 'c'), y: from.y };
      s.drag(editor, from, to, { release: false });
      const held = editor.getOverlay();
      expect(held.dragging).not.toBe(true);
      expect(held.connect?.preview ?? null).toBeNull();
      s.pointer(editor, window, 'pointerup', to);
      s.runFrames();
      expect(store.getState().doc).toBe(before);
    });
  }

  it('still draws a message from a lifeline', async () => {
    const { store, editor } = await s.open(SEQ);
    editor.setTool(CONNECT_TOOL);
    const y = (line(editor, 'm0') + line(editor, 'm1')) / 2;
    s.drag(editor, { x: stem(editor, 'a'), y }, { x: stem(editor, 'c'), y });
    expect(messages(store)).toHaveLength(3);
  });
});
