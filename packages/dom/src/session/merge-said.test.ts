// @vitest-environment happy-dom
import type { DiagramDoc, DiagramEdge, Point } from '@drawsmith/core';
import { describe, expect, it } from 'vitest';
import { setUpSessions } from './test-session';

const { open, drag, runFrames } = setUpSessions();

/** Two lines into one box. */
function docWith(
  at: Partial<DiagramEdge>,
  bt: Partial<DiagramEdge> = {}
): DiagramDoc {
  return {
    version: 1,
    kind: 'flowchart',
    nodes: [
      { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 60 },
      { id: 'b', label: 'B', x: 0, y: 240, w: 120, h: 60 },
      { id: 't', label: 'T', x: 300, y: 120, w: 160, h: 60 },
    ],
    edges: [
      { id: 'at', from: 'a', to: 't', ...at },
      { id: 'bt', from: 'b', to: 't', ...bt },
    ],
  };
}

describe('Merge lines and Separate lines in the session', () => {
  it('says why nothing was merged', async () => {
    const { store, editor } = await open(
      docWith({ toPort: 'left', toAt: 0.3 }, { dash: true })
    );
    store.select(['at', 'bt']);
    expect(editor.perform({ type: 'command', name: 'mergeEnds' })).toBe(false);
    expect(editor.getAnnouncement()).toBe('Not merged: the dash differs.');
    expect(editor.perform({ type: 'command', name: 'separateEnds' })).toBe(
      false
    );
    expect(editor.getAnnouncement()).toBe('Not merged: the end is not merged.');
  });

  it('merges the selected lines as one step named for it', async () => {
    const { store, editor } = await open(
      docWith({ toPort: 'left', toAt: 0.3 })
    );
    store.select(['at', 'bt']);
    expect(editor.perform({ type: 'command', name: 'mergeEnds' })).toBe(true);
    expect(store.getState().doc.edges[1]).toMatchObject({ toAt: 0.3 });
    expect(store.getState().history.undo[0]?.name.command).toBe('mergeEnds');
  });

  it('names a drop that merges as Merge lines, with every line merged', async () => {
    const tail = { toHead: 'none', fromHead: 'solid' } as const;
    const { store, editor } = await open(
      docWith({ ...tail, toPort: 'left' }, { ...tail, toPort: 'top' }),
      { mergeOnDrop: true }
    );
    store.select(['bt']);
    runFrames();
    const p = editor.getGeometry()?.edges.map(e => e.points.at(-1) as Point);
    const [target, from] = p as [Point, Point];
    drag(editor, from, { x: target.x - 5, y: target.y });
    const step = store.getState().history.undo[0]?.name;
    expect(step?.command).toBe('mergeEnds');
    expect(step?.ids).toEqual(['bt', 'at']);
  });
});
