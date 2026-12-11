// @vitest-environment happy-dom
import {
  type DiagramDoc,
  defineKind,
  type Id,
  type NodeBox,
} from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { sequence } from '@drawsmith/core/kinds';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { toMermaid } from '@drawsmith/core/mermaid/write';
import { describe, expect, it, vi } from 'vitest';
import type { EditorSession } from '../session/session';
import { setUpSessions } from '../session/test-session';
import { corpusFiles } from '../test-files';
import { createStream } from './stream';

// Mind maps and sequence diagrams written into the editor as their text
// arrives: one region from the first batch, a mind map growing from what
// is drawn, a sequence diagram laid out fresh on every batch.

const t = setUpSessions();

const EMPTY: DiagramDoc = { version: 1, nodes: [], edges: [] };

const MAP = [
  'mindmap',
  '  root((Plan))',
  '    Goals',
  '      Growth',
  '      Reach',
  '    Risks',
  '      Cost',
  '    Team',
  '      Hiring',
  '    Budget',
];

const text = (lines: readonly string[], n: number) =>
  `${lines.slice(0, n).join('\n')}\n`;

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

/** Runs frames for a while, for a drawing that changes nothing to end. */
async function pump(): Promise<void> {
  for (let i = 0; i < 12; i++) {
    t.runFrames();
    await new Promise(r => setTimeout(r, 5));
  }
}

const boxes = (editor: EditorSession): readonly NodeBox[] =>
  editor.getGeometry()?.nodes ?? [];

/** Each node's place as drawn, measured from the first node's, to whole
 *  units. */
function places(editor: EditorSession): Map<Id, string> {
  const all = boxes(editor);
  const o = all[0];
  return new Map(
    all.map(b => [
      b.id,
      `${Math.round(b.x - (o?.x ?? 0))},${Math.round(b.y - (o?.y ?? 0))}`,
    ])
  );
}

function regionIds(store: DiagramStore): (Id | undefined)[] {
  return store.getState().doc.nodes.map(n => n.group);
}

