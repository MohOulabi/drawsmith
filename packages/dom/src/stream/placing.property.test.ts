// @vitest-environment happy-dom
import type { DiagramDoc, Id } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import {
  mergeArriving,
  type StreamBase,
  startBase,
  tookPlaces,
} from '@drawsmith/core/internal/stream';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { describe, expect, it, vi } from 'vitest';
import type { EditorSession } from '../session/session';
import { setUpSessions } from '../session/test-session';
import { corpusFile } from '../test-files';
import { mayMakeRoom } from './placing';
import { createStream } from './stream';

// Corpus flowcharts written in a few lines at a time beside boxes a person
// placed, with the person moving a written box now and then: no pinned box
// ever moves, from the first growth through the settle. Then the rule
// itself, over a canvas the writing wrote three boxes onto.

const t = setUpSessions();

const FILES = ['checkout-flow.mmd', 'ci-cd-pipeline.mmd', 'data-pipeline.mmd'];

const START: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'mine', label: 'Mine', x: -600, y: 0 },
    { id: 'theirs', label: 'Theirs', x: -600, y: 200 },
  ],
  edges: [{ id: 'own', from: 'mine', to: 'theirs' }],
};

/** A small seeded random source, the same on every run. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let r = Math.imul(a ^ (a >>> 15), 1 | a);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function shows(store: DiagramStore, editor: EditorSession): boolean {
  return store.getState().doc.nodes.every(n => {
    const b = editor.getGeometry()?.nodes.find(x => x.id === n.id);
    return b !== undefined && b.x === n.x && b.y === n.y;
  });
}

async function until(ok: () => boolean): Promise<void> {
  await vi.waitFor(
    () => {
      t.runFrames();
      expect(ok()).toBe(true);
    },
    { interval: 5, timeout: 15_000 }
  );
  t.runFrames();
}

describe('no pinned box ever moves', () => {
  for (const [i, file] of FILES.entries())
    it(`while ${file} is written beside a person's boxes and they move some`, async () => {
      const random = seeded(i + 1);
      const lines = corpusFile(`mermaid/flowchart/${file}`).split('\n');
      const { store, editor } = await t.open(START);
      const s = createStream(editor);
      /** The places that must hold: the person's own and what they moved. */
      const pinned = new Map<Id, { x?: number; y?: number }>();
      for (const n of START.nodes) pinned.set(n.id, { x: n.x, y: n.y });
      const hold = () => {
        for (const [id, at] of pinned) {
          const n = store.getState().doc.nodes.find(x => x.id === id);
          if (n) expect({ id, x: n.x, y: n.y }).toEqual({ id, ...at });
        }
      };
      for (let at = 2; at <= lines.length; at += 3) {
        const text = `${lines.slice(0, at).join('\n')}\n`;
        const read = fromMermaid(text, { streaming: true });
        const ids = read.status === 'ok' ? read.doc.nodes.map(n => n.id) : [];
        s.setSource(text);
        // Every box the text names so far is written and drawn.
        await until(
          () =>
            ids.every(id =>
              store.getState().doc.nodes.some(n => n.id === id)
            ) && shows(store, editor)
        );
        hold();
        // Now and then a person moves a written box: from then on it holds.
        const written = store
          .getState()
          .doc.nodes.filter(n => !pinned.has(n.id) && n.x !== undefined);
        const pick = written[Math.floor(random() * written.length)];
        if (pick && (pinned.size === START.nodes.length || random() < 0.4)) {
          const x = (pick.x as number) + 37;
          const y = (pick.y as number) + 11;
          store.apply([{ op: 'update', id: pick.id, set: { x, y } }]);
          pinned.set(pick.id, { x, y });
          await until(() => shows(store, editor));
        }
      }
      s.end();
      await until(() => !!s.getState().ended && shows(store, editor));
      hold();
      expect(s.getState().ended).toBe('complete');
      expect(store.getState().doc.nodes.length).toBeGreaterThan(8);
      expect(pinned.size).toBeGreaterThan(START.nodes.length);
    }, 60_000);
});

describe('which written boxes may make room', () => {
  /** A canvas the writing wrote `a`, `b` and `c` onto, joined a to b, with
   *  places the editor gave them. */
  function written(): { doc: DiagramDoc; base: StreamBase } {
    const arriving: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    };
    const empty: DiagramDoc = { version: 1, nodes: [], edges: [] };
    const r = mergeArriving(empty, arriving, startBase(empty), {
      held: new Set(),
      named: new Set(),
    });
    const doc: DiagramDoc = {
      ...arriving,
      nodes: arriving.nodes.map((n, i) => ({ ...n, x: i * 200, y: 0 })),
    };
    return { doc, base: tookPlaces(r.base, doc, ['a', 'b', 'c']) };
  }

  it('takes every written box nobody touched', () => {
    const { doc, base } = written();
    expect([...mayMakeRoom(doc, base, new Set())]).toEqual(['a', 'b', 'c']);
  });

  it('leaves out a box a person moved, resized or turned', () => {
    const { doc, base } = written();
    const touched = {
      ...doc,
      nodes: doc.nodes.map(n =>
        n.id === 'a'
          ? { ...n, x: 5 }
          : n.id === 'b'
            ? { ...n, w: 300 }
            : { ...n, angle: 30 }
      ),
    };
    expect([...mayMakeRoom(touched, base, new Set())]).toEqual([]);
  });

  it('leaves out what is held, locked, a backdrop, and both ends of a held or bent line', () => {
    const { doc, base } = written();
    expect([...mayMakeRoom(doc, base, new Set(['c']))]).toEqual(['a', 'b']);
    expect([...mayMakeRoom(doc, base, new Set(['ab']))]).toEqual(['c']);
    const bent = {
      ...doc,
      edges: doc.edges.map(e => ({ ...e, waypoints: [{ x: 100, y: 80 }] })),
    };
    expect([...mayMakeRoom(bent, base, new Set())]).toEqual(['c']);
    const locked = {
      ...doc,
      nodes: doc.nodes.map(n =>
        n.id === 'a'
          ? { ...n, locked: true }
          : n.id === 'c'
            ? { ...n, backdrop: true }
            : n
      ),
    };
    expect([...mayMakeRoom(locked, base, new Set())]).toEqual(['b']);
  });

  it('leaves out both ends of a line a person drew', () => {
    const { doc, base } = written();
    const drew = {
      ...doc,
      edges: [...doc.edges, { id: 'mine', from: 'b', to: 'c' }],
    };
    expect([...mayMakeRoom(drew, base, new Set())]).toEqual(['a']);
  });
});
