// @vitest-environment happy-dom
/* A sequence region is always fitted round what it holds, and the bounds
   it stores are kept true as it grows, as a mind map region's are: each
   drawing writes where its rule's frame starts and the size of its box. */

import type { DiagramDoc } from '@drawsmith/core';
import { describe, expect, it } from 'vitest';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const s = setUpSessions();

const DOC: DiagramDoc = {
  version: 1,
  groups: [{ id: 'seq', frame: false, layout: { name: 'sequence' } }],
  nodes: [
    { id: 'box', label: 'Box', x: -400, y: 0, w: 120, h: 60 },
    { id: 'a', label: 'Web app', shape: 'lifeline', group: 'seq' },
    { id: 'b', label: 'Orders', shape: 'lifeline', group: 'seq' },
    { id: 'c', label: 'Payments', shape: 'lifeline', group: 'seq' },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'order' },
    { id: 'm1', from: 'b', to: 'c', variant: 'message', label: 'charge' },
  ],
};

function head(editor: EditorSession, id: string) {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  return b;
}

describe('a sequence region that grows', () => {
  it('keeps the bounds it stores equal to the box it is drawn in', async () => {
    const { store, editor } = await s.open(DOC);
    const settled = async () => {
      s.runFrames();
      await new Promise(r => setTimeout(r, 50));
      s.runFrames();
    };
    const stored = () => {
      const g = store.getState().doc.groups?.[0];
      return { x: g?.x, y: g?.y, w: g?.w, h: g?.h };
    };
    const drawn = () => {
      const r = editor.getGeometry()?.regions?.[0];
      return { x: r?.origin.x, y: r?.origin.y, w: r?.w, h: r?.h };
    };
    const first = drawn();
    expect(stored()).toEqual(first);

    // A tail made longer: the region grows down.
    store.select(['c']);
    s.runFrames();
    let b = head(editor, 'c');
    let from = { x: b.x + b.w / 2, y: b.y + b.h + (b.stem ?? 0) };
    s.drag(editor, from, { x: from.x, y: from.y + 150 });
    await settled();
    expect(drawn().h).toBeGreaterThan(first.h as number);
    expect(stored()).toEqual(drawn());

    // A header taken across: it grows wider.
    b = head(editor, 'c');
    from = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    s.drag(editor, from, { x: from.x + 200, y: from.y });
    await settled();
    expect(drawn().w).toBeGreaterThan(first.w as number);
    expect(stored()).toEqual(drawn());

    // A header taken above the top row: it grows upwards.
    b = head(editor, 'b');
    from = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    s.drag(editor, from, { x: from.x, y: from.y - 100 });
    await settled();
    expect(drawn().y).toBeLessThan(first.y as number);
    expect(stored()).toEqual(drawn());

    // And back again.
    expect(store.undo()).toBe(true);
    await settled();
    expect(stored()).toEqual(drawn());
  });
});
