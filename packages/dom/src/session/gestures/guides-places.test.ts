// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import type { EditorSession } from '../session';
import { setUpSessions } from '../test-session';

// What a drag lines up with in frames and groups: siblings, boxes outside,
// the frame itself when it holds still, and what moves with the drag
// never. happy-dom lays nothing out, so frames are run by hand.

/* `f` is fitted round `p1` and `p2`; `o` stands outside it, under `p1`.
   `w` is an undrawn group round `w1` and `w2`; `t` is turned. */
const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [
    { id: 'f', label: 'Frame' },
    { id: 'w', frame: false },
  ],
  nodes: [
    { id: 'p1', label: 'P1', x: 100, y: 100, w: 120, h: 60, group: 'f' },
    { id: 'p2', label: 'P2', x: 400, y: 100, w: 120, h: 60, group: 'f' },
    { id: 'o', label: 'O', x: 100, y: 500, w: 120, h: 60 },
    { id: 'q', label: 'Q', x: 800, y: 100, w: 120, h: 60 },
    { id: 'w1', label: 'W1', x: 700, y: 300, w: 100, h: 40, group: 'w' },
    { id: 'w2', label: 'W2', x: 900, y: 400, w: 100, h: 40, group: 'w' },
    { id: 't', label: 'T', x: 600, y: 650, w: 120, h: 60, angle: 30 },
  ],
  edges: [],
};

const sessions = setUpSessions();
const { runFrames, drag } = sessions;

async function open(
  doc: DiagramDoc = DOC
): Promise<{ store: DiagramStore; editor: EditorSession }> {
  const opened = await sessions.open(doc);
  opened.editor.viewport.set({ x: 0, y: 0, zoom: 1 });
  runFrames();
  return opened;
}

function boxOf(editor: EditorSession, id: string) {
  const g = editor.getGeometry();
  const b = g?.nodes.find(n => n.id === id) ?? g?.groups.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  return b;
}

function centre(editor: EditorSession, id: string): Point {
  const b = boxOf(editor, id);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

/** Each guide shown, as its kind, axis, side and the boxes on it. */
function shown(editor: EditorSession): string[] {
  return editor
    .getOverlay()
    .guides.map(g =>
      g.kind === 'align'
        ? `${g.axis} ${g.side} ${g.boxes.map(b => b.id).join(' ')}`
        : `${g.kind} ${g.axis}`
    );
}

describe('the guides in a frame', () => {
  it('lines a member up with a sibling and a box outside the frame at once', async () => {
    const { store, editor } = await open();
    const c = centre(editor, 'p2');
    // Three units right of standing between p1 and o.
    drag(editor, c, { x: 163, y: 333 }, { release: false });
    expect(store.getState().doc.nodes[1]).toMatchObject({ x: 100, y: 300 });
    expect(shown(editor).filter(s => s.startsWith('x'))).toEqual([
      'x start o p1',
      'x center o p1',
      'x end o p1',
    ]);
  });

  it('never lines a member up with a frame fitted round it, which follows it', async () => {
    const { editor } = await open();
    const f = boxOf(editor, 'f');
    const c = centre(editor, 'p2');
    // Its left edge three units right of the frame's, well below the rest.
    drag(editor, c, { x: f.x + 3 + 60, y: 400 }, { release: false });
    expect(shown(editor)).toEqual([]);
  });

  it('lines a member up with the middle of a frame that has bounds of its own', async () => {
    const sized: DiagramDoc = {
      ...DOC,
      groups: [{ id: 'f', label: 'Frame', x: 50, y: 20, w: 700, h: 300 }],
    };
    const { store, editor } = await open(sized);
    const c = centre(editor, 'p2');
    // Its middle three units right of the frame's.
    drag(editor, c, { x: 403, y: 250 }, { release: false });
    expect(store.getState().doc.nodes[1]).toMatchObject({ x: 340 });
    expect(shown(editor)).toEqual(['x center f']);
    expect(boxOf(editor, 'f')).toMatchObject({ x: 50, w: 700 });
  });

  it('moves a frame with its members, which it never lines up with', async () => {
    const { store, editor } = await open();
    store.select(['f']);
    runFrames();
    const f = boxOf(editor, 'f');
    // By its title, its left edge three units right of q's.
    const from = { x: f.x + 20, y: f.y + 8 };
    drag(
      editor,
      from,
      { x: from.x + 803 - f.x, y: from.y + 300 },
      { release: false }
    );
    expect(boxOf(editor, 'f').x).toBe(800);
    const on = editor
      .getOverlay()
      .guides.flatMap(g => (g.kind === 'align' ? g.boxes.map(b => b.id) : []));
    expect(on).toContain('q');
    expect(on).not.toContain('p1');
    expect(on).not.toContain('p2');
  });

  it('resizes a frame to the edge of a box outside it', async () => {
    const { store, editor } = await open();
    store.select(['f']);
    runFrames();
    const f = boxOf(editor, 'f');
    const e = editor.getOverlay().handles.find(h => h.handle === 'e');
    if (!e) throw new Error('no handle');
    // Three short of q's left edge.
    drag(editor, e, { x: e.x + 797 - (f.x + f.w), y: e.y }, { release: false });
    expect(boxOf(editor, 'f').x + boxOf(editor, 'f').w).toBe(800);
    expect(shown(editor)).toEqual(['x end q w1']);
  });

  it('lines a node dragged out of its frame up with what is outside', async () => {
    const { editor } = await open();
    const c = centre(editor, 'p1');
    drag(editor, c, { x: 163, y: 830 }, { release: false });
    expect(shown(editor)).toEqual(['x start o', 'x center o', 'x end o']);
  });
});

describe('the guides in a group that is not drawn', () => {
  it('moves the group as one box, its members never lined up with', async () => {
    const { store, editor } = await open();
    const c = centre(editor, 'w1');
    // The group runs from 700 to 1000: its left edge three right of q's
    // right edge, 920.
    drag(editor, c, { x: c.x + 223, y: c.y + 50 }, { release: false });
    expect(store.getState().doc.nodes.find(n => n.id === 'w1')).toMatchObject({
      x: 920,
    });
    const on = editor
      .getOverlay()
      .guides.flatMap(g => (g.kind === 'align' ? g.boxes.map(b => b.id) : []));
    expect(on).toContain('q');
    expect(on).not.toContain('w2');
  });
});

describe('the guides by a turned node', () => {
  it('lines a box up with the bounds a turned node is drawn in', async () => {
    const { store, editor } = await open();
    // A 120 by 60 box turned 30 degrees is drawn about 133.9 wide, so its
    // bounds start near 593.04.
    const c = centre(editor, 'o');
    drag(editor, c, { x: 596 + 60, y: 900 }, { release: false });
    expect(store.getState().doc.nodes.find(n => n.id === 'o')).toMatchObject({
      x: 593,
    });
    expect(shown(editor)).toEqual(['x start t']);
  });
});
