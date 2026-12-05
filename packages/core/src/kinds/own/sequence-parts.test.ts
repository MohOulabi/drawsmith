/* The sequence kind's parts with no browser: an activation bar's ends and
   body and a note land where the pointer takes them, the keys step them,
   the handles are the ones a person is shown, and a note put down lands
   as a note. */

import { describe, expect, it } from 'vitest';
import { testKind } from '../../kind-kit/test';
import type { DiagramDoc } from '../../model/types';
import { sequence } from './sequence';

const DOC: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Ann', shape: 'lifeline' },
    { id: 'b', label: 'Bo', shape: 'lifeline' },
    { id: 'c', label: 'Cy', shape: 'lifeline' },
    {
      id: 'bar',
      label: '',
      shape: 'rect',
      lifeline: 'b',
      messageRange: { from: 0, to: 1 },
    },
    {
      id: 'note',
      label: 'Why',
      shape: 'note',
      lifeline: 'b',
      messageRange: { from: 1, to: 2 },
    },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', label: 'Hello', variant: 'message' },
    { id: 'm1', from: 'b', to: 'c', label: 'Ask', variant: 'message' },
    { id: 'm2', from: 'c', to: 'b', variant: 'message' },
  ],
};

const row = (id: string, from: number, to: number, y: number) =>
  [
    id,
    [
      { x: from, y },
      { x: to, y },
    ],
  ] as const;

const drawn = {
  boxes: {
    a: { x: 0, y: 0, w: 100, h: 40, stem: 400 },
    b: { x: 200, y: 0, w: 100, h: 40, stem: 400 },
    c: { x: 400, y: 0, w: 100, h: 40, stem: 400 },
    bar: { x: 244, y: 94, w: 12, h: 112 },
    note: { x: 200, y: 220, w: 100, h: 40 },
  },
  lines: Object.fromEntries([
    row('m0', 50, 250, 100),
    row('m1', 250, 450, 200),
    row('m2', 450, 250, 300),
  ]),
};

const kind = (selection: string[] = []) =>
  testKind(sequence, { doc: DOC, selection, ...drawn });

const node = (doc: DiagramDoc, id: string) => doc.nodes.find(n => n.id === id);

describe('an activation bar of the sequence kind', () => {
  it('takes the message nearest the pointer at the end in hand', () => {
    const t = kind(['bar']);
    const at = { at: { x: 250, y: 290 }, handle: 'barBottom' };
    expect(t.land('activationEnd', at)).toMatchObject({
      run: { command: 'resizeActivation', args: { id: 'bar', to: 'm2' } },
      into: 'm2',
      also: 'It now covers Hello to message 3.',
    });
    expect(node(t.drop('activationEnd', at).doc, 'bar')?.messageRange).toEqual({
      from: 0,
      to: 2,
    });
  });

  it('stops an end at the other end, and says where', () => {
    const landing = kind(['bar']).land('activationEnd', {
      at: { x: 250, y: 290 },
      handle: 'barTop',
    });
    expect(landing).toMatchObject({
      run: { command: 'resizeActivation', args: { id: 'bar', from: 'm1' } },
      stop: { at: { x: 250, y: 200 }, word: 'Stops at Ask', axis: 'y' },
    });
  });

  it('moves along its lifeline, onto another, and back when let go off all', () => {
    const t = kind(['bar']);
    const from = { x: 250, y: 150 };
    expect(
      node(t.drop('activation', { at: { x: 250, y: 250 }, from }).doc, 'bar')
    ).toMatchObject({ lifeline: 'b', messageRange: { from: 1, to: 2 } });
    expect(
      node(t.drop('activation', { at: { x: 450, y: 150 }, from }).doc, 'bar')
    ).toMatchObject({ lifeline: 'c', messageRange: { from: 0, to: 1 } });
    expect(t.drop('activation', { at: { x: 340, y: 250 }, from }).doc).toBe(
      DOC
    );
    // Further than its messages reach, it stops at the last it can cover.
    expect(
      node(t.drop('activation', { at: { x: 250, y: 440 }, from }).doc, 'bar')
        ?.messageRange
    ).toEqual({ from: 1, to: 2 });
  });

  it('steps a message at a time by the keys, and says what it covers', () => {
    const t = kind(['bar']);
    expect(t.step('activation', 'down')).toEqual({
      run: { command: 'moveActivation', args: { id: 'bar', from: 'm1' } },
      word: 'It now covers Ask to message 3.',
    });
    expect(t.step('activation', 'up')).toBeNull();
    expect(t.step('activation', 'down', ['bar'], true)).toMatchObject({
      run: { command: 'resizeActivation', args: { id: 'bar', to: 'm2' } },
    });
    expect(
      t.step('activationEnd', 'down', ['bar'], false, 'barTop')
    ).toMatchObject({
      run: { command: 'resizeActivation', args: { id: 'bar', from: 'm1' } },
      word: 'It now covers Ask.',
    });
    expect(t.step('activation', 'left')).toBeNull();
  });

  it('shows a square at each end, and a button on its lifeline', () => {
    expect(kind(['bar']).handles('bar')).toEqual([
      {
        name: 'barTop',
        at: { x: 250, y: 94 },
        glyph: 'square',
        grip: 'barEnd',
      },
      {
        name: 'barBottom',
        at: { x: 250, y: 206 },
        glyph: 'square',
        grip: 'barEnd',
      },
    ]);
    // The bar on Bo covers its first two messages: a new one takes the
    // next.
    expect(kind(['b']).handles('b')[1]).toMatchObject({
      name: 'addActivation',
      run: { command: 'addActivation', args: { lifeline: 'b', from: 'm2' } },
    });
    expect(kind(['a', 'bar']).handles('bar')).toEqual([]);
  });
});

