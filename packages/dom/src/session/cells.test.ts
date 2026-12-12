// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import type { SceneText } from '@drawsmith/core/svg';
import { describe, expect, it, vi } from 'vitest';
import type { FieldEvent } from './field';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

// Typing in a cell of a table or a class box on the canvas: with a row
// selected, F2, a double click or a typed character opens a field over
// one cell, Enter writes it as one undo step through the row command the
// panel uses, Escape cancels, and Tab goes on cell by cell.

const DOC: DiagramDoc = {
  version: 1,
  kind: 'er',
  nodes: [
    {
      id: 't',
      label: 'Orders',
      x: 0,
      y: 0,
      compartments: [['PK\tid\tbigint', '\temail\ttext']],
    },
    {
      id: 'k',
      label: 'Account',
      x: 400,
      y: 0,
      compartments: [['+owner', '+total'], ['+open()']],
    },
  ],
  edges: [],
};

const s = setUpSessions();

async function open(doc: DiagramDoc = DOC) {
  const opened = await s.open(doc);
  opened.editor.viewport.set({ x: 0, y: 0, zoom: 1 });
  s.runFrames();
  return opened;
}

/** Presses a key on the canvas, saying whether the page was kept from
 *  it. */
function press(key: string, init: KeyboardEventInit = {}): boolean {
  const e = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  s.svg().dispatchEvent(e);
  s.runFrames();
  return e.defaultPrevented;
}

/** A key typed in the open field. */
function fieldKey(
  editor: EditorSession,
  key: string,
  mods: { shift?: boolean; alt?: boolean; mod?: boolean } = {}
) {
  const reply = editor.field({
    type: 'key',
    key,
    shift: mods.shift ?? false,
    alt: mods.alt ?? false,
    mod: mods.mod ?? false,
    composing: false,
  });
  s.runFrames();
  return reply;
}

function type(editor: EditorSession, value: string): void {
  editor.field({ type: 'input', value } satisfies FieldEvent);
  s.runFrames();
}

/** The drawn lines of node `id` that read `text`. */
function drawn(editor: EditorSession, id: string, text: string): SceneText[] {
  const item = editor
    .getScene()
    ?.items.find(it => it.id === id && it.part === 'node');
  return (item?.elements ?? []).filter(
    (el): el is SceneText => el.type === 'text' && el.text === text
  );
}

