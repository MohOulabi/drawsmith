// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { describe, expect, it, vi } from 'vitest';
import {
  TIMELINE,
  TIMELINE_HEADER,
} from '../../../core/src/kinds/test-timeline';
import type { EditorSession } from '../session/session';
import { setUpSessions } from '../session/test-session';
import { createStream } from './stream';

// A host's kind written piece by piece from its own text, through the
// kind's `read`.

const t = setUpSessions();

const EMPTY: DiagramDoc = { version: 1, nodes: [], edges: [] };

async function until(ok: () => boolean): Promise<void> {
  await vi.waitFor(
    () => {
      t.runFrames();
      expect(ok()).toBe(true);
    },
    { interval: 5 }
  );
  t.runFrames();
}

function drawn(editor: EditorSession, id: string): boolean {
  return !!editor.getGeometry()?.nodes.some(n => n.id === id);
}

describe("a kind's text that arrives", () => {
  it('grows a document of the kind as one step, keeping what a person did', async () => {
    const { store, editor } = await t.open(EMPTY, { kinds: [TIMELINE] });
    const s = createStream(editor, { read: TIMELINE.read });
    // The first line cut short is not the kind's text yet.
    s.setSource('timel');
    await until(() => s.getState().status === 'loading');
    s.setSource(`${TIMELINE_HEADER}\nFoun`);
    await until(() => s.getState().status === 'ok');
    expect(store.getState().doc.nodes).toHaveLength(0);
    s.setSource(`${TIMELINE_HEADER}\nFounded\nLaunch\n`);
    await until(() => drawn(editor, 'event:2'));
    const doc = store.getState().doc;
    expect(doc.kind).toBe('custom:timeline');
    expect(doc.nodes.map(n => [n.id, n.label])).toEqual([
      ['event:1', 'Founded'],
      ['event:2', 'Launch'],
    ]);
    // A person renames the first event while the text goes on.
    store.apply([{ op: 'update', id: 'event:1', set: { label: 'Begun' } }], {
      source: 'user',
    });
    s.setSource(`${TIMELINE_HEADER}\nFounded\nLaunch\nToday`);
    s.end();
    await until(() => s.getState().ended === 'complete');
    expect(store.getState().doc.nodes.map(n => [n.id, n.label])).toEqual([
      ['event:1', 'Begun'],
      ['event:2', 'Launch'],
      ['event:3', 'Today'],
    ]);
    expect(store.getState().doc.edges.map(e => e.id)).toEqual([
      'next:1',
      'next:2',
    ]);
    expect(s.getState()).toMatchObject({
      status: 'ok',
      added: { nodes: 3, edges: 2, groups: 0 },
    });
    // The writing is one step beneath the person's rename.
    expect(
      store.getState().history.undo.map(h => h.name.command === 'stream')
    ).toEqual([false, true]);
    // The kind lays it out: events in a row.
    const boxes = editor.getGeometry()?.nodes ?? [];
    expect(new Set(boxes.map(b => b.y)).size).toBe(1);
  });

  it('ends as empty when the text is never its own', async () => {
    const { store, editor } = await t.open(EMPTY, { kinds: [TIMELINE] });
    const s = createStream(editor, { read: TIMELINE.read });
    s.setSource('flowchart TD\n  a --> b\n');
    s.end();
    await until(() => s.getState().ended === 'complete');
    expect(s.getState().status).toBe('empty');
    expect(store.getState().doc.nodes).toHaveLength(0);
  });
});
