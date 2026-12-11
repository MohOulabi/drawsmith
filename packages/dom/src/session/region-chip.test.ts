// @vitest-environment happy-dom
import type { DiagramDoc, Point, Rect } from '@drawsmith/core';
import { setHidden } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_LABELS } from '../labels';
import { REGION_MARGIN, type RegionMark } from './overlay';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

/* A mind map opened in the editor is one region on a free canvas: the
   overlay shows it, with a chip above its top leading corner that selects
   it and moves it; a selected region moves by a drag on any topic;
   Escape from a topic selects the map; a rectangle round all of it
   selects the map, and Delete removes it with what it holds. */

const s = setUpSessions();

const MAP: DiagramDoc = {
  version: 1,
  kind: 'mindmap',
  nodes: [
    { id: 'r', label: 'Root' },
    { id: 'a', label: 'Alpha' },
    { id: 'b', label: 'Beta' },
  ],
  edges: [
    { id: 'ra', from: 'r', to: 'a' },
    { id: 'rb', from: 'r', to: 'b' },
  ],
};

const middle = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

function boxOf(editor: EditorSession, id: string): Rect {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`${id} is not drawn`);
  return b;
}

function regionOf(editor: EditorSession): Rect & { id: string } {
  const r = editor.getGeometry()?.regions?.[0];
  if (!r) throw new Error('no region drawn');
  return r;
}

function marks(editor: EditorSession): readonly RegionMark[] {
  return editor.getOverlay().regions;
}

