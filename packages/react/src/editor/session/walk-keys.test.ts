// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { describe, expect, it, vi } from 'vitest';
import { setUpSessions } from './test-session';

// Walking the selection by key through a session, with the default keys.

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [{ id: 'g', label: 'Group' }],
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 40 },
    { id: 'b', label: 'B', x: 300, y: 0, w: 100, h: 40 },
    { id: 'c', label: 'C', x: 0, y: 200, w: 100, h: 40, group: 'g' },
    { id: 'far', label: 'Far', x: 4000, y: 0, w: 100, h: 40 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b', routing: 'straight' }],
};

const s = setUpSessions();

async function open() {
  const opened = await s.open(DOC);
  opened.editor.viewport.set({ x: 0, y: 0, zoom: 1 });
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
  return e.defaultPrevented;
}

describe('walking the selection by key', () => {
  it('selects the first element from nothing, then walks on', async () => {
    const { store, editor } = await open();
    const said: string[] = [];
    press('.', { altKey: true, code: 'Period' });
    expect(store.getState().selection).toEqual(['a']);
    said.push(editor.getAnnouncement());
    press('.', { altKey: true, code: 'Period' });
    expect(store.getState().selection).toEqual(['ab']);
    said.push(editor.getAnnouncement());
    expect(said).toEqual(['1 node selected', '1 edge selected']);
    press(',', { altKey: true, code: 'Comma' });
    expect(store.getState().selection).toEqual(['a']);
  });

  it('adds to the selection with Shift', async () => {
    const { store } = await open();
    store.select(['a']);
    press('>', { altKey: true, shiftKey: true, code: 'Period' });
    press('>', { altKey: true, shiftKey: true, code: 'Period' });
    expect(store.getState().selection).toEqual(['a', 'ab', 'b']);
  });

  it('goes into a frame and out, and follows an edge', async () => {
    const { store } = await open();
    store.select(['g']);
    press('Enter', { altKey: true });
    expect(store.getState().selection).toEqual(['c']);
    press('Enter', { altKey: true, shiftKey: true });
    expect(store.getState().selection).toEqual(['g']);
    store.select(['a']);
    press('e', { altKey: true, code: 'KeyE' });
    expect(store.getState().selection).toEqual(['b']);
  });

  it('keeps the page from Alt and an arrow even with nowhere to go', async () => {
    const { store } = await open();
    store.select(['a']);
    expect(press('ArrowLeft', { altKey: true })).toBe(true);
    expect(store.getState().selection).toEqual(['a']);
    expect(press('ArrowDown', { altKey: true })).toBe(true);
    expect(store.getState().selection).toEqual(['g']);
  });

  it('leaves Tab to the page and the plain arrows to moving', async () => {
    const { store } = await open();
    store.select(['a']);
    expect(press('Tab')).toBe(false);
    expect(store.getState().selection).toEqual(['a']);
    press('ArrowRight');
    s.runFrames();
    expect(store.getState().doc.nodes[0]?.x).toBe(1);
  });

  it('rings what it reached until a pointer goes down', async () => {
    const { store, editor } = await open();
    press('.', { altKey: true, code: 'Period' });
    expect(editor.getOverlay().focus).toMatchObject({ kind: 'node', id: 'a' });
    press('>', { altKey: true, shiftKey: true, code: 'Period' });
    expect(editor.getOverlay().focus).toMatchObject({ kind: 'edge', id: 'ab' });
    expect(editor.getOverlay().selection).toHaveLength(2);
    s.pointer(editor, s.svg(), 'pointerdown', { x: 2000, y: 2000 });
    expect(editor.getOverlay().focus).toBeNull();
    store.clearSelection();
    expect(editor.getOverlay().focus).toBeNull();
  });

  it('leaves the view still when what it reached is in view', async () => {
    const { store, editor } = await open();
    // A, at the very edge of the view, is wholly in it.
    store.select(['b']);
    const before = editor.viewport.get();
    press(',', { altKey: true, code: 'Comma' });
    press(',', { altKey: true, code: 'Comma' });
    s.runFrames();
    expect(store.getState().selection).toEqual(['a']);
    expect(editor.viewport.get()).toEqual(before);
  });

  it('stops the glide where it is when a menu is asked for by key', async () => {
    const { store, editor } = await open();
    editor.onContextMenu(() => {});
    store.select(['b']);
    press('ArrowRight', { altKey: true });
    expect(store.getState().selection).toEqual(['far']);
    // Asked for at once, while the view is still on its way.
    press('F10', { shiftKey: true });
    const asked = editor.viewport.get();
    await new Promise(r => setTimeout(r, 250));
    s.runFrames();
    expect(editor.viewport.get()).toEqual(asked);
    expect(editor.getContextMenu()?.selection).toEqual(['far']);
  });

  it('does nothing for an action it does not know', async () => {
    const { editor } = await open();
    expect(editor.perform({ type: 'select-sideways' } as never)).toBe(false);
  });

  it('brings what it reached into view', async () => {
    const { store, editor } = await open();
    store.select(['b']);
    press('ArrowRight', { altKey: true });
    expect(store.getState().selection).toEqual(['far']);
    // It glides there over a fifth of a second.
    await vi.waitFor(() => {
      s.runFrames();
      const r = editor.viewport.visibleRect();
      expect(r.x).toBeLessThanOrEqual(4000);
      expect(r.x + r.width).toBeGreaterThanOrEqual(4100);
    });
  });
});
