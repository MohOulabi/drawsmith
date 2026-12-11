// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import { describe, expect, it } from 'vitest';
import { setUpSessions } from './test-session';

// The rows of a table and a class box on the canvas: a click on a row of
// the selected box selects it, and the keys bound for rows work on it.

const DOC: DiagramDoc = {
  version: 1,
  kind: 'er',
  nodes: [
    {
      id: 't',
      label: 'Orders',
      x: 0,
      y: 0,
      compartments: [['PK\tid\tbigint', '\temail\ttext', '\tnote\ttext']],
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
  return opened;
}

function click(editor: Parameters<typeof s.pointer>[0], at: Point): void {
  s.pointer(editor, s.svg(), 'pointerdown', at);
  s.pointer(editor, window, 'pointerup', at);
  s.runFrames();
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

/** The band of row `r` of compartment `c` of a node as the overlay draws
 *  it, the selection left as it was. */
function rowBand(
  opened: Awaited<ReturnType<typeof open>>,
  id: string,
  c: number,
  r: number
) {
  const { store, editor } = opened;
  const { selection, row } = store.getState();
  store.select([id], { row: { id, compartment: c, row: r } });
  const band = editor.getOverlay().row?.box;
  store.select(selection, { row });
  if (!band) throw new Error(`no row ${c} ${r} of ${id}`);
  return band;
}

/** A point on row `r` of compartment `c` of a node. */
function rowMiddle(
  opened: Awaited<ReturnType<typeof open>>,
  id: string,
  c: number,
  r: number
): Point {
  const band = rowBand(opened, id, c, r);
  return { x: band.x + 4, y: band.y + band.h / 2 };
}

describe('a row on the canvas', () => {
  it('is selected by a click once its box is selected', async () => {
    const opened = await open();
    const { store, editor } = opened;
    const at = rowMiddle(opened, 't', 0, 1);
    store.clearSelection();
    click(editor, at);
    expect(store.getState().selection).toEqual(['t']);
    expect(store.getState().row).toBeNull();
    click(editor, at);
    expect(store.getState().row).toMatchObject({
      id: 't',
      compartment: 0,
      row: 1,
    });
    expect(editor.getAnnouncement()).toBe('Row 2 of 3 selected: email text');
    // The band is the width of the box, under the one above it.
    const box = editor.getGeometry()?.nodes.find(n => n.id === 't');
    const band = editor.getOverlay().row?.box;
    const above = rowBand(opened, 't', 0, 0);
    expect(band?.x).toBe(box?.x);
    expect(band?.w).toBe(box?.w);
    expect(band?.y).toBe(above.y + above.h);
  });

  it('goes back to its box by a click off the rows, or Escape', async () => {
    const { store, editor } = await open();
    store.select(['t'], { row: { id: 't', compartment: 0, row: 0 } });
    const box = editor.getGeometry()?.nodes.find(n => n.id === 't');
    if (!box) throw new Error('not drawn');
    // The title band holds no row.
    click(editor, { x: box.x + box.w / 2, y: box.y + 6 });
    expect(store.getState().selection).toEqual(['t']);
    expect(store.getState().row).toBeNull();
    store.select(['t'], { row: { id: 't', compartment: 0, row: 0 } });
    expect(press('Escape')).toBe(true);
    expect(store.getState().selection).toEqual(['t']);
    expect(store.getState().row).toBeNull();
    expect(editor.getOverlay().row).toBeNull();
  });

  it('is entered by Alt+Enter and left by Alt+Shift+Enter', async () => {
    const { store } = await open();
    store.select(['k']);
    press('Enter', { altKey: true });
    expect(store.getState().row).toEqual({ id: 'k', compartment: 0, row: 0 });
    press('Enter', { altKey: true, shiftKey: true });
    expect(store.getState().selection).toEqual(['k']);
    expect(store.getState().row).toBeNull();
  });

  it('walks by the arrows across compartments, the box staying put', async () => {
    const { store } = await open();
    store.select(['k'], { row: { id: 'k', compartment: 0, row: 0 } });
    const before = store.getState().doc;
    press('ArrowDown');
    expect(store.getState().row).toEqual({ id: 'k', compartment: 0, row: 1 });
    press('ArrowDown');
    expect(store.getState().row).toEqual({ id: 'k', compartment: 1, row: 0 });
    // At the end it stays, and the page is kept from the key.
    expect(press('ArrowDown')).toBe(true);
    expect(store.getState().row).toEqual({ id: 'k', compartment: 1, row: 0 });
    press('ArrowUp');
    expect(store.getState().row).toEqual({ id: 'k', compartment: 0, row: 1 });
    expect(store.getState().doc).toBe(before);
  });

  it('is moved by Alt with an arrow, one step each', async () => {
    const { store, editor } = await open();
    store.select(['t'], { row: { id: 't', compartment: 0, row: 0 } });
    const steps = store.getState().history.undo.length;
    press('ArrowDown', { altKey: true });
    expect(store.getState().doc.nodes[0]?.compartments?.[0]).toEqual([
      '\temail\ttext',
      'PK\tid\tbigint',
      '\tnote\ttext',
    ]);
    expect(store.getState().row).toEqual({ id: 't', compartment: 0, row: 1 });
    expect(editor.getAnnouncement()).toBe('Moved a row of Orders down');
    press('ArrowUp', { altKey: true });
    expect(store.getState().history.undo.length).toBe(steps + 2);
    expect(store.getState().doc.nodes[0]?.compartments?.[0]?.[0]).toBe(
      'PK\tid\tbigint'
    );
    expect(store.getState().selection).toEqual(['t']);
  });

  it('gets a row after it by Enter, which is selected', async () => {
    const { store, editor } = await open();
    store.select(['t'], { row: { id: 't', compartment: 0, row: 0 } });
    press('Enter');
    expect(store.getState().doc.nodes[0]?.compartments?.[0]).toHaveLength(4);
    expect(store.getState().row).toEqual({ id: 't', compartment: 0, row: 1 });
    expect(editor.getOverlay().field).toBeNull();
    expect(editor.getAnnouncement()).toBe('Added a row to Orders');
  });

  it('is removed by Delete or Backspace, never its box', async () => {
    const { store } = await open();
    store.select(['t'], { row: { id: 't', compartment: 0, row: 1 } });
    press('Delete');
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual(['t', 'k']);
    expect(store.getState().doc.nodes[0]?.compartments?.[0]).toEqual([
      'PK\tid\tbigint',
      '\tnote\ttext',
    ]);
    expect(store.getState().row).toEqual({ id: 't', compartment: 0, row: 1 });
    press('Backspace');
    press('Backspace', { shiftKey: true });
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual(['t', 'k']);
    expect(store.getState().doc.nodes[0]?.compartments?.[0]).toEqual([]);
    expect(store.getState().row).toBeNull();
    expect(store.getState().selection).toEqual(['t']);
  });

  it('takes a typed character into its first cell, not the box’s label', async () => {
    const { store, editor } = await open();
    store.select(['t'], { row: { id: 't', compartment: 0, row: 0 } });
    press('x', { code: 'KeyX' });
    expect(editor.getOverlay().field).toMatchObject({
      part: 'cell',
      initial: 'x',
    });
    expect(store.getState().row).not.toBeNull();
  });

  it('is shown by no band when the overlay is off', async () => {
    const { store, editor } = await open();
    editor.setOverlays({ selectedRow: false });
    store.select(['t'], { row: { id: 't', compartment: 0, row: 0 } });
    expect(editor.getOverlay().row).toBeNull();
    expect(editor.getAnnouncement()).toBe('Row 1 of 3 selected: PK id bigint');
  });
});

describe('a row where rows may not be changed', () => {
  const locked: DiagramDoc = {
    ...DOC,
    nodes: DOC.nodes.map(n => (n.id === 't' ? { ...n, locked: true } : n)),
  };

  it('is not entered on a locked box, and its keys change nothing', async () => {
    const opened = await open(locked);
    const { store, editor } = opened;
    const at = rowMiddle(opened, 't', 0, 1);
    store.select(['t']);
    press('Enter', { altKey: true });
    expect(store.getState().row).toBeNull();
    click(editor, at);
    click(editor, at);
    expect(store.getState().row).toBeNull();
    // Selected another way, as the inspector may, the keys refuse.
    store.select(['t'], { row: { id: 't', compartment: 0, row: 0 } });
    const before = store.getState().doc;
    press('Enter');
    press('Delete');
    press('ArrowDown', { altKey: true });
    expect(store.getState().doc).toBe(before);
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual(['t', 'k']);
  });

  it('is not entered while read-only, and its keys change nothing', async () => {
    const opened = await open();
    const { store, editor } = opened;
    const at = rowMiddle(opened, 't', 0, 1);
    store.setPolicy({ readOnly: true });
    store.select(['t']);
    press('Enter', { altKey: true });
    expect(store.getState().row).toBeNull();
    click(editor, at);
    click(editor, at);
    expect(store.getState().row).toBeNull();
    store.select(['t'], { row: { id: 't', compartment: 0, row: 0 } });
    const before = store.getState().doc;
    press('Enter');
    press('Backspace');
    press('ArrowUp', { altKey: true });
    expect(store.getState().doc).toBe(before);
  });
});
