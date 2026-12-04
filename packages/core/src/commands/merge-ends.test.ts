import { describe, expect, it } from 'vitest';
import type { DiagramDoc, DiagramEdge } from '../model/types';
import { createDiagramStore } from '../store';
import { policyRefusal, runUnderPolicy } from '../store/gate';
import { mergeEnds, mergeRefusal, separateEnds, separateRefusal } from './ends';
import { contextFor } from './model';
import { OPEN_POLICY } from './policy';
import { doc, pure, undoable } from './test-commands';

/* Putting the ends of several lines on one point of a node, so like lines
   run in as one, and taking them off it again. */

/** Three boxes on the left with a line each into the box on the right. */
function lines(...edges: Partial<DiagramEdge>[]): DiagramDoc {
  return doc({
    nodes: [
      { id: 'a', x: 0, y: 0, w: 100, h: 40 },
      { id: 'b', x: 0, y: 200, w: 100, h: 40 },
      { id: 'c', x: 0, y: 400, w: 100, h: 40 },
      { id: 't', x: 400, y: 200, w: 120, h: 60 },
    ],
    edges: edges.map((e, i) => ({
      id: ['at', 'bt', 'ct'][i],
      from: ['a', 'b', 'c'][i],
      to: 't',
      ...e,
    })),
  });
}

function edge(d: DiagramDoc, id: string): DiagramEdge {
  const e = d.edges.find(x => x.id === id);
  if (!e) throw new Error(`no edge ${id}`);
  return e;
}

const run = (
  d: DiagramDoc,
  ids: string[],
  extra: Record<string, unknown> = {}
) => pure(d, mergeEnds, { ids, ...extra }).doc;

describe('mergeEnds', () => {
  it("puts the second line on the first one's side and place", () => {
    const after = run(lines({ toPort: 'left', toAt: 0.3 }, {}), ['at', 'bt']);
    expect(edge(after, 'bt')).toMatchObject({ toPort: 'left', toAt: 0.3 });
    expect(edge(after, 'at')).toMatchObject({ toPort: 'left', toAt: 0.3 });
  });

  it('merges a third line onto the same point', () => {
    const two = run(lines({ toPort: 'top', toAt: 0.5 }, {}, {}), ['at', 'bt']);
    const three = run(two, ['bt', 'ct']);
    expect(edge(three, 'ct')).toMatchObject({ toPort: 'top', toAt: 0.5 });
  });

  it('takes the first line given as the anchor', () => {
    const d = lines(
      { toPort: 'left', toAt: 0.3 },
      { toPort: 'top', toAt: 0.8 }
    );
    expect(edge(run(d, ['bt', 'at']), 'at')).toMatchObject({
      toPort: 'top',
      toAt: 0.8,
    });
  });

  it('gives a side with no place the middle, unless the ends merge there by themselves', () => {
    const arrows = run(lines({ toPort: 'left' }, {}), ['at', 'bt']);
    expect(edge(arrows, 'at')).toMatchObject({ toPort: 'left', toAt: 0.5 });
    expect(edge(arrows, 'bt')).toMatchObject({ toPort: 'left', toAt: 0.5 });
    const tail = { toHead: 'none', fromHead: 'solid' } as const;
    const tails = run(lines({ ...tail, toPort: 'left' }, tail), ['at', 'bt']);
    expect(edge(tails, 'bt').toPort).toBe('left');
    expect(edge(tails, 'bt').toAt).toBeUndefined();
    expect(edge(tails, 'at').toAt).toBeUndefined();
  });

  it('gives an end with no side the side facing its other end, from the boxes drawn or the document', () => {
    const d = lines({}, {});
    const after = run(d, ['bt', 'at']);
    // B, the anchor, is level with T and to its left.
    expect(edge(after, 'at')).toMatchObject({ toPort: 'left', toAt: 0.5 });
    expect(edge(after, 'bt')).toMatchObject({ toPort: 'left', toAt: 0.5 });
    const drawn = run(d, ['at', 'bt'], {
      boxes: { a: { x: 400, y: -400, w: 100, h: 40 } },
    });
    expect(edge(drawn, 'at').toPort).toBe('top');
  });

  it('without a box there is no side, and says so', () => {
    const d = lines({}, {});
    const loose = { ...d, nodes: d.nodes.map(n => ({ id: n.id })) };
    const ctx = contextFor(loose as DiagramDoc);
    expect(mergeEnds(ctx, { ids: ['at', 'bt'] }).ops).toEqual([]);
    expect(mergeRefusal(ctx, { ids: ['at', 'bt'] })).toBe('no-side');
  });

  it('leaves lines that differ alone, with the reason', () => {
    const d = lines({ toPort: 'left', toAt: 0.3 }, { dash: true });
    const ctx = contextFor(d);
    expect(mergeEnds(ctx, { ids: ['at', 'bt'] }).ops).toEqual([]);
    expect(mergeRefusal(ctx, { ids: ['at', 'bt'] })).toBe('dash');
    // The alike third still merges.
    const after = run(
      lines({ toPort: 'left', toAt: 0.3 }, { dash: true }, {}),
      ['at', 'bt', 'ct']
    );
    expect(edge(after, 'bt').toPort).toBeUndefined();
    expect(edge(after, 'ct')).toMatchObject({ toPort: 'left', toAt: 0.3 });
  });

  it('leaves locked lines alone, and a line into a locked node still merges', () => {
    const d = lines({ toPort: 'left', toAt: 0.3 }, { locked: true });
    const ctx = contextFor(d);
    expect(mergeEnds(ctx, { ids: ['at', 'bt'] }).ops).toEqual([]);
    expect(mergeRefusal(ctx, { ids: ['at', 'bt'] })).toBe('locked');
    const locked = lines({ toPort: 'left', toAt: 0.3 }, {});
    const t = locked.nodes.find(n => n.id === 't');
    if (t) t.locked = true;
    expect(edge(run(locked, ['at', 'bt']), 'bt').toAt).toBe(0.3);
  });

  it('gives its reasons for one line and for lines on no shared node', () => {
    const d = lines({ toPort: 'left', toAt: 0.3 }, {});
    expect(mergeRefusal(contextFor(d), { ids: ['at'] })).toBe('one-line');
    const apart = doc({
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
      edges: [
        { id: 'ab', from: 'a', to: 'b' },
        { id: 'cd', from: 'c', to: 'd' },
      ],
    });
    expect(mergeRefusal(contextFor(apart), { ids: ['ab', 'cd'] })).toBe(
      'no-shared-node'
    );
    expect(mergeRefusal(contextFor(d), { ids: ['at', 'bt'] })).toBeNull();
  });

  it('gives no ops with connect off', () => {
    const ctx = contextFor(lines({ toPort: 'left', toAt: 0.3 }, {}), {
      policy: { ...OPEN_POLICY, abilities: { connect: false } },
    });
    expect(runUnderPolicy(ctx, mergeEnds, { ids: ['at', 'bt'] }).ops).toEqual(
      []
    );
    expect(mergeRefusal(ctx, { ids: ['at', 'bt'] })).toBe('off');
    expect(policyRefusal(ctx, mergeEnds, { ids: ['at', 'bt'] })).toMatchObject({
      by: 'ability',
      ability: 'connect',
    });
  });

  it('asks canConnect for each end it moves, and runs on the lines allowed', () => {
    const d = lines({ toPort: 'left', toAt: 0.3 }, {}, {});
    const policy = {
      ...OPEN_POLICY,
      canConnect: ({ from }: { from: { id: string } }) =>
        from.id === 'b' ? { allowed: false, reason: 'Not from b' } : true,
    };
    const ctx = contextFor(d, { policy });
    const out = runUnderPolicy(ctx, mergeEnds, { ids: ['at', 'bt', 'ct'] });
    expect(out.ops.map(op => (op as { id: string }).id)).toEqual(['ct']);
    expect(policyRefusal(ctx, mergeEnds, { ids: ['at', 'bt'] })).toMatchObject({
      by: 'canConnect',
      reason: 'Not from b',
    });
  });

  it('is one undo step on the selection', () => {
    undoable(lines({ toPort: 'left', toAt: 0.3 }, {}), mergeEnds, {}, [
      'at',
      'bt',
    ]);
  });
});

