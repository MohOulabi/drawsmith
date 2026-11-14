import { describe, expect, it } from 'vitest';
import { describeDoc } from '../describe/describe';
import type { DiagramDoc, DiagramNode } from '../model/types';
import { createDiagramStore } from '../store/store';
import { autoLayoutRequest } from './auto-layout';
import { setBackdrop } from './elements';
import { duplicate, paste } from './insert';
import { contextFor } from './model';
import { sendToBack } from './structure';
import { elementStyle } from './style';
import { doc, pure, undoable } from './test-commands';
import { canTidy, tidy } from './tidy';

const node = (d: DiagramDoc, id: string) =>
  d.nodes.find(n => n.id === id) as DiagramNode;

/* A node, a second one, an undrawn group holding a third and a frame
   holding a fourth; an edge between the first two. */
const DOC: DiagramDoc = doc({
  nodes: [
    { id: 'a', x: 0, y: 0, w: 100, h: 40 },
    { id: 'b', x: 200, y: 0, w: 100, h: 40 },
    { id: 'c', x: 0, y: 200, w: 100, h: 40, group: 'loose' },
    { id: 'd', x: 400, y: 200, w: 100, h: 40, group: 'frame' },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
  groups: [
    { id: 'loose', frame: false },
    { id: 'frame', label: 'Frame' },
  ],
});

describe('setBackdrop', () => {
  it('sends the selection behind the lines, as one undo step', () => {
    const out = undoable(DOC, setBackdrop, {}, ['a', 'b']).doc;
    expect(node(out, 'a').backdrop).toBe(true);
    expect(node(out, 'b').backdrop).toBe(true);
  });

  it('turns over: in front again when all of them are behind', () => {
    const behind = pure(DOC, setBackdrop, { ids: ['a'] }).doc;
    const front = pure(behind, setBackdrop, { ids: ['a'] }).doc;
    expect(node(front, 'a').backdrop).toBeUndefined();
    expect(JSON.stringify(front)).toBe(JSON.stringify(DOC));
    // One that is not yet behind sends both behind.
    const both = pure(behind, setBackdrop, { ids: ['a', 'b'] }).doc;
    expect([node(both, 'a').backdrop, node(both, 'b').backdrop]).toEqual([
      true,
      true,
    ]);
  });

  it('takes an explicit way and changes nothing that is already so', () => {
    expect(pure(DOC, setBackdrop, { ids: ['a'], backdrop: false }).ops).toEqual(
      []
    );
    const out = pure(DOC, setBackdrop, { ids: ['a'], backdrop: true }).doc;
    expect(pure(out, setBackdrop, { ids: ['a'], backdrop: true }).ops).toEqual(
      []
    );
  });

  it('acts on the nodes inside an undrawn group, not on a frame or an edge', () => {
    const r = pure(DOC, setBackdrop, { ids: ['loose', 'frame', 'ab'] });
    expect(r.ops).toEqual([{ op: 'update', id: 'c', set: { backdrop: true } }]);
  });

  it('does nothing in a sequence diagram, which ignores it', () => {
    const seq = doc({
      kind: 'sequence',
      nodes: [
        { id: 'p', shape: 'lifeline' },
        { id: 'n', shape: 'note' },
      ],
    });
    expect(pure(seq, setBackdrop, { ids: ['p', 'n'] }).ops).toEqual([]);
  });

  it('is not changed by sending the rearmost backdrop to the back', () => {
    const behind = pure(DOC, setBackdrop, { ids: ['b'] }).doc;
    expect(pure(behind, sendToBack, { ids: ['b'] }).ops).toEqual([]);
  });

  it('is kept by duplicate', () => {
    const behind = pure(DOC, setBackdrop, { ids: ['a'] }).doc;
    const out = pure(behind, duplicate, { ids: ['a'] }).doc;
    const copies = out.nodes.filter(n => n.backdrop);
    expect(copies.length).toBe(2);
  });

  it('is kept by paste, and is not part of a style', () => {
    const behind = pure(DOC, setBackdrop, { ids: ['a'] }).doc;
    const a = node(behind, 'a');
    const out = pure(behind, paste, {
      elements: { nodes: [a], edges: [], groups: [] },
    }).doc;
    expect(out.nodes.filter(n => n.backdrop).length).toBe(2);
    expect(JSON.stringify(elementStyle(behind, 'a'))).not.toContain('backdrop');
  });

  it('is a node to select all and to the description', () => {
    const behind = pure(DOC, setBackdrop, { ids: ['a'] }).doc;
    const store = createDiagramStore({ doc: behind });
    store.selectAll();
    expect(store.getState().selection).toContain('a');
    expect(describeDoc(behind).nodes.map(n => n.id)).toContain('a');
  });

  it('names its step in history with what it left', () => {
    const store = createDiagramStore({ doc: DOC });
    store.run(setBackdrop, { ids: ['a'] });
    expect(store.getState().history.undo[0]?.name).toMatchObject({
      command: 'setBackdrop',
      value: true,
    });
  });
});

describe('what leaves a backdrop where it is', () => {
  const behind = pure(DOC, setBackdrop, { ids: ['b'] }).doc;

  it('Tidy up moves none and keeps nothing clear of one', () => {
    const crooked = doc({
      nodes: [
        { id: 'sheet', x: -50, y: -50, w: 600, h: 400, backdrop: true },
        { id: 'a', x: 0, y: 0, w: 100, h: 40 },
        { id: 'b', x: 160, y: 6, w: 100, h: 40 },
      ],
    });
    const out = pure(crooked, tidy, {}).doc;
    expect(node(out, 'sheet')).toEqual(node(crooked, 'sheet'));
    expect(node(out, 'b').y).toBe(0);
    const lone = doc({
      nodes: [{ id: 'sheet', x: 0, y: 0, w: 10, h: 10, backdrop: true }],
    });
    expect(canTidy(contextFor(lone), true)).toBe(false);
  });

  it('Auto layout pins it', () => {
    const r = autoLayoutRequest(contextFor(behind), true);
    expect(r?.nodes).toEqual(['a', 'c', 'd']);
    expect(r?.pinned).toEqual(['b']);
    expect(node(r?.doc as DiagramDoc, 'b')).toMatchObject({ x: 200, y: 0 });
  });
});
