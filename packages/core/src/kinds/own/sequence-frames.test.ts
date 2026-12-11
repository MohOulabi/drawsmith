/* A lifeline taken into a frame round lifelines (a Mermaid `box`) and out
   of one, with no browser: by a drag, where the drop decides, and by the
   arrow keys, where a step across a frame's edge takes it in or out
   first. Frames stay whole, and a frame left with no lifeline goes. */

import { describe, expect, it } from 'vitest';
import { moveLifeline } from '../../commands/sequence';
import { testKind } from '../../kind-kit/test';
import type { DiagramDoc } from '../../model/types';
import { createDiagramStore } from '../../store/store';
import { sequence } from './sequence';

const DOC: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  groups: [{ id: 'shop', label: 'Shop' }],
  nodes: [
    { id: 'a', label: 'Ann', shape: 'lifeline' },
    { id: 'b', label: 'Bo', shape: 'lifeline', group: 'shop' },
    { id: 'c', label: 'Cy', shape: 'lifeline', group: 'shop' },
    { id: 'd', label: 'Di', shape: 'lifeline' },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', label: 'Hello', variant: 'message' },
    { id: 'm1', from: 'c', to: 'd', label: 'Pay', variant: 'message' },
  ],
};

const boxes = {
  a: { x: 0, y: 0, w: 100, h: 40, stem: 300 },
  b: { x: 200, y: 0, w: 100, h: 40, stem: 300 },
  c: { x: 400, y: 0, w: 100, h: 40, stem: 300 },
  d: { x: 600, y: 0, w: 100, h: 40, stem: 300 },
};

const kind = (doc: DiagramDoc = DOC, selection: string[] = []) =>
  testKind(sequence, { doc, selection, boxes });

/** A drag of lifeline `id`'s header so its middle ends at `x`. */
const to = (id: keyof typeof boxes, x: number) => {
  const b = boxes[id];
  const from = { x: b.x + b.w / 2, y: 10 };
  return { from, at: { x, y: 10 } };
};

const order = (doc: DiagramDoc) =>
  doc.nodes.filter(n => n.shape === 'lifeline').map(n => n.id);
const frameOf = (doc: DiagramDoc, id: string) =>
  doc.nodes.find(n => n.id === id)?.group;

describe('a lifeline dragged into or out of a frame', () => {
  it('joins the frame it is dropped between two lifelines of, outlined', () => {
    const t = kind();
    expect(t.land('lifeline', to('d', 350), ['d'])).toMatchObject({
      run: { command: 'moveLifeline', args: { id: 'd', into: 'shop' } },
      into: 'shop',
    });
    const after = t.drop('lifeline', to('d', 350), ['d']).doc;
    expect(order(after)).toEqual(['a', 'b', 'd', 'c']);
    expect(frameOf(after, 'd')).toBe('shop');
  });

  it('at a frame edge joins it over its lifelines and stays out beyond them', () => {
    const t = kind();
    const inside = t.land('lifeline', to('a', 480), ['a']);
    expect(inside).toMatchObject({ run: { args: { into: 'shop' } } });
    expect(inside?.into).toBe('shop');
    const beyond = t.land('lifeline', to('a', 530), ['a']);
    expect(beyond?.run).toMatchObject({ args: { id: 'a' } });
    expect(JSON.stringify(beyond?.run)).not.toContain('into');
    expect(beyond?.into).toBeUndefined();
  });

  it('leaves its frame when dropped outside it, with no outline', () => {
    const t = kind();
    const out = t.land('lifeline', to('b', 150), ['b']);
    expect(out).toMatchObject({ run: { args: { id: 'b', into: null } } });
    expect(out?.into).toBeUndefined();
    const after = t.drop('lifeline', to('b', 150), ['b']).doc;
    expect(order(after)).toEqual(['a', 'b', 'c', 'd']);
    expect(frameOf(after, 'b')).toBeUndefined();
    expect(frameOf(after, 'c')).toBe('shop');
  });

  it('keeps its frame moving within it, outlined', () => {
    const land = kind().land('lifeline', to('b', 470), ['b']);
    expect(JSON.stringify(land?.run)).not.toContain('into');
    expect(land?.into).toBe('shop');
  });

  it('keeps a frame it is alone in, and the frame goes when it joins another', () => {
    const solo: DiagramDoc = {
      ...DOC,
      groups: [...(DOC.groups ?? []), { id: 'bank', label: 'Bank' }],
      nodes: DOC.nodes.map(n => (n.id === 'd' ? { ...n, group: 'bank' } : n)),
    };
    const t = kind(solo);
    const alone = t.land('lifeline', to('d', 50), ['d']);
    expect(JSON.stringify(alone?.run)).not.toContain('into');
    expect(alone?.into).toBe('bank');
    const after = t.drop('lifeline', to('d', 350), ['d']).doc;
    expect(frameOf(after, 'd')).toBe('shop');
    expect(after.groups?.map(g => g.id)).toEqual(['shop']);
  });
});

describe('a lifeline stepped across a frame edge by the keys', () => {
  const stepped = (id: string, way: 'left' | 'right', doc = DOC) => {
    const t = kind(doc, [id]);
    const step = t.step('lifeline', way, [id]);
    const run = step?.run as { args: object } | undefined;
    return run ? t.run('moveLifeline', run.args).doc : doc;
  };

  it('leaves the frame where it stands at its edge', () => {
    const left = stepped('b', 'left');
    expect(order(left)).toEqual(['a', 'b', 'c', 'd']);
    expect(frameOf(left, 'b')).toBeUndefined();
    const right = stepped('c', 'right');
    expect(order(right)).toEqual(['a', 'b', 'c', 'd']);
    expect(frameOf(right, 'c')).toBeUndefined();
  });

  it('joins the frame beside it where it stands, then goes along inside', () => {
    const joined = stepped('a', 'right');
    expect(order(joined)).toEqual(['a', 'b', 'c', 'd']);
    expect(frameOf(joined, 'a')).toBe('shop');
    const along = stepped('a', 'right', joined);
    expect(order(along)).toEqual(['b', 'a', 'c', 'd']);
    expect(frameOf(along, 'a')).toBe('shop');
  });

  it('goes a place along between lifelines of no frame', () => {
    const plain: DiagramDoc = {
      ...DOC,
      groups: [],
      nodes: DOC.nodes.map(({ group: _g, ...n }) => n),
    };
    expect(order(stepped('a', 'right', plain))).toEqual(['b', 'a', 'c', 'd']);
  });
});

describe('moveLifeline into a frame', () => {
  it('is one step named for the frame it joined or left', () => {
    const store = createDiagramStore({ doc: DOC });
    store.run(moveLifeline, { id: 'd', index: 2, into: 'shop' });
    store.run(moveLifeline, { id: 'b', index: 1, into: null });
    expect(store.getState().history.undo.map(s => s.name)).toEqual([
      {
        command: 'moveLifeline',
        ids: ['b'],
        names: ['Bo', 'Shop'],
        value: 'left',
      },
      {
        command: 'moveLifeline',
        ids: ['d'],
        names: ['Di', 'Shop'],
        value: 'joined',
      },
    ]);
    store.undo();
    store.undo();
    expect(store.getState().doc).toEqual(DOC);
  });

  it('passes over a group that is no frame of its diagram', () => {
    const store = createDiagramStore({ doc: DOC });
    store.run(moveLifeline, { id: 'a', into: 'nowhere' });
    expect(store.getState().doc).toBe(DOC);
  });
});
