import { describe, expect, it } from 'vitest';

import { matchSize, resize, resizeBy, resizeQuestion } from './geometry';
import { contextFor } from './model';
import { resizeSelection } from './resize-selection';
import { doc } from './test-commands';

/* What the host's `onResize` is asked about each resize command, and the
   boxes it answers written in the command's place: the question is the
   command's own plan, so what is asked is what would be written. */

const PICTURE = doc({
  nodes: [
    { id: 'a', x: 0, y: 0, w: 100, h: 40, label: 'A' },
    { id: 'b', x: 200, y: 0, w: 60, h: 60, label: 'B' },
    { id: 't', x: 400, y: 0, w: 100, h: 40, label: 'T', angle: 30 },
    { id: 'l', x: 600, y: 0, w: 80, h: 40, label: 'L', locked: true },
  ],
  edges: [{ id: 'e', from: 'a', to: 'b', waypoints: [{ x: 150, y: 100 }] }],
});

const ctx = contextFor(PICTURE);

describe('resizeQuestion', () => {
  it('asks about resize with the box it has and the box it is given', () => {
    const to = { x: 0, y: 0, w: 140, h: 50 };
    expect(resizeQuestion(ctx, 'resize', { id: 'a', box: to })).toEqual({
      ids: ['a'],
      from: { a: { x: 0, y: 0, w: 100, h: 40 } },
      to: { a: to },
      doc: PICTURE,
    });
  });

  it('takes the box a drag had at the press as where it started', () => {
    const q = resizeQuestion(ctx, 'resize', {
      id: 'a',
      box: { x: 0, y: 0, w: 140, h: 50 },
      from: { x: 0, y: 0, w: 90, h: 40 },
    });
    expect(q?.from.a).toEqual({ x: 0, y: 0, w: 90, h: 40 });
  });

  it('asks about resizeBy and matchSize for each node that changes, its corner kept', () => {
    const by = resizeQuestion(ctx, 'resizeBy', {
      ids: ['a', 'b', 'l'],
      by: { x: 10, y: 0 },
    });
    expect(by?.ids).toEqual(['a', 'b']);
    expect(by?.to.b).toEqual({ x: 200, y: 0, w: 70, h: 60 });
    const match = resizeQuestion(ctx, 'matchSize', { ids: ['a', 'b'] });
    expect(match?.ids).toEqual(['b']);
    expect(match?.to.b).toEqual({ x: 200, y: 0, w: 100, h: 40 });
  });

  it('asks about a turned node by its own box, the place that keeps its corner drawn', () => {
    const q = resizeQuestion(ctx, 'resizeBy', {
      ids: ['t'],
      by: { x: 20, y: 0 },
    });
    const run = resizeBy(ctx, { ids: ['t'], by: { x: 20, y: 0 } });
    const set = (run.ops[0] as { set: Record<string, number> }).set;
    expect(q?.from.t).toEqual({ x: 400, y: 0, w: 100, h: 40 });
    expect(q?.to.t).toEqual({ x: set.x, y: set.y, w: 120, h: 40 });
  });

  it('asks about resizeSelection for each part it scales', () => {
    const q = resizeQuestion(ctx, 'resizeSelection', {
      ids: ['a', 'b'],
      to: { x: 0, y: 0, w: 520, h: 120 },
    });
    expect(q?.ids).toEqual(['a', 'b']);
    expect(q?.from.b).toEqual({ x: 200, y: 0, w: 60, h: 60 });
    expect(q?.to.b).toEqual({ x: 400, y: 0, w: 120, h: 120 });
  });

  it('asks nothing of other commands, of changes to no box, or of locked nodes', () => {
    expect(resizeQuestion(ctx, 'moveBy', { by: { x: 1, y: 0 } })).toBe(
      undefined
    );
    expect(
      resizeQuestion(ctx, 'resize', {
        id: 'a',
        box: { x: 0, y: 0, w: 100, h: 40 },
      })
    ).toBe(undefined);
    expect(
      resizeQuestion(ctx, 'resize', {
        id: 'l',
        box: { x: 0, y: 0, w: 10, h: 10 },
      })
    ).toBe(undefined);
    expect(resizeQuestion(ctx, 'resize', undefined)).toBe(undefined);
    expect(resizeQuestion(ctx, 'resizeSelection', { ids: ['a'] })).toBe(
      undefined
    );
  });
});

describe('answered boxes', () => {
  it('are written by resize in place of the box given', () => {
    const out = resize(ctx, {
      id: 'a',
      box: { x: 0, y: 0, w: 140, h: 50 },
      answered: { a: { x: 0, y: 0, w: 120, h: 40 } },
    });
    expect(out.ops[0]).toEqual({
      op: 'update',
      id: 'a',
      set: { x: 0, y: 0, w: 120, h: 40 },
    });
  });

  it('are written by resizeBy and matchSize for the nodes they name, the rest as their own', () => {
    const out = resizeBy(ctx, {
      ids: ['a', 'b'],
      by: { x: 10, y: 10 },
      answered: { b: { x: 200, y: 0, w: 80, h: 80 } },
    });
    expect(out.ops.slice(0, 2)).toEqual([
      { op: 'update', id: 'a', set: { w: 110, h: 50 } },
      { op: 'update', id: 'b', set: { x: 200, y: 0, w: 80, h: 80 } },
    ]);
    const match = matchSize(ctx, {
      ids: ['a', 'b'],
      answered: { b: { x: 210, y: 0, w: 100, h: 50 } },
    });
    expect(match.ops[0]).toEqual({
      op: 'update',
      id: 'b',
      set: { x: 210, y: 0, w: 100, h: 50 },
    });
  });

  it('are written by resizeSelection, and a box it answers as it stands writes nothing', () => {
    const out = resizeSelection(ctx, {
      ids: ['a', 'b'],
      to: { x: 0, y: 0, w: 520, h: 120 },
      answered: {
        a: { x: 0, y: 0, w: 100, h: 40 },
        b: { x: 400, y: 0, w: 120, h: 80 },
      },
    });
    const updates = out.ops.filter(
      o => o.op === 'update' && (o.id === 'a' || o.id === 'b')
    );
    expect(updates).toEqual([
      { op: 'update', id: 'b', set: { x: 400, y: 0, w: 120, h: 80 } },
    ]);
  });
});
