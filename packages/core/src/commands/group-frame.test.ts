import { describe, expect, it } from 'vitest';

import { describeDoc } from '../describe/describe';
import { toMermaid } from '../mermaid/write/to-mermaid';
import type { DiagramDoc, Id } from '../model/types';
import { createDiagramStore } from '../store/store';
import {
  elementStyle,
  frameSelection,
  group,
  setFrame,
  styleReach,
  styleSelection,
  ungroup,
} from './index';
import { lookup, parentOf, unitOf } from './model';
import { doc, pure, undoable } from './test-commands';

/* A group and a frame are two things: a group is not drawn and stands for
   what it holds; a frame is drawn, with a look and a title of its own. */

const LOOSE: DiagramDoc = doc({
  nodes: [
    { id: 'back', x: 0, y: 0, w: 600, h: 400, backdrop: true },
    { id: 'a', label: 'A', x: 40, y: 40, w: 100, h: 50 },
    { id: 'b', label: 'B', x: 240, y: 40, w: 100, h: 50 },
    { id: 'c', label: 'C', x: 440, y: 40, w: 100, h: 50 },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'bc', from: 'b', to: 'c' },
  ],
});

/* An undrawn group u holding a node, a frame f (with a member of its own)
   and a locked node; a loose frame k. */
const MIXED_DOC: DiagramDoc = doc({
  nodes: [
    { id: 'a', x: 0, y: 0, w: 100, h: 50, group: 'u' },
    { id: 'b', x: 200, y: 0, w: 100, h: 50, group: 'f' },
    { id: 'l', x: 400, y: 0, w: 100, h: 50, group: 'u', locked: true },
    { id: 'k1', x: 0, y: 300, w: 100, h: 50, group: 'k' },
  ],
  edges: [],
  groups: [
    { id: 'u', frame: false },
    { id: 'f', label: 'Inner', group: 'u' },
    { id: 'k', label: 'Loose' },
  ],
});

describe('group', () => {
  it('makes a group that is not drawn, and frameSelection a titled frame', () => {
    const g = pure(LOOSE, group, {}, { selection: ['back', 'a', 'b', 'c'] });
    expect(g.doc.groups).toEqual([{ id: 'g1', frame: false }]);
    expect(g.select).toEqual(['g1']);
    // Nothing new is drawn: the summary counts no group, and the members
    // are read together under the group's name.
    expect(describeDoc(g.doc).summary).toBe(describeDoc(LOOSE).summary);
    expect(describeDoc(g.doc).text).not.toMatch(/frame/i);
    const f = pure(LOOSE, frameSelection, {}, { selection: ['a', 'b'] });
    expect(f.doc.groups).toEqual([{ id: 'g1', label: 'Frame' }]);
    expect(describeDoc(f.doc).summary).toMatch(/1 group/);
  });

  it('still makes a frame when asked for one', () => {
    const g = pure(
      LOOSE,
      group,
      { group: { frame: true } },
      { selection: ['a', 'b'] }
    );
    expect(g.doc.groups).toEqual([{ id: 'g1', frame: true }]);
  });

  it('leaves documents with untitled frames as they are', () => {
    const old = doc({ ...LOOSE, groups: [{ id: 'g' }] });
    const s = createDiagramStore({ doc: old });
    expect(s.getState().doc).toBe(s.getState().doc);
    expect(JSON.stringify(s.getState().doc)).toBe(JSON.stringify(old));
  });

  it('is given back exactly by Ungroup, over many selections', () => {
    // A seeded walk over the units of a few documents.
    let seed = 7;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const docs = [LOOSE, MIXED_DOC];
    let ran = 0;
    for (let i = 0; i < 200; i++) {
      const d = docs[i % docs.length] as DiagramDoc;
      const pool: Id[] = [
        ...d.nodes.map(n => n.id),
        ...(d.groups ?? []).map(g => g.id),
        ...d.edges.map(e => e.id),
      ];
      const selection = pool.filter(() => rand() < 0.5);
      // Units from different levels are gathered into one level by
      // grouping, which Ungroup cannot know to undo; it is Undo's job.
      const parents = new Set(
        selection
          .filter(id => lookup(d, id)?.kind !== 'edge')
          .map(id => parentOf(d, unitOf(d, id, null)))
      );
      if (parents.size > 1) continue;
      const store = createDiagramStore({ doc: d });
      store.select(selection);
      const grouped = store.run(group, {});
      if (!grouped.ok || !grouped.changed) continue;
      ran++;
      const made = store.getState().selection;
      expect(made).toHaveLength(1);
      store.run(ungroup, {});
      // Removing the last group leaves an empty list, which means the same
      // as none; everything else comes back byte for byte.
      const { groups, ...rest } = store.getState().doc;
      const back = groups && groups.length > 0 ? { ...rest, groups } : rest;
      expect(JSON.stringify(back)).toBe(JSON.stringify(d));
    }
    expect(ran).toBeGreaterThan(40);
  });
});

