// @vitest-environment happy-dom
import type {
  DiagramDoc,
  Kind,
  NodeBox,
  ShapeDefinition,
} from '@drawsmith/core';
import { describe, expect, it, vi } from 'vitest';
import type { EditorSession } from '../session/session';
import { setUpSessions } from '../session/test-session';
import { createStream } from './stream';

// A host's kind with a layout of its own, which sizes its own nodes,
// written as its text arrives: the conversation of the kinds example,
// whose people are columns as tall as the talk below them.

const t = setUpSessions();

/* The example is a project of its own, type-checked there, so it is read
   here by a path the type check does not follow. */
const CHAT = new URL('../../../../examples/kinds/src/chat.ts', import.meta.url)
  .pathname;
const { CHAT_KIND, chat, participant, SAMPLE_CHAT } = (await import(
  /* @vite-ignore */ CHAT
)) as {
  CHAT_KIND: string;
  chat: Kind;
  participant: ShapeDefinition;
  SAMPLE_CHAT: string;
};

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

const boxes = (editor: EditorSession): readonly NodeBox[] =>
  editor.getGeometry()?.nodes ?? [];

function overlap(a: NodeBox, b: NodeBox): boolean {
  return (
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  );
}

describe("a host kind's text with its own layout, as it arrives", () => {
  it('lands every piece, overlaps nothing at the end, and is one step', async () => {
    const { store, editor } = await t.open(EMPTY, {
      kinds: [chat],
      shapes: [participant],
    });
    const s = createStream(editor, { read: chat.read });
    const lines = SAMPLE_CHAT.split('\n').filter(l => l !== '');
    // Each piece adds one message, and the people it names first.
    for (let n = 2; n <= lines.length; n++) {
      s.setSource(`${lines.slice(0, n).join('\n')}\n`);
      await until(
        () =>
          store.getState().doc.edges.length === n - 1 &&
          (editor.getGeometry()?.edges.length ?? 0) === n - 1
      );
      const doc = store.getState().doc;
      expect(doc.kind).toBe(CHAT_KIND);
      expect(new Set(boxes(editor).map(b => b.id))).toEqual(
        new Set(doc.nodes.map(n => n.id))
      );
    }
    s.end();
    await until(() => s.getState().ended === 'complete');
    for (let i = 0; i < 12; i++) {
      t.runFrames();
      await new Promise(r => setTimeout(r, 5));
    }
    const doc = store.getState().doc;
    expect(doc.nodes.map(n => n.id)).toEqual([
      'p:Guest',
      'p:Host',
      'p:Kitchen',
    ]);
    expect(doc.edges.map(e => e.id)).toEqual([
      'm:1',
      'm:2',
      'm:3',
      'm:4',
      'm:5',
    ]);
    // No region: the kind edits the whole document.
    expect(doc.groups ?? []).toEqual([]);
    const drawn = boxes(editor);
    expect(drawn).toHaveLength(3);
    for (const [i, a] of drawn.entries())
      for (const b of drawn.slice(i + 1)) expect(overlap(a, b)).toBe(false);
    // Every person's column is the kind's: as tall as the talk, so taller
    // than the name box the shape measures.
    const drawnLines = editor.getGeometry()?.edges ?? [];
    const lowest = Math.max(...drawnLines.flatMap(e => e.points.map(p => p.y)));
    for (const b of drawn) {
      expect(b.h).toBeGreaterThan(44);
      expect(b.y + b.h).toBeGreaterThanOrEqual(lowest);
    }
    // Undo takes the whole writing back as one step.
    expect(store.getState().history.undo.map(h => h.name.command)).toEqual([
      'stream',
    ]);
    store.undo();
    expect(store.getState().doc.nodes).toHaveLength(0);
    expect(store.getState().doc.edges).toHaveLength(0);
  });
});
