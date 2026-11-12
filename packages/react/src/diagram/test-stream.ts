// For tests only: replays corpus diagrams through the hook a few
// characters at a time, as a model's reply arrives, with the frame clock in
// the test's hands, and checks what was shown on the way.

import type { Geometry, Id } from '@drawsmith/core';
import { act, renderHook } from '@testing-library/react';
import { expect, vi } from 'vitest';
import { drawDiagram } from './draw';
import { corpusFiles } from './test-files';
import {
  type DiagramSceneOptions,
  type DiagramState,
  useDiagramScene,
} from './use-diagram-scene';

/** A small seeded generator, so every run cuts the text the same way. */
function chunker(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    // Three to seven characters, about what one token of Mermaid is.
    return 3 + (s % 5);
  };
}

/** One turn of the event loop. Node's own `setImmediate`, which the page
 *  environment does not wrap or slow down. */
const turn = (): Promise<void> =>
  new Promise<void>(r =>
    (globalThis as { setImmediate?: (f: () => void) => void }).setImmediate
      ? (
          globalThis as unknown as { setImmediate: (f: () => void) => void }
        ).setImmediate(r)
      : setTimeout(r, 0)
  );

/** Lets the drawing in flight finish: real turns of the event loop, since
 *  layout and the imports it makes do not run on the faked frame clock. */
async function settle(get: () => DiagramState): Promise<void> {
  for (let i = 0; i < 5000 && get().pending; i++) await act(turn);
}

async function frame(): Promise<void> {
  await act(async () => {
    vi.advanceTimersToNextFrame();
  });
}

/** What an id on screen is: a node, a group, or an edge between two
 *  ends. A node may become a group when a later line opens it as one. */
type Meaning = string;

function meanings(state: DiagramState): Map<Id, Meaning> {
  const out = new Map<Id, Meaning>();
  if (state.status !== 'ready') return out;
  for (const n of state.doc.nodes) out.set(n.id, 'element');
  for (const g of state.doc.groups ?? []) out.set(g.id, 'element');
  for (const e of state.doc.edges) out.set(e.id, `edge ${e.from} ${e.to}`);
  return out;
}

export interface Replay {
  /** Nodes on screen at the end. */
  nodes: number;
  /** Nodes already drawn that moved at some step, and the most times
   *  any one moved. */
  moved: number;
  most: number;
  /** The longest single move, in canvas units (|dx| + |dy|). */
  farthest: number;
  /** Ready drawings shown while the text arrived. */
  drawings: number;
  /** Nodes that moved more than once, with how often. */
  twice: string[];
  /** Over every drawing grown from the one before: each edge label whose
   *  box overlaps a node that is not one of the edge's own ends, as
   *  `edge over node`. */
  covered: string[];
}

/** The edge labels in a drawing that cover a node other than their own
 *  edge's ends. */
function labelsOverNodes(state: DiagramState): string[] {
  if (state.status !== 'ready') return [];
  const ends = new Map(state.doc.edges.map(e => [e.id, [e.from, e.to]]));
  const out: string[] = [];
  for (const p of state.geometry.edges) {
    const l = p.label;
    if (!l) continue;
    for (const n of state.geometry.nodes)
      if (
        !ends.get(p.id)?.includes(n.id) &&
        l.x < n.x + n.w &&
        n.x < l.x + l.w &&
        l.y < n.y + n.h &&
        n.y < l.y + l.h
      )
        out.push(`${p.id} over ${n.id}`);
  }
  return out;
}

/** Streams `text` through the hook, a few characters a frame with each
 *  drawing finished before the next chunk (the most drawings a stream can
 *  cause), then says the text is complete. Checks that nothing errs, that
 *  no id on screen is lost or changes meaning (so no older drawing follows
 *  a newer one), and that the end is the whole text drawn at once, byte
 *  for byte. Counts how often nodes already drawn moved on the way. Call
 *  with the frame clock faked. */
