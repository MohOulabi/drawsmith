// @vitest-environment happy-dom
/* A lifeline dragged through the sequence kind and let go in a gap
   narrower than its header: it stands as far from the header before it as
   the layout would stand them. The lifelines after it move along just
   enough, as room does, in the same undo step; the ones before it stay. */

import type { DiagramDoc, NodeBox } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const s = setUpSessions();

const SEQ: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Accounts', shape: 'lifeline', w: 240 },
    { id: 'b', label: 'B', shape: 'lifeline' },
    { id: 'c', label: 'C', shape: 'lifeline' },
    { id: 'd', label: 'D', shape: 'lifeline' },
    { id: 'e', label: 'E', shape: 'lifeline' },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message' },
    { id: 'm1', from: 'b', to: 'c', variant: 'message' },
    { id: 'm2', from: 'c', to: 'd', variant: 'message' },
    { id: 'm3', from: 'd', to: 'e', variant: 'message' },
  ],
};

function box(editor: EditorSession, id: string): NodeBox {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  return b;
}

const stem = (editor: EditorSession, id: string): number =>
  box(editor, id).x + box(editor, id).w / 2;

const middle = (b: NodeBox) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

const lifelines = (store: DiagramStore) =>
  store
    .getState()
    .doc.nodes.filter(n => n.shape === 'lifeline')
    .map(n => n.id);

const steps = (store: DiagramStore) => store.getState().history.undo.length;

/** Pairs of neighbouring headers, in drawing order, that overlap. */
function overHeaders(editor: EditorSession, store: DiagramStore): string[] {
  const ids = lifelines(store)
    .map(id => box(editor, id))
    .sort((p, q) => p.x - q.x);
  const out: string[] = [];
  for (let k = 1; k < ids.length; k++) {
    const p = ids[k - 1] as NodeBox;
    const q = ids[k] as NodeBox;
    if (p.x + p.w > q.x) out.push(`${p.id} ${q.id}`);
  }
  return out;
}

async function open() {
  const got = await s.open(SEQ);
  s.runFrames();
  return got;
}

describe('a lifeline let go in a narrow gap', () => {
  it('moves the lifelines after it along, as room does, in one step', async () => {
    const { store, editor } = await open();
    const was = Object.fromEntries(
      ['a', 'b', 'c', 'd', 'e'].map(id => [id, stem(editor, id)])
    );
    // The gap between c and d is narrower than a's header.
    expect((was.d as number) - (was.c as number)).toBeLessThan(
      box(editor, 'a').w
    );
    const before = steps(store);
    const at = middle(box(editor, 'a'));
    const x = ((was.c as number) + (was.d as number)) / 2;
    s.drag(editor, at, { x, y: at.y });
    s.runFrames();
    expect(lifelines(store)).toEqual(['b', 'c', 'a', 'd', 'e']);
    expect(overHeaders(editor, store)).toEqual([]);
    // Those before it stay, and d and e move along by as much.
    expect(stem(editor, 'b')).toBe(was.b);
    expect(stem(editor, 'c')).toBe(was.c);
    const by = stem(editor, 'd') - (was.d as number);
    expect(by).toBeGreaterThan(0);
    expect(stem(editor, 'e') - (was.e as number)).toBe(by);
    expect(steps(store)).toBe(before + 1);
    editor.destroy();
  });

  it('stands as far from the one before it as the layout would', async () => {
    // The gap the layout gives c and a when a stands after c.
    const fresh = await s.open({
      ...SEQ,
      nodes: ['b', 'c', 'a', 'd', 'e'].map(
        id => SEQ.nodes.find(n => n.id === id) as DiagramDoc['nodes'][number]
      ),
    });
    s.runFrames();
    const gap = stem(fresh.editor, 'a') - stem(fresh.editor, 'c');
    const after = stem(fresh.editor, 'd') - stem(fresh.editor, 'a');
    fresh.editor.destroy();
    const { store, editor } = await open();
    const was = Object.fromEntries(
      ['a', 'b', 'c', 'd', 'e'].map(id => [id, stem(editor, id)])
    );
    const at = middle(box(editor, 'a'));
    s.drag(editor, at, {
      x: ((was.c as number) + (was.d as number)) / 2,
      y: at.y,
    });
    s.runFrames();
    expect(lifelines(store)).toEqual(['b', 'c', 'a', 'd', 'e']);
    expect(stem(editor, 'a') - stem(editor, 'c')).toBeCloseTo(gap, 0);
    // And d after it no nearer than the layout would put it.
    expect(stem(editor, 'd') - stem(editor, 'a')).toBeGreaterThanOrEqual(
      after - 1
    );
    editor.destroy();
  });

  it('does the same for several lifelines let go together', async () => {
    const { store, editor } = await open();
    const was = Object.fromEntries(
      ['a', 'b', 'c', 'd', 'e'].map(id => [id, stem(editor, id)])
    );
    store.select(['a', 'b']);
    s.runFrames();
    const before = steps(store);
    const at = middle(box(editor, 'a'));
    // a's tail lands between c and d, and b's between d and e.
    const dx = ((was.c as number) + (was.d as number)) / 2 - (was.a as number);
    s.drag(editor, at, { x: at.x + dx, y: at.y });
    s.runFrames();
    expect(overHeaders(editor, store)).toEqual([]);
    expect(stem(editor, 'c')).toBe(was.c);
    expect(steps(store)).toBe(before + 1);
    editor.destroy();
  });
});