describe('a mind map that arrives', () => {
  it('onto an empty canvas is one region from the first batch, and keeps it', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    for (let n = 2; n <= MAP.length; n++) {
      s.setSource(text(MAP, n));
      await until(() => boxes(editor).length === n - 1);
      const doc = store.getState().doc;
      expect(doc.kind).toBe('free');
      expect(doc.groups?.map(g => [g.id, g.layout?.name])).toEqual([
        ['region:1', 'radial'],
      ]);
      expect(new Set(regionIds(store))).toEqual(new Set(['region:1']));
    }
    s.end();
    await until(() => s.getState().ended === 'complete');
    expect(store.getState().history.undo.map(h => h.name.command)).toEqual([
      'stream',
    ]);
  });

  it('onto a canvas that holds a diagram is one region beside it, with a region id of its own', async () => {
    const flow = fromMermaid('flowchart LR\n  A --> B\n');
    if (flow.status !== 'ok') throw new Error(flow.status);
    const { store, editor } = await t.open(flow.doc);
    const s = createStream(editor);
    s.setSource(text(MAP, 4));
    await until(() => boxes(editor).length === 5);
    /** Whether the region stands clear of the flowchart's boxes. */
    const clear = (by: number) => {
      const region = editor.getGeometry()?.regions?.[0];
      if (!region) return false;
      return boxes(editor)
        .filter(b => b.id === 'A' || b.id === 'B')
        .every(
          b =>
            region.x >= b.x + b.w + by ||
            region.y >= b.y + b.h + by ||
            region.x + region.w + by <= b.x ||
            region.y + region.h + by <= b.y
        );
    };
    // As it grows, it slides clear of the flowchart by 80 units.
    for (let n = 5; n <= MAP.length; n++) {
      s.setSource(text(MAP, n));
      await until(() => boxes(editor).length === n + 1 && clear(80));
    }
    s.end();
    await until(() => s.getState().ended === 'complete');
    await pump();
    const doc = store.getState().doc;
    const topics = doc.nodes.filter(n => n.id !== 'A' && n.id !== 'B');
    expect(topics).toHaveLength(MAP.length - 1);
    expect(new Set(topics.map(n => n.group))).toEqual(new Set(['region:1']));
    expect(doc.nodes.find(n => n.id === 'A')?.group).toBeUndefined();
    expect(clear(0)).toBe(true);
    expect(store.getState().history.undo).toHaveLength(1);
  });

  it('grows without moving a topic twice, from every mind map of the corpus, and is laid out fresh once at a complete end', async () => {
    const maps = corpusFiles('mermaid', '.mmd').filter(([f]) =>
      f.startsWith('mermaid/mindmap/')
    );
    expect(maps.length).toBeGreaterThan(2);
    for (const [file, source] of maps) {
      const lines = source.trimEnd().split('\n');
      const { store, editor } = await t.open(EMPTY);
      const s = createStream(editor);
      const seen = new Map<Id, string>();
      const moves = new Map<Id, number>();
      for (let n = 2; n <= lines.length; n++) {
        s.setSource(text(lines, n));
        await pump();
        for (const [id, at] of places(editor)) {
          const was = seen.get(id);
          if (was !== undefined && was !== at)
            moves.set(id, (moves.get(id) ?? 0) + 1);
          seen.set(id, at);
        }
      }
      expect(
        [...moves].filter(([, n]) => n > 1),
        file
      ).toEqual([]);
      s.end();
      await until(() => s.getState().ended === 'complete');
      await pump();
      // The end is the fresh layout of the whole map, as one opened in
      // the editor draws it, reached by one glide.
      const whole = fromMermaid(lines.join('\n'));
      if (whole.status !== 'ok') throw new Error(whole.status);
      const fresh = await t.open(whole.doc);
      expect(places(editor), file).toEqual(places(fresh.editor));
      expect(editor.getGlide()?.from.size ?? 0).toBeGreaterThan(0);
      expect(store.getState().history.undo).toHaveLength(1);
      editor.destroy();
      fresh.editor.destroy();
    }
  }, 60000);

  it('stays as it grew after a stop, until it changes', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    for (let n = 2; n <= MAP.length; n++) {
      s.setSource(text(MAP, n));
      await until(() => boxes(editor).length === n - 1);
    }
    const grown = places(editor);
    s.stop();
    await until(() => s.getState().ended === 'stopped');
    await pump();
    expect(places(editor)).toEqual(grown);
    // A change beside it keeps it as it grew.
    store.apply(
      [{ op: 'add', node: { id: 'note', label: 'Aside', x: 900, y: 600 } }],
      { source: 'user' }
    );
    await until(() => boxes(editor).some(b => b.id === 'note'));
    await pump();
    const after = places(editor);
    for (const [id, at] of grown) expect(after.get(id), id).toBe(at);
  });

  it('leaves out what the text writes under a branch a person deleted', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    s.setSource(text(MAP, 4));
    await until(() => boxes(editor).length === 3);
    const goals = store.getState().doc.nodes.find(n => n.label === 'Goals');
    if (!goals) throw new Error('no Goals');
    store.apply([{ op: 'remove', id: goals.id }], { source: 'user' });
    s.setSource(text(MAP, MAP.length));
    s.end();
    await until(() => s.getState().ended === 'complete');
    const labels = store.getState().doc.nodes.map(n => n.label);
    expect(labels).not.toContain('Goals');
    expect(labels).not.toContain('Reach');
    expect(labels).toContain('Hiring');
  });
});

const SEQ = [
  'sequenceDiagram',
  '  participant A as Shop',
  '  participant B as Orders',
  '  A->>B: place',
  '  participant C as Payments',
  '  B->>C: charge the card on file',
  '  C-->>B: charged',
  '  participant D as Warehouse',
  '  B->>D: ship it',
  '  D-->>A: shipped with a tracking number',
  '  A->>A: tell the buyer',
];

/** Each lifeline's left edge as drawn, by id. */
function columns(editor: EditorSession): Map<Id, number> {
  return new Map(
    boxes(editor)
      .filter(b => /^[A-D]$/.test(b.id))
      .map(b => [b.id, b.x])
  );
}

