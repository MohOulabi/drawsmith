// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { describe, expect, it, vi } from 'vitest';
import { setUpSessions } from './test-session';

// Zooming to the selection, and bringing elements into view, through a
// session on a 1000 by 800 canvas.

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 40 },
    { id: 'b', label: 'B', x: 300, y: 0, w: 100, h: 40 },
    { id: 'wide', label: 'Wide', x: 0, y: 400, w: 3000, h: 400 },
    { id: 'far', label: 'Far', x: 4000, y: 0, w: 100, h: 40 },
  ],
  edges: [],
};

const s = setUpSessions();

async function open() {
  const opened = await s.open(DOC);
  opened.editor.viewport.set({ x: 0, y: 0, zoom: 0.5 });
  return opened;
}

/** Waits for the view to stop moving: every glide ends within 200 ms. */
async function settle(): Promise<void> {
  await new Promise(r => setTimeout(r, 260));
  s.runFrames();
}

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

/** The middle of the view, in canvas units. */
function middle(editor: { viewport: { visibleRect(): DOMRectInit } }) {
  const r = editor.viewport.visibleRect() as {
    x: number;
    y: number;
    w: number;
    h: number;
  };
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

describe('zooming to the selection', () => {
  it('does nothing with nothing selected', async () => {
    const { editor } = await open();
    const before = editor.viewport.get();
    expect(editor.fitSelection()).toBe(false);
    expect(press('@', { shiftKey: true, code: 'Digit2' })).toBe(false);
    await settle();
    expect(editor.viewport.get()).toEqual(before);
  });

  it('glides to a small selection at no more than its natural size', async () => {
    const { store, editor } = await open();
    store.select(['b']);
    expect(press('@', { shiftKey: true, code: 'Digit2' })).toBe(true);
    // On its way, not there yet.
    s.runFrames();
    expect(editor.viewport.get().zoom).not.toBe(1);
    await settle();
    expect(editor.viewport.get().zoom).toBe(1);
    expect(middle(editor)).toEqual({ x: 350, y: 20 });
  });

  it('fills the view when asked again, up to 400%', async () => {
    const { store, editor } = await open();
    store.select(['b']);
    editor.fitSelection();
    await settle();
    expect(editor.viewport.get().zoom).toBe(1);
    editor.fitSelection();
    await settle();
    // 100 units wide with 48 px each side in 1000 px: 4 is the limit.
    expect(editor.viewport.get().zoom).toBe(4);
    expect(middle(editor)).toEqual({ x: 350, y: 20 });
    // A third time stays.
    editor.fitSelection();
    await settle();
    expect(editor.viewport.get().zoom).toBe(4);
  });

  it('starts again at natural size once the view or the selection moved', async () => {
    const { store, editor } = await open();
    store.select(['b']);
    editor.fitSelection();
    await settle();
    editor.viewport.panBy(10, 0);
    editor.fitSelection();
    await settle();
    expect(editor.viewport.get().zoom).toBe(1);
    store.select(['a']);
    editor.fitSelection();
    await settle();
    expect(editor.viewport.get().zoom).toBe(1);
  });

  it('zooms out to show a large selection whole, with room round it', async () => {
    const { store, editor } = await open();
    store.select(['wide', 'far']);
    editor.fitSelection();
    await settle();
    const r = editor.viewport.visibleRect();
    const z = editor.viewport.get().zoom;
    expect(r.x).toBeCloseTo(-48 / z, 3);
    expect(r.x + r.w).toBeCloseTo(4100 + 48 / z, 3);
  });

  it('jumps under reduced motion', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      query =>
        ({
          matches: query.includes('reduce'),
          media: query,
          addEventListener() {},
          removeEventListener() {},
        }) as unknown as MediaQueryList
    );
    const { store, editor } = await open();
    store.select(['b']);
    editor.fitSelection();
    expect(editor.viewport.get().zoom).toBe(1);
  });
});

describe('bringing elements into view', () => {
  it('leaves the view still when they are in it', async () => {
    const { editor } = await open();
    const before = editor.viewport.get();
    expect(editor.reveal(['a', 'b'])).toBe(true);
    await settle();
    expect(editor.viewport.get()).toEqual(before);
  });

  it('glides to one out of view, keeping the zoom, with room round it', async () => {
    const { editor } = await open();
    expect(editor.reveal(['far'])).toBe(true);
    s.runFrames();
    await settle();
    const r = editor.viewport.visibleRect();
    expect(editor.viewport.get().zoom).toBe(0.5);
    expect(r.x + r.w).toBeCloseTo(4100 + 48 / 0.5, 3);
  });

  it('says so when nothing named is drawn', async () => {
    const { editor } = await open();
    expect(editor.reveal(['nothing'])).toBe(false);
  });
});