describe('a region in the overlay', () => {
  it('is shown while the pointer is over it, with its chip outside the box', async () => {
    const { editor } = await s.open(MAP);
    expect(marks(editor)).toEqual([]);
    const region = regionOf(editor);
    s.pointer(editor, s.svg(), 'pointermove', middle(boxOf(editor, 'a')));
    s.runFrames();
    const [m] = marks(editor);
    expect(m?.id).toBe(region.id);
    expect(m?.words).toBe(DEFAULT_LABELS.mindMapRegion);
    // Above the box, at its top left, both a margin clear of the box so a
    // member's handles never stand on them: the region has none of its
    // own.
    const zoom = editor.viewport.get().zoom;
    const margin = REGION_MARGIN / zoom;
    expect((m?.chip.y ?? 0) + (m?.chip.h ?? 0)).toBeLessThan(region.y - margin);
    expect(m?.chip.x).toBeCloseTo(region.x - margin);
    expect(m?.box).toEqual({
      x: region.x - margin,
      y: region.y - margin,
      w: region.w + 2 * margin,
      h: region.h + 2 * margin,
    });
    // Far out, a grip with no words.
    editor.viewport.set({ x: 0, y: 0, zoom: 0.3 });
    s.pointer(editor, s.svg(), 'pointermove', middle(boxOf(editor, 'a')));
    s.runFrames();
    expect(marks(editor)[0]?.words).toBeNull();
  });

  it('is not shown under the pointer once hidden, with all it holds', async () => {
    const { store, editor } = await s.open(MAP);
    const region = regionOf(editor);
    store.run(setHidden, { ids: [region.id], hidden: true });
    await vi.waitFor(() =>
      expect(editor.getGeometry()?.nodes.some(n => n.id === 'a')).toBe(false)
    );
    s.runFrames();
    // Where the region still stands, holding nothing drawn.
    s.pointer(editor, s.svg(), 'pointermove', middle(regionOf(editor)));
    s.runFrames();
    expect(marks(editor)).toEqual([]);
  });

  it('stands at the top right on a right to left page, though the canvas sets its text left to right', async () => {
    document.body.style.direction = 'rtl';
    s.svg().style.direction = 'ltr';
    try {
      const { store, editor } = await s.open(MAP);
      store.select(['a']);
      s.runFrames();
      const region = regionOf(editor);
      const [m] = marks(editor);
      expect(m?.rtl).toBe(true);
      expect((m?.chip.x ?? 0) + (m?.chip.w ?? 0)).toBeCloseTo(
        region.x + region.w + REGION_MARGIN / editor.viewport.get().zoom
      );
    } finally {
      document.body.style.direction = '';
    }
  });

  it('is shown while something in it is selected, and says it is selected by its kind', async () => {
    const { store, editor } = await s.open(MAP);
    store.select(['a']);
    s.runFrames();
    expect(marks(editor).map(m => m.selected)).toEqual([false]);
    const region = regionOf(editor).id;
    store.select([region]);
    s.runFrames();
    expect(marks(editor).map(m => m.selected)).toEqual([true]);
    expect(editor.getAnnouncement()).toBe(
      DEFAULT_LABELS.regionSelected(DEFAULT_LABELS.mindMapRegion)
    );
  });

  it('is selected by a press on its chip and moved by a drag on it', async () => {
    const { store, editor } = await s.open(MAP);
    store.select(['a']);
    s.runFrames();
    const region = regionOf(editor);
    const chip = marks(editor)[0]?.chip as Rect;
    const at = middle(chip);
    s.pointer(editor, s.svg(), 'pointerdown', at);
    s.pointer(editor, window, 'pointerup', at);
    s.runFrames();
    expect(store.getState().selection).toEqual([region.id]);
    const was = store.getState().doc.groups?.find(g => g.id === region.id);
    s.drag(editor, at, { x: at.x + 40, y: at.y + 30 });
    const now = store.getState().doc.groups?.find(g => g.id === region.id);
    expect(now?.x).toBe((was?.x ?? 0) + 40);
    expect(now?.y).toBe((was?.y ?? 0) + 30);
    expect(store.getState().doc.nodes.every(n => n.x === undefined)).toBe(true);
    expect(store.getState().history.undo).toHaveLength(1);
  });

  it('once selected, moves by a drag on any topic', async () => {
    const { store, editor } = await s.open(MAP);
    const region = regionOf(editor);
    store.select([region.id]);
    s.runFrames();
    const was = store.getState().doc.groups?.find(g => g.id === region.id);
    const from = middle(boxOf(editor, 'b'));
    s.drag(editor, from, { x: from.x + 20, y: from.y });
    const now = store.getState().doc.groups?.find(g => g.id === region.id);
    expect(now?.x).toBe((was?.x ?? 0) + 20);
    // The topic was not taken under another.
    expect(store.getState().doc.edges.find(e => e.to === 'b')?.from).toBe('r');
  });

  it('is reached by Escape from a topic, and by a rectangle round all of it', async () => {
    const { store, editor } = await s.open(MAP);
    const region = regionOf(editor);
    store.select(['a']);
    s.key('Escape');
    expect(store.getState().selection).toEqual([region.id]);
    s.key('Escape');
    expect(store.getState().selection).toEqual([]);
    s.drag(
      editor,
      { x: region.x - 30, y: region.y - 40 },
      { x: region.x + region.w + 30, y: region.y + region.h + 30 }
    );
    expect(store.getState().selection).toEqual([region.id]);
    s.key('Delete');
    s.runFrames();
    expect(store.getState().doc.nodes).toEqual([]);
    expect(store.getState().doc.groups ?? []).toEqual([]);
  });

  it('is not marked in a session with the regions overlay off, and is still reached by Escape', async () => {
    const { store, editor } = await s.open(MAP, {
      overlays: { regions: false },
    });
    const region = regionOf(editor);
    s.pointer(editor, s.svg(), 'pointermove', middle(boxOf(editor, 'a')));
    s.runFrames();
    expect(marks(editor)).toEqual([]);
    store.select(['a']);
    s.runFrames();
    expect(marks(editor)).toEqual([]);
    s.key('Escape');
    s.runFrames();
    expect(store.getState().selection).toEqual([region.id]);
    expect(marks(editor)).toEqual([]);
    // Nothing stands where the chip would: a press there selects nothing.
    const at = { x: region.x + 10, y: region.y - 12 };
    s.pointer(editor, s.svg(), 'pointerdown', at);
    s.pointer(editor, window, 'pointerup', at);
    s.runFrames();
    expect(store.getState().selection).toEqual([]);
  });

  it('has no handles of its own, and none of what it holds stands on its outline', async () => {
    const SEQ: DiagramDoc = {
      version: 1,
      groups: [{ id: 'seq', frame: false, layout: { name: 'sequence' } }],
      nodes: [
        { id: 'box', label: 'Box', x: -360, y: 0, w: 120, h: 60 },
        { id: 'p', label: 'Client', shape: 'lifeline', group: 'seq' },
        { id: 'q', label: 'Server', shape: 'lifeline', group: 'seq' },
      ],
      edges: [{ id: 'm', from: 'p', to: 'q', variant: 'message' }],
    };
    const { store, editor } = await s.open(SEQ);
    store.select(['seq']);
    s.runFrames();
    expect(editor.getOverlay().handles).toEqual([]);
    store.select(['p']);
    s.runFrames();
    const [m] = marks(editor);
    const handles = editor.getOverlay().handles;
    // The header's sides and bottom and the tail's end.
    expect(handles.length).toBeGreaterThan(0);
    const zoom = editor.viewport.get().zoom;
    const half = 4 / zoom;
    if (!m) throw new Error('no region shown');
    for (const h of handles) {
      expect(h.x - half).toBeGreaterThan(m.box.x);
      expect(h.y - half).toBeGreaterThan(m.box.y);
      expect(h.x + half).toBeLessThan(m.box.x + m.box.w);
      expect(h.y + half).toBeLessThan(m.box.y + m.box.h);
    }
  });
});