describe('a writing’s region beside other things', () => {
  /** The writing's region's box, by its group. */
  const regionBox = (editor: EditorSession, id: Id) =>
    editor.getGeometry()?.regions?.find(r => r.id === id);

  /** How near the region comes to every box and region outside it. */
  function nearest(store: DiagramStore, editor: EditorSession, id: Id): number {
    const r = regionBox(editor, id);
    const g = editor.getGeometry();
    if (!r || !g) return -1;
    const inside = new Set(
      store
        .getState()
        .doc.nodes.filter(n => n.group === id)
        .map(n => n.id)
    );
    const others = [
      ...g.nodes.filter(n => !inside.has(n.id)),
      ...(g.regions ?? []).filter(x => x.id !== id),
    ];
    let near = Infinity;
    for (const b of others) {
      const gx = Math.max(b.x - (r.x + r.w), r.x - (b.x + b.w));
      const gy = Math.max(b.y - (r.y + r.h), r.y - (b.y + b.h));
      near = Math.min(near, Math.max(gx, gy));
    }
    return near;
  }

  async function write(
    editor: EditorSession,
    lines: readonly string[]
  ): Promise<void> {
    const s = createStream(editor);
    for (let n = 2; n <= lines.length; n++) {
      s.setSource(text(lines, n));
      await pump();
    }
    s.end();
    await until(() => s.getState().ended === 'complete');
    await pump();
  }

  it('slides clear of a flowchart and two regions at once, only away from them, and never back', async () => {
    const flow = fromMermaid('flowchart LR\n  A --> B --> C\n');
    if (flow.status !== 'ok') throw new Error(flow.status);
    const { store, editor } = await t.open(flow.doc);
    // Two regions beside the flowchart first: a mind map, then a sequence
    // diagram.
    await write(editor, MAP.slice(0, 6));
    await write(editor, SEQ);
    expect(store.getState().doc.groups?.map(g => g.id)).toEqual([
      'region:1',
      'region:2',
    ]);
    const s = createStream(editor);
    const origins: { x: number; y: number }[] = [];
    for (let n = 2; n <= MAP.length; n++) {
      s.setSource(text(MAP, n));
      await until(
        () =>
          store.getState().doc.nodes.filter(x => x.group === 'region:3')
            .length ===
            n - 1 &&
          regionBox(editor, 'region:3') !== undefined &&
          nearest(store, editor, 'region:3') >= 80
      );
      const g = store.getState().doc.groups?.find(x => x.id === 'region:3');
      if (g?.x !== undefined && g.y !== undefined)
        origins.push({ x: g.x, y: g.y });
      if (n === 4) {
        // A person puts a box where the region stands: the next growth
        // takes the region clear of it too.
        const r = regionBox(editor, 'region:3');
        store.apply(
          [
            {
              op: 'add',
              node: {
                id: 'mine',
                label: 'Mine',
                x: Math.round(r?.x ?? 0),
                y: Math.round((r?.y ?? 0) + (r?.h ?? 0) / 2),
              },
            },
          ],
          { source: 'user' }
        );
      }
    }
    // It moved, along one axis only, one way: away from what it was put
    // beside.
    const xs = origins.map(o => o.x);
    const ys = origins.map(o => o.y);
    const oneWay = (v: number[]) =>
      v.every((x, i) => i === 0 || x >= (v[i - 1] as number)) ||
      v.every((x, i) => i === 0 || x <= (v[i - 1] as number));
    expect(oneWay(xs) && oneWay(ys)).toBe(true);
    expect(new Set(xs).size === 1 || new Set(ys).size === 1).toBe(true);
    expect(new Set(xs).size + new Set(ys).size).toBeGreaterThan(2);
    s.end();
    await until(() => s.getState().ended === 'complete');
    await pump();
    expect(nearest(store, editor, 'region:3')).toBeGreaterThanOrEqual(0);
  });

  it('stays where a person moved it, even onto what is beside it', async () => {
    const flow = fromMermaid('flowchart LR\n  A --> B\n');
    if (flow.status !== 'ok') throw new Error(flow.status);
    const { store, editor } = await t.open(flow.doc);
    const s = createStream(editor);
    s.setSource(text(MAP, 4));
    await until(() => nearest(store, editor, 'region:1') >= 80);
    const a = store.getState().doc.nodes.find(n => n.id === 'A');
    const at = { x: a?.x ?? 0, y: a?.y ?? 0 };
    store.apply([{ op: 'update', id: 'region:1', set: at }], {
      source: 'user',
    });
    for (let n = 5; n <= MAP.length; n++) {
      s.setSource(text(MAP, n));
      await pump();
      const g = store.getState().doc.groups?.find(x => x.id === 'region:1');
      expect({ x: g?.x, y: g?.y }).toEqual(at);
    }
    s.end();
    await until(() => s.getState().ended === 'complete');
    expect(
      store.getState().doc.nodes.filter(n => n.group === 'region:1')
    ).toHaveLength(MAP.length - 1);
  });
});

