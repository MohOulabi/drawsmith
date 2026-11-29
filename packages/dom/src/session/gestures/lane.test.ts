// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import { setUpSessions } from '../test-session';

const sessions = setUpSessions();

/* Three swimlanes one under another, a step in each, beside a box. */
const LANES: DiagramDoc = {
  version: 1,
  direction: 'LR',
  nodes: [
    ...[1, 2, 3].map(n => ({
      id: `s${n}`,
      label: `Step ${n}`,
      x: 40 * n,
      y: (n - 1) * 148 + 40,
      w: 130,
      h: 56,
      group: `lane${n}`,
    })),
    { id: 'box', label: 'Box', x: 1000, y: 0, w: 120, h: 60 },
  ],
  edges: [{ id: 'e1', from: 's1', to: 's2' }],
  groups: [1, 2, 3].map(n => ({
    id: `lane${n}`,
    label: `Role ${n}`,
    x: 0,
    y: (n - 1) * 148,
    w: 740,
    h: 148,
  })),
};

const laneY = (store: DiagramStore, id: string) =>
  store.getState().doc.groups?.find(g => g.id === id)?.y;

describe('dragging a swimlane', () => {
  it('moves it among its lanes with its steps, as one step that is said', async () => {
    const { store, editor } = await sessions.open(LANES);
    // The title strip at the top of the third lane.
    const from = { x: 300, y: 296 + 4 };
    sessions.drag(editor, from, { x: 300, y: 10 }, { steps: 6 });
    expect(laneY(store, 'lane3')).toBe(0);
    expect(laneY(store, 'lane1')).toBe(148);
    expect(laneY(store, 'lane2')).toBe(296);
    expect(store.getState().doc.nodes.find(n => n.id === 's3')?.y).toBe(40);
    expect(editor.getAnnouncement()).toBe(
      'Moved Role 3 to another place among the lanes'
    );
    expect(store.undo()).toBe(true);
    expect(laneY(store, 'lane3')).toBe(296);
  });

  it('draws a ghost and the edge it would take while held', async () => {
    const { editor } = await sessions.open(LANES);
    sessions.drag(
      editor,
      { x: 300, y: 4 },
      { x: 300, y: 420 },
      { steps: 6, release: false }
    );
    const overlay = editor.getOverlay();
    expect(overlay.ghost?.box.x).toBe(0);
    expect(overlay.insert).toEqual({
      from: { x: 0, y: 444 },
      to: { x: 740, y: 444 },
    });
    sessions.key('Escape');
    sessions.runFrames();
    expect(editor.getOverlay().ghost).toBeNull();
  });

  it('leaves a locked lane, and a lane with others selected, to the move gesture', async () => {
    const locked: DiagramDoc = {
      ...LANES,
      groups: LANES.groups?.map(g =>
        g.id === 'lane3' ? { ...g, locked: true } : g
      ),
    };
    const one = await sessions.open(locked);
    sessions.drag(one.editor, { x: 300, y: 300 }, { x: 300, y: 10 });
    expect(laneY(one.store, 'lane3')).toBe(296);
    const two = await sessions.open(LANES);
    two.store.select(['lane3', 'box']);
    sessions.drag(two.editor, { x: 300, y: 300 }, { x: 300, y: 250 });
    // Moved as a frame, by the drag, with the box.
    expect(laneY(two.store, 'lane3')).toBe(246);
  });

  it('adds a lane after the selected one with the frame key', async () => {
    const { store } = await sessions.open(LANES);
    store.select(['lane1']);
    sessions.key('g', { altKey: true, ctrlKey: true });
    sessions.runFrames();
    const made = store.getState().selection[0] as string;
    expect(made).not.toBe('lane1');
    expect(store.getState().doc.groups?.find(g => g.id === made)).toMatchObject(
      { x: 0, y: 148, w: 740, h: 148 }
    );
    expect(laneY(store, 'lane2')).toBe(296);
  });
});
