import { describe, expect, it } from 'vitest';

import type { DiagramDoc, DiagramEdge } from '../model/types';
import {
  autoLayout,
  autoLayoutRequest,
  autoLayoutSelection,
} from './auto-layout';
import { contextFor } from './model';
import { doc, pure, undoable } from './test-commands';

/* Auto layout keeps the place of a line end merged there with others, and
   gives back every other place as before. */

const up = (id: string, from: string, at: number, more = {}) => ({
  id,
  from,
  to: 'd',
  toPort: 'bottom' as const,
  toAt: at,
  ...more,
});

/** Four arrows into the bottom of d: a and b at 0.3, c and e at 0.7. */
function fourInto(edges: DiagramEdge[], more: Partial<DiagramDoc> = {}) {
  return doc({
    nodes: [
      { id: 'd', label: 'D', x: 200, y: 0 },
      { id: 'a', label: 'A', x: 0, y: 300 },
      { id: 'b', label: 'B', x: 150, y: 300 },
      { id: 'c', label: 'C', x: 300, y: 300 },
      { id: 'e', label: 'E', x: 450, y: 300 },
    ],
    edges,
    ...more,
  });
}

const FOUR = [
  up('ad', 'a', 0.3),
  up('bd', 'b', 0.3),
  up('cd', 'c', 0.7),
  up('ed', 'e', 0.7),
];

const PLACES = {
  d: { x: 220, y: 0 },
  a: { x: 0, y: 260 },
  b: { x: 160, y: 260 },
  c: { x: 320, y: 260 },
  e: { x: 480, y: 260 },
};

const edge = (d: DiagramDoc, id: string) => d.edges.find(e => e.id === id);

describe('Auto layout and merged ends', () => {
  it('keeps two merges on one side as two', () => {
    const before = fourInto(FOUR);
    const r = pure(before, autoLayout, { places: PLACES });
    for (const e of FOUR) expect(edge(r.doc, e.id)).toEqual(e);
    const asked = autoLayoutRequest(contextFor(before), true)?.doc;
    for (const e of FOUR) expect(asked && edge(asked, e.id)).toEqual(e);
    undoable(before, autoLayout, { places: PLACES });
  });

  it('gives back the place of an end left alone when its partner goes', () => {
    // b's line is deleted: a is alone at 0.3, c and e still merge.
    const before = fourInto(FOUR.filter(e => e.id !== 'bd'));
    const r = pure(before, autoLayout, { places: PLACES });
    expect(edge(r.doc, 'ad')).toEqual({
      id: 'ad',
      from: 'a',
      to: 'd',
      toPort: 'bottom',
    });
    expect(edge(r.doc, 'cd')?.toAt).toBe(0.7);
    expect(edge(r.doc, 'ed')?.toAt).toBe(0.7);
    const asked = autoLayoutRequest(contextFor(before), true)?.doc;
    expect(asked && edge(asked, 'ad')?.toAt).toBeUndefined();
    expect(asked && edge(asked, 'cd')?.toAt).toBe(0.7);
  });

  it('keeps only the merged place, giving back bends and the far place', () => {
    const before = fourInto([
      up('ad', 'a', 0.3, {
        fromPort: 'top',
        fromAt: 0.2,
        labelAt: 0.4,
      }),
      up('bd', 'b', 0.3),
    ]);
    const r = pure(before, autoLayout, { places: PLACES });
    expect(edge(r.doc, 'ad')).toEqual({
      id: 'ad',
      from: 'a',
      to: 'd',
      fromPort: 'top',
      toPort: 'bottom',
      toAt: 0.3,
    });
  });

  it('does not count unlike ends as merged', () => {
    const before = fourInto([
      up('ad', 'a', 0.3),
      up('bd', 'b', 0.3, { dash: true }),
    ]);
    const r = pure(before, autoLayout, { places: PLACES });
    expect(edge(r.doc, 'ad')?.toAt).toBeUndefined();
    expect(edge(r.doc, 'bd')?.toAt).toBeUndefined();
  });

  it('leaves a locked line as it is', () => {
    const locked = { ...up('ad', 'a', 0.3), locked: true, labelAt: 0.4 };
    const before = fourInto([locked, up('cd', 'c', 0.6)]);
    const r = pure(before, autoLayout, { places: PLACES });
    expect(edge(r.doc, 'ad')).toEqual(locked);
    expect(edge(r.doc, 'cd')?.toAt).toBeUndefined();
  });

  it('keeps a merge when a selection is laid out', () => {
    const before = fourInto(FOUR);
    const r = pure(
      before,
      autoLayoutSelection,
      { places: PLACES },
      { selection: ['a', 'b', 'd'] }
    );
    expect(edge(r.doc, 'ad')?.toAt).toBe(0.3);
    expect(edge(r.doc, 'bd')?.toAt).toBe(0.3);
    const asked = autoLayoutRequest(
      contextFor(before, { selection: ['a', 'b', 'd'] }),
      false
    )?.doc;
    expect(asked && edge(asked, 'ad')?.toAt).toBe(0.3);
  });

  it('gives every place back where a tree draws the lines', () => {
    // An org chart's parent with two lines out of one point of its side.
    const down = (id: string, to: string) => ({
      id,
      from: 'd',
      to,
      fromPort: 'bottom' as const,
      fromAt: 0.5,
    });
    const before = fourInto([down('da', 'a'), down('db', 'b')], {
      kind: 'org',
    });
    const r = pure(before, autoLayout, { places: PLACES });
    expect(edge(r.doc, 'da')?.fromAt).toBeUndefined();
    expect(edge(r.doc, 'db')?.fromAt).toBeUndefined();
    // The same lines in a layered diagram keep their place.
    const layered = pure(fourInto(before.edges), autoLayout, {
      places: PLACES,
    });
    expect(edge(layered.doc, 'da')?.fromAt).toBe(0.5);
  });
});