describe('a sequence diagram that arrives', () => {
  it('onto an empty canvas is one region from the first batch, and keeps it', async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    for (let n = 2; n <= SEQ.length; n++) {
      s.setSource(text(SEQ, n));
      await pump();
      const doc = store.getState().doc;
      expect(doc.groups?.map(g => [g.id, g.layout?.name])).toEqual([
        ['region:1', 'sequence'],
      ]);
      expect(new Set(regionIds(store))).toEqual(new Set(['region:1']));
    }
    s.end();
    await until(() => s.getState().ended === 'complete');
    expect(store.getState().history.undo).toHaveLength(1);
  });

  it("of a host's kind made from one is not laid out again at its end", async () => {
    // Always one unit, so it is written into a region of its own.
    const callFlow = defineKind({
      extends: sequence,
      name: 'custom:call-flow',
      grouped: 'always',
    });
    const { store, editor } = await t.open(EMPTY, { kinds: [callFlow] });
    const regrow = vi.spyOn(editor, 'regrow');
    const s = createStream(editor, {
      read: source => {
        const out = fromMermaid(source);
        return out.status === 'ok'
          ? { doc: { ...out.doc, kind: 'custom:call-flow' } }
          : null;
      },
    });
    s.setSource(text(SEQ, SEQ.length));
    await until(() => store.getState().doc.edges.length > 0);
    expect(store.getState().doc.groups?.map(g => g.layout?.name)).toEqual([
      'custom:call-flow',
    ]);
    s.end();
    await until(() => s.getState().ended === 'complete');
    expect(regrow).not.toHaveBeenCalled();
  });

  it("keeps a lifeline's room exact through the writing and its end", async () => {
    const { store, editor } = await t.open(EMPTY);
    const s = createStream(editor);
    s.setSource(text(SEQ, 6));
    await until(() => columns(editor).has('C'));
    // A person gives Payments 60 more than layout gives it.
    store.apply([{ op: 'update', id: 'C', set: { room: 60 } }], {
      source: 'user',
    });
    await pump();
    /** How far each lifeline stands from the one before it, here and in
     *  the same diagram with no room, drawn fresh in an editor. */
    const gaps = async () => {
      const doc = store.getState().doc;
      const plain: DiagramDoc = {
        ...doc,
        nodes: doc.nodes.map(({ room: _, ...n }) => n),
      };
      const other = await t.open(plain);
      const step = (m: Map<Id, number>) =>
        [...m.values()].slice(1).map((x, i) => x - ([...m.values()][i] ?? 0));
      const out = {
        here: step(columns(editor)),
        fresh: step(columns(other.editor)),
      };
      other.editor.destroy();
      return out;
    };
    for (let n = 7; n <= SEQ.length; n++) {
      s.setSource(text(SEQ, n));
      await pump();
      const { here, fresh } = await gaps();
      // B to C is the second gap.
      expect(here.map((g, i) => g - (fresh[i] ?? 0))).toEqual(
        here.map((_, i) => (i === 1 ? 60 : 0))
      );
    }
    s.end();
    await until(() => s.getState().ended === 'complete');
    await pump();
    const { here, fresh } = await gaps();
    expect(here.map((g, i) => g - (fresh[i] ?? 0))).toEqual([0, 60, 0]);
    expect(store.getState().doc.nodes.find(n => n.id === 'C')?.room).toBe(60);
  });
});

describe('a second answer that extends a mind map or a sequence diagram', () => {
  async function written(lines: readonly string[]) {
    const first = await t.open(EMPTY);
    const s = createStream(first.editor);
    s.setSource(text(lines, lines.length));
    s.end();
    await until(() => s.getState().ended === 'complete');
    await pump();
    return first;
  }

  it('adds a topic to the mind map on the canvas, under its parent, in the same region', async () => {
    const { store, editor } = await written(MAP);
    const before = store.getState().doc;
    const { text: sent, names } = toMermaid(before);
    const answer = sent.replace(/(\n\s*)Cost\n/, '$1Cost$1Delay\n');
    expect(answer).toContain('Delay');
    const s = createStream(editor, { extend: { names } });
    s.setSource(answer);
    s.end();
    await until(() => s.getState().ended === 'complete');
    const doc = store.getState().doc;
    expect(doc.groups?.map(g => g.id)).toEqual(['region:1']);
    expect(doc.nodes).toHaveLength(before.nodes.length + 1);
    const delay = doc.nodes.find(n => n.label === 'Delay');
    const risks = doc.nodes.find(n => n.label === 'Risks');
    expect(delay?.group).toBe('region:1');
    expect(doc.edges.find(e => e.to === delay?.id)?.from).toBe(risks?.id);
    expect(s.getState()).toMatchObject({
      added: { nodes: 1, edges: 1, groups: 0 },
      warnings: [],
    });
  });

  it('inserts a message into the sequence diagram on the canvas after the one before it', async () => {
    const { store, editor } = await written(SEQ);
    const before = store.getState().doc;
    const { text: sent, names } = toMermaid(before);
    const answer = sent.replace(
      /(\n\s*)(A->>B: place)\n/,
      '$1$2$1B->>B: check stock\n'
    );
    expect(answer).toContain('check stock');
    const s = createStream(editor, { extend: { names } });
    s.setSource(answer);
    s.end();
    await until(() => s.getState().ended === 'complete');
    const doc = store.getState().doc;
    expect(doc.groups?.map(g => g.id)).toEqual(['region:1']);
    expect(doc.edges.map(e => e.label)).toEqual([
      'place',
      'check stock',
      ...before.edges.slice(1).map(e => e.label),
    ]);
    expect(s.getState().warnings).toEqual([]);
    await until(() => boxes(editor).length === before.nodes.length);
  });
});