describe('a note of the sequence kind', () => {
  const from = { x: 250, y: 240 };

  it('goes over the lifeline its middle is near, else beside the nearest', () => {
    const t = kind(['note']);
    const over = t.land('note', { at: { x: 440, y: 240 }, from });
    expect(over).toMatchObject({
      run: {
        command: 'moveNote',
        args: { id: 'note', lifeline: 'c', side: null, index: 2 },
      },
      into: 'c',
      also: 'It is now over Cy.',
    });
    const beside = t.drop('note', { at: { x: 340, y: 240 }, from });
    expect(node(beside.doc, 'note')).toMatchObject({
      lifeline: 'b',
      noteSide: 'right',
    });
  });

  it('takes the place in time its middle falls at, marked by a rule', () => {
    const t = kind(['note']);
    const landing = t.land('note', { at: { x: 250, y: 60 }, from });
    expect(landing).toMatchObject({
      run: { args: { index: 0 } },
      also: 'It is now before Hello.',
    });
    expect(landing?.line?.from.y).toBe(landing?.line?.to.y);
    expect(
      node(t.drop('note', { at: { x: 250, y: 400 }, from }).doc, 'note')
        ?.messageRange
    ).toEqual({ from: 2, to: 3 });
  });

  it('stays as it is until it has gone somewhere', () => {
    expect(kind(['note']).drop('note', { at: from, from }).doc).toBe(DOC);
  });

  it('steps across the places a note can take, and in time', () => {
    const t = kind(['note']);
    expect(t.step('note', 'right')).toEqual({
      run: {
        command: 'moveNote',
        args: { id: 'note', lifeline: 'b', side: 'right' },
      },
      word: 'It is now to the right of Bo.',
    });
    expect(t.step('note', 'down')).toMatchObject({
      run: { args: { index: 3 } },
      word: 'It is now after the last message.',
    });
    const first = testKind(sequence, {
      doc: {
        ...DOC,
        nodes: DOC.nodes.map(n =>
          n.id === 'note' ? { ...n, lifeline: 'a', noteSide: 'left' } : n
        ),
      },
      selection: ['note'],
      ...drawn,
    });
    expect(first.step('note', 'left')).toBeNull();
  });

  it('is sized by the square in hand, both sides when it is over a lifeline', () => {
    const t = kind(['note']);
    expect(t.handles('note').map(h => [h.name, h.at])).toEqual([
      ['e', { x: 300, y: 240 }],
      ['se', { x: 300, y: 260 }],
      ['s', { x: 250, y: 260 }],
      ['sw', { x: 200, y: 260 }],
      ['w', { x: 200, y: 240 }],
    ]);
    const sized = t.drop('noteSize', {
      at: { x: 320, y: 280 },
      from: { x: 300, y: 260 },
      handle: 'se',
    });
    expect(node(sized.doc, 'note')).toMatchObject({ w: 140, h: 60 });
    expect(node(sized.doc, 'note')?.x).toBeUndefined();
    expect(t.step('noteSize', 'right')).toMatchObject({
      run: { command: 'resize', args: { box: { w: 110, h: 40 } } },
    });
  });

  it('lands as a note where one is put down', () => {
    const t = kind();
    expect(t.add({ shape: 'note', label: 'New' }, { x: 60, y: 150 })).toEqual({
      run: {
        command: 'addNote',
        args: { lifeline: 'a', index: 1, joins: 'before', label: 'New' },
      },
      into: 'a',
      line: { from: { x: 38, y: 150 }, to: { x: 462, y: 150 } },
    });
    expect(t.add({ shape: 'note' }, { x: 560, y: 50 })?.run).toMatchObject({
      args: { lifeline: 'c', side: 'right', index: 0 },
    });
  });
});

describe('the sequence kind with its parts', () => {
  it('passes the standard checks', () => {
    const failed = kind()
      .checks()
      .filter(c => !c.ok);
    expect(failed).toEqual([]);
  });
});
