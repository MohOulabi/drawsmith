// @vitest-environment happy-dom
import type { DiagramDoc, DiagramGroup } from '@drawsmith/core';
import { describe, expect, it, vi } from 'vitest';
import { setUpSessions } from '../session/test-session';
import { createStream } from './stream';

// Swimlanes written as JSON text, arriving as a model's reply does: the
// lanes keep the bounds the text gives them, whether the steps in them
// come with places or without.

const t = setUpSessions();

const EMPTY: DiagramDoc = { version: 1, nodes: [], edges: [] };

const LANES: DiagramGroup[] = [
  { id: 'sales', label: 'Sales', x: 0, y: 0, w: 740, h: 148 },
  { id: 'stock', label: 'Stock', x: 0, y: 148, w: 740, h: 148 },
];

function text(placed: boolean): string {
  const at = (x: number, y: number) => (placed ? { x, y } : {});
  return JSON.stringify(
    {
      version: 1,
      kind: 'flowchart',
      direction: 'LR',
      nodes: [
        { id: 'order', label: 'Order', group: 'sales', ...at(40, 40) },
        { id: 'check', label: 'Check', group: 'sales', ...at(240, 40) },
        { id: 'pick', label: 'Pick', group: 'stock', ...at(240, 190) },
        { id: 'pack', label: 'Pack', group: 'stock', ...at(440, 190) },
      ],
      edges: [
        { id: 'a', from: 'order', to: 'check' },
        { id: 'b', from: 'check', to: 'pick' },
        { id: 'c', from: 'pick', to: 'pack' },
      ],
      groups: LANES,
    },
    null,
    2
  );
}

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

describe('swimlanes in a writing', () => {
  for (const placed of [true, false])
    it(`keep their bounds, with steps ${placed ? 'placed' : 'to place'}`, async () => {
      const { store, editor } = await t.open(EMPTY);
      const s = createStream(editor);
      const all = text(placed);
      // Arriving a piece at a time, as a reply does.
      for (let at = 40; at < all.length; at += 40) {
        s.setSource(all.slice(0, at));
        t.runFrames();
      }
      s.setSource(all);
      s.end();
      await until(() => s.getState().ended === 'complete');
      await until(() => !editor.isBusy());
      const groups = store.getState().doc.groups ?? [];
      expect(groups.map(g => ({ ...g }))).toEqual(LANES);
    });
});