describe('a cell on the canvas', () => {
  it('opens over the cell by F2, in the cell’s font, the row kept', async () => {
    const { store, editor } = await open();
    store.select(['t'], {
      row: { id: 't', compartment: 0, row: 0, column: 1 },
    });
    s.runFrames();
    expect(press('F2')).toBe(true);
    const f = editor.getOverlay().field;
    expect(f).toMatchObject({
      id: 't',
      part: 'cell',
      cell: { compartment: 0, row: 0, column: 1 },
      initial: 'id',
      value: 'id',
      select: 'all',
      runs: null,
      looks: null,
      name: 'Edit cell 2 of row 1 of Orders',
    });
    expect(editor.getAnnouncement()).toBe(
      'Edit cell 2 of row 1 of Orders: Enter saves, Tab goes to the next cell, Escape cancels.'
    );
    // The field starts where the cell's words start, on the row's top,
    // and ends before the next cell's words.
    const band = editor.getOverlay().row?.box;
    const [id] = drawn(editor, 't', 'id');
    const [next] = drawn(editor, 't', 'bigint');
    expect(id).toBeUndefined();
    expect(f?.y).toBeCloseTo(band?.y ?? Number.NaN, 5);
    expect(f?.align).toBe('left');
    expect((f?.x ?? 0) + (f?.w ?? 0)).toBeLessThanOrEqual(next?.x ?? 0);
    expect(f?.fontSize).toBeGreaterThan(0);
    // Read over the box's own fill, not the page behind it.
    expect(f?.background).toMatch(/^var\(--drawsmith-/);
    expect(f?.background).not.toBe('var(--drawsmith-background)');
    // The row stays selected while its cell is typed in.
    expect(store.getState().row).toMatchObject({ id: 't', row: 0 });
  });

  it('hides the drawn words while open, over the very place they were', async () => {
    const { store, editor } = await open();
    const [before] = drawn(editor, 't', 'email');
    store.select(['t'], {
      row: { id: 't', compartment: 0, row: 1, column: 1 },
    });
    press('F2');
    expect(drawn(editor, 't', 'email')).toEqual([]);
    expect(editor.getOverlay().field?.x).toBeCloseTo(before?.x ?? 0, 5);
    // The other cells of the row stay drawn.
    expect(drawn(editor, 't', 'text')).toHaveLength(1);
  });

  it('writes the cell on Enter as one undo step, through setRow', async () => {
    const { store, editor } = await open();
    store.select(['t'], { row: { id: 't', compartment: 0, row: 1 } });
    const steps = store.getState().history.undo.length;
    // A typed character opens the first cell with it.
    expect(press('U')).toBe(true);
    expect(editor.getOverlay().field).toMatchObject({
      cell: { column: 0 },
      initial: 'U',
      select: 'end',
    });
    type(editor, 'UK');
    expect(fieldKey(editor, 'Enter')).toBe('handled');
    const node = store.getState().doc.nodes.find(n => n.id === 't');
    expect(node?.compartments).toEqual([['PK\tid\tbigint', 'UK\temail\ttext']]);
    expect(store.getState().history.undo.length).toBe(steps + 1);
    expect(store.getState().history.undo[0]?.name?.command).toBe('setRow');
    expect(editor.getOverlay().field).toBeNull();
    expect(editor.getAnnouncement()).toBe('Saved.');
    expect(store.getState().row).toMatchObject({ id: 't', row: 1 });
    // Drawn again from the document, with the new words.
    await vi.waitFor(() => {
      s.runFrames();
      expect(drawn(editor, 't', 'UK')).toHaveLength(1);
    });
    store.undo();
    expect(
      store.getState().doc.nodes.find(n => n.id === 't')?.compartments
    ).toEqual(DOC.nodes[0]?.compartments);
  });

  it('cancels on Escape, changing nothing', async () => {
    const { store, editor } = await open();
    store.select(['t'], { row: { id: 't', compartment: 0, row: 0 } });
    const before = store.getState().doc;
    press('F2');
    type(editor, 'nothing');
    expect(fieldKey(editor, 'Escape')).toBe('handled');
    expect(store.getState().doc).toBe(before);
    expect(editor.getOverlay().field).toBeNull();
    expect(editor.getAnnouncement()).toBe('Editing cancelled.');
    expect(store.getState().row).toMatchObject({ id: 't', row: 0 });
  });

  it('goes on by Tab and back by Shift+Tab, cell by cell and row by row', async () => {
    const { store, editor } = await open();
    store.select(['t'], {
      row: { id: 't', compartment: 0, row: 0, column: 2 },
    });
    press('F2');
    type(editor, 'int');
    fieldKey(editor, 'Tab');
    // The cell is written, and the next (the comment) opens.
    expect(
      store.getState().doc.nodes.find(n => n.id === 't')?.compartments?.[0]
    ).toEqual(['PK\tid\tint', '\temail\ttext']);
    expect(editor.getOverlay().field?.cell).toEqual({
      compartment: 0,
      row: 0,
      column: 3,
    });
    fieldKey(editor, 'Tab');
    expect(editor.getOverlay().field?.cell).toEqual({
      compartment: 0,
      row: 1,
      column: 0,
    });
    expect(store.getState().row).toMatchObject({ row: 1 });
    fieldKey(editor, 'Tab', { shift: true });
    expect(editor.getOverlay().field?.cell).toEqual({
      compartment: 0,
      row: 0,
      column: 3,
    });
    expect(store.getState().row).toMatchObject({ row: 0 });
  });

  it('offers an entity row written as one line the cells the panel offers', async () => {
    const one: DiagramDoc = {
      version: 1,
      kind: 'er',
      nodes: [
        {
          id: 'u',
          label: 'Users',
          x: 0,
          y: 0,
          compartments: [['id', 'email']],
        },
      ],
      edges: [],
    };
    const { store, editor } = await open(one);
    const rows = () =>
      store.getState().doc.nodes.find(n => n.id === 'u')?.compartments?.[0];
    // A double click on the row's words opens its name, its words.
    store.select(['u'], { row: { id: 'u', compartment: 0, row: 0 } });
    const [words] = drawn(editor, 'u', 'id');
    if (!words) throw new Error('not drawn');
    const at: Point = editor.viewport.toClient(words.x + 4, words.y - 4);
    s.svg().dispatchEvent(
      new MouseEvent('dblclick', {
        bubbles: true,
        cancelable: true,
        clientX: at.x,
        clientY: at.y,
        button: 0,
      })
    );
    s.runFrames();
    expect(editor.getOverlay().field).toMatchObject({
      cell: { compartment: 0, row: 0, column: 1 },
      initial: 'id',
      name: 'Edit cell 2 of row 1 of Users',
    });
    // Shift+Tab reaches its key, which is written as the panel writes it.
    fieldKey(editor, 'Tab', { shift: true });
    expect(editor.getOverlay().field).toMatchObject({
      cell: { compartment: 0, row: 0, column: 0 },
      initial: '',
    });
    expect(drawn(editor, 'u', 'id')).toHaveLength(1);
    type(editor, 'PK');
    fieldKey(editor, 'Tab');
    expect(rows()).toEqual(['PK\tid', '\temail']);
    // On to its type, past its name.
    fieldKey(editor, 'Tab');
    expect(editor.getOverlay().field).toMatchObject({
      cell: { compartment: 0, row: 0, column: 2 },
      initial: '',
    });
    type(editor, 'bigint');
    expect(fieldKey(editor, 'Enter')).toBe('handled');
    expect(rows()).toEqual(['PK\tid\tbigint', '\temail']);
  });

  it('adds a row by Tab past the last cell of the last row, and opens it', async () => {
    const { store, editor } = await open();
    store.select(['t'], {
      row: { id: 't', compartment: 0, row: 1, column: 3 },
    });
    press('F2');
    fieldKey(editor, 'Tab');
    const rows = () =>
      store.getState().doc.nodes.find(n => n.id === 't')?.compartments?.[0];
    expect(rows()).toHaveLength(3);
    await vi.waitFor(() => {
      s.runFrames();
      expect(editor.getOverlay().field?.cell).toEqual({
        compartment: 0,
        row: 2,
        column: 0,
      });
    });
    expect(store.getState().row).toMatchObject({ row: 2 });
  });

  it('types a class member as one cell, and Tab crosses compartments', async () => {
    const { store, editor } = await open({ ...DOC, kind: 'class' });
    store.select(['k'], { row: { id: 'k', compartment: 0, row: 1 } });
    press('F2');
    expect(editor.getOverlay().field).toMatchObject({
      initial: '+total',
      name: 'Edit row 2 of Account',
    });
    type(editor, '+total: Money');
    fieldKey(editor, 'Tab');
    expect(
      store.getState().doc.nodes.find(n => n.id === 'k')?.compartments
    ).toEqual([['+owner', '+total: Money'], ['+open()']]);
    expect(editor.getOverlay().field).toMatchObject({
      cell: { compartment: 1, row: 0, column: 0 },
      initial: '+open()',
    });
  });

  it('is plain text: no looks, no new line, no link', async () => {
    const { store, editor } = await open();
    store.select(['k'], { row: { id: 'k', compartment: 0, row: 0 } });
    press('F2');
    const before = store.getState().doc;
    editor.field({ type: 'select', from: 0, to: 3 });
    expect(fieldKey(editor, 'b', { mod: true })).toBe('handled');
    expect(fieldKey(editor, 'k', { mod: true })).toBe('handled');
    expect(editor.field({ type: 'style', style: { fontWeight: 700 } })).toBe(
      'handled'
    );
    expect(fieldKey(editor, 'Enter', { shift: true })).toBe('handled');
    expect(editor.getOverlay().field?.runs).toBeNull();
    expect(editor.getOverlay().field?.revision).toBe(0);
    fieldKey(editor, 'Enter');
    expect(store.getState().doc).toBe(before);
    expect(editor.getAnnouncement()).toBe('Nothing changed.');
  });

  it('opens the cell under a double click on a row of the selected box', async () => {
    const { store, editor } = await open();
    store.select(['t'], { row: { id: 't', compartment: 0, row: 1 } });
    const [words] = drawn(editor, 't', 'text');
    if (!words) throw new Error('not drawn');
    const at: Point = editor.viewport.toClient(words.x + 4, words.y - 4);
    s.svg().dispatchEvent(
      new MouseEvent('dblclick', {
        bubbles: true,
        cancelable: true,
        clientX: at.x,
        clientY: at.y,
        button: 0,
      })
    );
    s.runFrames();
    expect(editor.getOverlay().field).toMatchObject({
      cell: { compartment: 0, row: 1, column: 2 },
      initial: 'text',
    });
  });

  it('opens nothing on a locked box or read only, and says so', async () => {
    const locked = {
      ...DOC,
      nodes: DOC.nodes.map(n => (n.id === 't' ? { ...n, locked: true } : n)),
    };
    const { store, editor } = await open(locked);
    store.select(['t'], { row: { id: 't', compartment: 0, row: 0 } });
    press('F2');
    expect(editor.getOverlay().field).toBeNull();
    expect(editor.getAnnouncement()).toBe(
      'Locked or read only, so its rows cannot be typed in.'
    );
    store.setPolicy({ readOnly: true });
    store.select(['k'], { row: { id: 'k', compartment: 0, row: 0 } });
    press('F2');
    expect(editor.getOverlay().field).toBeNull();
    expect(editor.getAnnouncement()).toBe(
      'Locked or read only, so its rows cannot be typed in.'
    );
  });

  it('opens right to left over an Arabic member', async () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'class',
      nodes: [
        {
          id: 'c',
          label: 'حساب',
          x: 0,
          y: 0,
          compartments: [['+المالك', '+الرصيد']],
        },
      ],
      edges: [],
    };
    const { store, editor } = await open(doc);
    store.select(['c'], { row: { id: 'c', compartment: 0, row: 1 } });
    press('F2');
    const f = editor.getOverlay().field;
    expect(f).toMatchObject({ initial: '+الرصيد', align: 'right' });
    const band = editor.getOverlay().row?.box;
    const box = editor.getGeometry()?.nodes.find(n => n.id === 'c');
    // Its right edge is the box's inner edge, where the words end.
    expect((f?.x ?? 0) + (f?.w ?? 0)).toBeLessThan(
      (box?.x ?? 0) + (box?.w ?? 0)
    );
    expect(f?.y).toBeCloseTo(band?.y ?? Number.NaN, 5);
    type(editor, '+الرصيد: مال');
    fieldKey(editor, 'Enter');
    expect(
      store.getState().doc.nodes.find(n => n.id === 'c')?.compartments
    ).toEqual([['+المالك', '+الرصيد: مال']]);
  });
});
