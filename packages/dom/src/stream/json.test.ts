// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { describe, expect, it, vi } from 'vitest';
import { setUpSessions } from '../session/test-session';
import { createStream } from './stream';

// A document written as JSON text, arriving into a session as a model's
// reply does.

const t = setUpSessions();

const EMPTY: DiagramDoc = { version: 1, nodes: [], edges: [] };

const TEXT = JSON.stringify(
  {
    version: 1,
    kind: 'flowchart',
    nodes: [
      { id: 'start', label: 'Start' },
      { id: 'check', label: 'Check' },
      { id: 'ship', label: 'Ship' },
    ],
    edges: [
      { id: 'a', from: 'start', to: 'check' },
      { id: 'b', from: 'check', to: 'ship' },
    ],
  },
  null,
  2
);

/** Runs frames until `ok` holds. */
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

describe('a writing of JSON text', () => {
  it('writes each element once it is whole, as one step', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    const cut = (after: string): string =>
      TEXT.slice(0, TEXT.indexOf(after) + after.length);

    s.setSource(cut('"Sta'));
    await until(() => s.getState().status === 'loading');
    expect(store.getState().doc.nodes).toHaveLength(0);

    s.setSource(cut('"Check"'));
    await until(() => store.getState().doc.nodes.length === 1);
    expect(store.getState().doc.nodes[0]).toMatchObject({
      id: 'start',
      label: 'Start',
    });

    s.setSource(cut('"from": "check"'));
    await until(() => store.getState().doc.edges.length === 1);
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual([
      'start',
      'check',
      'ship',
    ]);

    s.setSource(TEXT);
    s.end();
    await until(() => s.getState().ended === 'complete');
    expect(s.getState()).toMatchObject({
      status: 'ok',
      added: { nodes: 3, edges: 2, groups: 0 },
      warnings: [],
    });
    expect(store.getState().doc.edges.map(e => e.id)).toEqual(['a', 'b']);
    expect(store.getState().history.undo).toEqual([
      expect.objectContaining({ name: { command: 'stream', value: 5 } }),
    ]);
  });

  it('says where the text stops being JSON, and keeps what came before', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    s.setSource('{"version":1,"nodes":[{"id":"a"},{"id":b}]');
    s.end();
    await until(() => s.getState().ended === 'complete');
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual(['a']);
    expect(s.getState().warnings[0]?.code).toBe('invalid-json');
  });

  it('refers by id under extend, with no names and no word about them', async () => {
    // Ids a Mermaid reader would make up, or could not write as they are:
    // in a document they are names like any other.
    const opening: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'node:1', label: 'Start' },
        { id: 'note:0', label: 'Check' },
        { id: 'pay.step', label: 'Pay' },
      ],
      edges: [
        { id: 'link:3', from: 'node:1', to: 'note:0' },
        { id: 'link:4', from: 'note:0', to: 'pay.step' },
      ],
    };
    const { store, editor } = await t.open(opening);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const s = createStream(editor, { extend: true });
    s.setSource(
      JSON.stringify({
        ...opening,
        nodes: [...opening.nodes, { id: 'ship', label: 'Ship' }],
        edges: [...opening.edges, { id: 'e2', from: 'pay.step', to: 'ship' }],
      })
    );
    s.end();
    await until(() => s.getState().ended === 'complete');
    const doc = store.getState().doc;
    expect(doc.nodes.map(n => n.id)).toEqual([
      'node:1',
      'note:0',
      'pay.step',
      'ship',
    ]);
    expect(doc.edges.map(e => [e.id, e.from, e.to])).toEqual([
      ['link:3', 'node:1', 'note:0'],
      ['link:4', 'note:0', 'pay.step'],
      ['e2', 'pay.step', 'ship'],
    ]);
    expect(s.getState()).toMatchObject({
      added: { nodes: 1, edges: 1, groups: 0 },
      warnings: [],
    });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