export async function replay(text: string, seed: number): Promise<Replay> {
  const next = chunker(seed);
  const shown: DiagramState[] = [];
  const hook = renderHook(
    (options: DiagramSceneOptions) => {
      const state = useDiagramScene({ worker: false, ...options });
      if (shown.at(-1) !== state) shown.push(state);
      return state;
    },
    { initialProps: { source: '', streaming: true } }
  );
  const get = () => hook.result.current;
  await frame();
  await settle(get);
  for (let at = 0; at < text.length; ) {
    at = Math.min(text.length, at + next());
    hook.rerender({ source: text.slice(0, at), streaming: true });
    await frame();
    await settle(get);
  }
  const streamed = shown.length;
  hook.rerender({ source: text, streaming: false });
  await frame();
  await settle(get);

  // Never an error; never an id lost or changed in meaning, so never an
  // older drawing after a newer one.
  const seen = new Map<Id, Meaning>();
  let before = new Set<Id>();
  for (const s of shown) {
    expect(s.status).not.toBe('error');
    if (s.status !== 'ready') continue;
    const now = meanings(s);
    for (const id of before) expect(now.has(id), id).toBe(true);
    for (const [id, m] of now) {
      const was = seen.get(id);
      if (was !== undefined) expect(`${id}: ${m}`).toBe(`${id}: ${was}`);
      seen.set(id, m);
    }
    before = new Set(now.keys());
  }

  // How often each node already drawn moved while the text arrived.
  const moves = new Map<Id, number>();
  let farthest = 0;
  let last: Geometry | null = null;
  let drawings = 0;
  const covered: string[] = [];
  for (const s of shown.slice(0, streamed)) {
    if (s.status !== 'ready') continue;
    if (last === s.geometry) continue;
    drawings++;
    if (s.grown) covered.push(...labelsOverNodes(s));
    if (last) {
      const was = new Map(last.nodes.map(n => [n.id, n]));
      for (const n of s.geometry.nodes) {
        const p = was.get(n.id);
        if (!p || (p.x === n.x && p.y === n.y)) continue;
        moves.set(n.id, (moves.get(n.id) ?? 0) + 1);
        farthest = Math.max(
          farthest,
          Math.abs(p.x - n.x) + Math.abs(p.y - n.y)
        );
      }
    }
    last = s.geometry;
  }

  // The end: the same picture as the whole text drawn at once.
  const end = get();
  const fresh = await drawDiagram({ source: text }, { worker: false });
  expect(end.status).toBe(fresh?.status);
  expect(end.streaming).toBe(false);
  if (end.status === 'ready' && fresh?.status === 'ready') {
    expect(JSON.stringify(end.geometry)).toBe(JSON.stringify(fresh.geometry));
    expect(JSON.stringify(end.scene)).toBe(JSON.stringify(fresh.scene));
  }
  hook.unmount();
  return {
    nodes: end.status === 'ready' ? end.geometry.nodes.length : 0,
    moved: moves.size,
    most: Math.max(0, ...moves.values()),
    farthest,
    drawings,
    twice: [...moves].filter(([, n]) => n > 1).map(([id, n]) => `${id} x${n}`),
    covered,
  };
}

/** Totals over many replays, for one kind of diagram. */
export interface Totals extends Replay {
  files: number;
}

/** Replays every corpus diagram that imports and is accepted by `pick`
 *  (given its folder and the kind of document it reads as), and gives the
 *  totals by kind with one line of text each. */
export async function replayCorpus(
  pick: (folder: string, kind: string) => boolean
): Promise<{ totals: Map<string, Totals>; lines: string[] }> {
  const totals = new Map<string, Totals>();
  let seed = 1;
  for (const [name, text] of corpusFiles('mermaid', '.mmd')) {
    seed++;
    const folder = name.split('/')[1] as string;
    const fresh = await drawDiagram({ source: text }, { worker: false });
    if (fresh?.status !== 'ready') continue;
    const kind = folder === 'messy' ? (fresh.doc.kind ?? 'flowchart') : folder;
    if (!pick(folder, kind)) continue;
    const r = await replay(text, seed);
    const t = totals.get(kind) ?? {
      files: 0,
      nodes: 0,
      moved: 0,
      most: 0,
      farthest: 0,
      drawings: 0,
      twice: [],
      covered: [],
    };
    totals.set(kind, {
      files: t.files + 1,
      nodes: t.nodes + r.nodes,
      moved: t.moved + r.moved,
      most: Math.max(t.most, r.most),
      farthest: Math.max(t.farthest, r.farthest),
      drawings: t.drawings + r.drawings,
      twice: [...t.twice, ...r.twice.map(x => `${name}: ${x}`)],
      covered: [...t.covered, ...r.covered.map(x => `${name}: ${x}`)],
    });
  }
  const lines = [...totals].map(
    ([kind, t]) =>
      `${kind}: ${t.files} files, ${t.drawings} drawings while arriving, ${t.nodes} nodes, ${t.moved} moved, at most ${t.most} times each, farthest ${t.farthest}, ${t.covered.length} labels over nodes`
  );
  return { totals, lines };
}

/** Fakes the frame clock for a replay. */
export function fakeFrames(): void {
  vi.useFakeTimers({
    toFake: ['requestAnimationFrame', 'cancelAnimationFrame'],
  });
}
