// @vitest-environment happy-dom
/* A kind's look in a session: each node drawn as the kind says for where
   it stands, and drawn again when where it stands changes. */

import type { DiagramDoc } from '@drawsmith/core';
import { describe, expect, it, vi } from 'vitest';
import {
  EDITED_TIMELINE,
  timelineDoc,
} from '../../../core/src/kinds/test-timeline';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const s = setUpSessions();
const KINDS = [EDITED_TIMELINE];

/** The timeline with the event `id` a milestone. */
function milestone(id: string): DiagramDoc {
  const doc = timelineDoc();
  return {
    ...doc,
    nodes: doc.nodes.map(n =>
      n.id === id ? { ...n, shape: 'diamond' as const } : n
    ),
  };
}

/** The node `id` as the session's scene holds it. */
function node(editor: EditorSession, id: string): string {
  const item = editor
    .getScene()
    ?.items.find(i => i.kind === 'node' && i.id === id);
  if (!item) throw new Error(`no node ${id}`);
  return JSON.stringify(item);
}

const BOLD = '"fontWeight":700';

describe("a kind's look in a session", () => {
  it('draws a node by where it stands', async () => {
    const { editor } = await s.open(milestone('today'), { kinds: KINDS });
    // The milestone that ends the timeline is bold.
    expect(node(editor, 'today')).toContain(BOLD);
    expect(node(editor, 'launch')).not.toContain(BOLD);
  });

  it('leaves a node the kind says nothing of as it is', async () => {
    const { editor } = await s.open(milestone('launch'), { kinds: KINDS });
    const held = node(editor, 'launch');
    expect(held).not.toContain(BOLD);
    // The same node in the same place under the kind with no look.
    const plain = await s.open(milestone('launch'), {
      kinds: [{ ...EDITED_TIMELINE, look: undefined }],
    });
    expect(node(plain.editor, 'launch')).toBe(held);
  });

  it('draws it again when where it stands changes', async () => {
    const { store, editor } = await s.open(milestone('today'), {
      kinds: KINDS,
    });
    store.select(['today']);
    s.runFrames();
    const plus = editor.getOverlay().kindHandles.find(h => h.type === 'run');
    if (!plus) throw new Error('no plus');
    s.pointer(editor, s.svg(), 'pointerdown', plus);
    s.pointer(editor, window, 'pointerup', plus);
    s.runFrames();
    expect(store.getState().doc.nodes).toHaveLength(4);
    // No longer the last event: no longer bold.
    await vi.waitFor(() => {
      s.runFrames();
      expect(node(editor, 'today')).not.toContain(BOLD);
    });
    store.undo();
    await vi.waitFor(() => {
      s.runFrames();
      expect(node(editor, 'today')).toContain(BOLD);
    });
  });
});