describe('setFrame', () => {
  it('turns a group into a frame and back, each one undo step', () => {
    const g = pure(LOOSE, group, {}, { selection: ['a', 'b'] }).doc;
    const framed = undoable(g, setFrame, { frame: true }, ['g1']);
    expect(framed.doc.groups).toEqual([{ id: 'g1' }]);
    const back = undoable(framed.doc, setFrame, { frame: false }, ['g1']);
    expect(back.doc.groups).toEqual([{ id: 'g1', frame: false }]);
  });

  it('keeps title, style and bounds, and leaves locked and settled groups', () => {
    const f = doc({
      ...LOOSE,
      groups: [
        {
          id: 'f',
          label: 'T',
          style: { fill: 'teal' },
          x: 0,
          y: 0,
          w: 700,
          h: 500,
        },
        { id: 'z', locked: true },
      ],
      nodes: LOOSE.nodes.map(n => ({ ...n, group: n.id === 'c' ? 'z' : 'f' })),
    });
    const r = pure(f, setFrame, { ids: ['f', 'z'], frame: false });
    expect(r.doc.groups?.[0]).toEqual({ ...f.groups?.[0], frame: false });
    expect(r.doc.groups?.[1]).toEqual(f.groups?.[1]);
    expect(pure(f, setFrame, { ids: ['f'], frame: true }).ops).toEqual([]);
    // A member picked stands for the group round it.
    expect(pure(f, setFrame, { ids: ['a'], frame: false }).ops).toEqual([
      { op: 'update', id: 'f', set: { frame: false } },
    ]);
  });
});

describe('the style rule', () => {
  const skipLocked = (d: DiagramDoc) => (id: Id) =>
    [...d.nodes, ...(d.groups ?? [])].find(e => e.id === id)?.locked === true;

  it('reaches a frame alone and an undrawn group through what it holds', () => {
    expect(styleReach(MIXED_DOC, ['k'])).toEqual(['k']);
    // The frame inside the group stands for itself; the locked member is
    // left out.
    expect(styleReach(MIXED_DOC, ['u'], skipLocked(MIXED_DOC))).toEqual([
      'f',
      'a',
    ]);
    const locked = doc({
      ...MIXED_DOC,
      groups: [
        { id: 'u', frame: false, locked: true },
        ...(MIXED_DOC.groups ?? []).slice(1),
      ],
    });
    expect(styleReach(locked, ['u'], skipLocked(locked))).toEqual([]);
  });

  it('styles what it reaches and nothing else', () => {
    const r = pure(MIXED_DOC, styleSelection, {
      ids: ['u', 'k'],
      style: { color: 'rose', shape: 'circle' },
    });
    const node = (id: Id) => r.doc.nodes.find(n => n.id === id);
    const grp = (id: Id) => r.doc.groups?.find(g => g.id === id);
    expect(grp('k')?.style).toEqual({ color: 'rose' });
    expect(grp('f')?.style).toEqual({ color: 'rose' });
    expect(grp('u')?.style).toBeUndefined();
    expect(node('a')).toMatchObject({
      style: { color: 'rose' },
      shape: 'circle',
    });
    expect(node('b')?.style).toBeUndefined();
    expect(node('k1')?.style).toBeUndefined();
    expect(node('l')?.style).toBeUndefined();
    // A host that wants a frame's members styled names them.
    const members = pure(MIXED_DOC, styleSelection, {
      ids: ['k', 'k1'],
      style: { fill: 'amber' },
    });
    expect(members.doc.nodes.find(n => n.id === 'k1')?.style).toEqual({
      fill: 'amber',
    });
  });

  it('copies no look from an undrawn group, and a frame’s own', () => {
    expect(elementStyle(MIXED_DOC, 'u')).toBeNull();
    expect(elementStyle(MIXED_DOC, 'k')).toMatchObject({ color: null });
    expect(elementStyle(MIXED_DOC, 'k')).not.toHaveProperty('shape');
  });
});

describe('Mermaid', () => {
  it('writes an undrawn group as a subgraph and says so', () => {
    const g = pure(LOOSE, group, {}, { selection: ['a', 'b'] }).doc;
    const out = toMermaid({ ...g, kind: 'flowchart' });
    expect(out.text).toMatch(/subgraph/);
    expect(out.warnings.map(w => w.message).join('\n')).toMatch(
      /not drawn as a frame/
    );
    const f = pure(LOOSE, frameSelection, {}, { selection: ['a', 'b'] }).doc;
    const framed = toMermaid({ ...f, kind: 'flowchart' });
    expect(framed.warnings.map(w => w.message).join('\n')).not.toMatch(
      /not drawn as a frame/
    );
  });
});