describe('separateEnds', () => {
  const merged = lines(
    { toPort: 'left', toAt: 0.3 },
    { toPort: 'left', toAt: 0.3 },
    { toPort: 'left', toAt: 0.3 }
  );

  it('gives one end its place back and keeps its side', () => {
    const after = pure(merged, separateEnds, { ids: ['bt'] }).doc;
    expect(edge(after, 'bt').toPort).toBe('left');
    expect(edge(after, 'bt').toAt).toBeUndefined();
    expect(edge(after, 'at').toAt).toBe(0.3);
  });

  it('separates every line given, and only the end named', () => {
    const all = pure(merged, separateEnds, { ids: ['at', 'bt', 'ct'] }).doc;
    expect(all.edges.every(e => e.toAt === undefined)).toBe(true);
    const from = pure(merged, separateEnds, { ids: ['at'], end: 'from' });
    expect(from.ops).toEqual([]);
  });

  it('leaves a named port and an end that merges by itself, with their reasons', () => {
    const port = lines({ toPort: 'in' }, { toPort: 'in' });
    const ctx = contextFor(port);
    expect(separateEnds(ctx, { ids: ['at'] }).ops).toEqual([]);
    expect(separateRefusal(ctx, { ids: ['at'] })).toBe('named-port');
    const tail = { toHead: 'none', fromHead: 'solid', toPort: 'left' } as const;
    const tails = contextFor(lines(tail, tail));
    expect(separateRefusal(tails, { ids: ['at'] })).toBe('by-itself');
    const alone = contextFor(lines({ toPort: 'left', toAt: 0.3 }, {}));
    expect(separateRefusal(alone, { ids: ['at'] })).toBe('not-merged');
    expect(separateRefusal(contextFor(merged), { ids: ['at'] })).toBeNull();
  });

  it('is one undo step', () => {
    const store = createDiagramStore({ doc: merged });
    store.select(['at', 'bt']);
    expect(store.run(separateEnds, {})).toMatchObject({ changed: true });
    expect(store.getState().history.undo).toHaveLength(1);
    expect(store.getState().history.undo[0]?.name.command).toBe('separateEnds');
  });
});
