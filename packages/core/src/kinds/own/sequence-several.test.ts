/* Several things of a sequence diagram moved together, with no browser:
   selected lifelines and selected messages take their turns together by a
   drag and by the keys, a fragment dragged with messages selected moves
   those messages, and the turns the moves give land every thing where
   it is wanted. */

import { describe, expect, it } from 'vitest';
import { contentsSelection } from '../../commands/contents';
import { describeKind } from '../../kind-kit/describe';
import { testKind } from '../../kind-kit/test';
import type { DiagramDoc } from '../../model/types';
import { sequence } from './sequence';
import { turnsFor } from './sequence-place';

const DOC: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Ann', shape: 'lifeline' },
    { id: 'b', label: 'Bo', shape: 'lifeline' },
    { id: 'c', label: 'Cy', shape: 'lifeline' },
    { id: 'd', label: 'Di', shape: 'lifeline' },
    {
      id: 'loop',
      label: 'loop',
      shape: 'fragment',
      messageRange: { from: 0, to: 1 },
    },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', label: 'Hello', variant: 'message' },
    { id: 'm1', from: 'b', to: 'c', label: 'Ask', variant: 'message' },
    { id: 'm2', from: 'c', to: 'd', label: 'Pay', variant: 'message' },
    { id: 'm3', from: 'd', to: 'a', label: 'Done', variant: 'message' },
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
    a: { x: 0, y: 0, w: 100, h: 40, stem: 500 },
    b: { x: 200, y: 0, w: 100, h: 40, stem: 500 },
    c: { x: 400, y: 0, w: 100, h: 40, stem: 500 },
    d: { x: 600, y: 0, w: 100, h: 40, stem: 500 },
    loop: { x: 20, y: 60, w: 460, h: 170 },
  },
  lines: Object.fromEntries([
    row('m0', 50, 250, 100),
    row('m1', 250, 450, 200),
    row('m2', 450, 650, 300),
    row('m3', 650, 50, 400),
  ]),
};

const kind = (selection: string[] = []) =>
  testKind(sequence, { doc: DOC, selection, ...drawn });

const lifelines = (doc: DiagramDoc) =>
  doc.nodes.filter(n => n.shape === 'lifeline').map(n => n.id);
const messages = (doc: DiagramDoc) => doc.edges.map(e => e.id);

/** `now` once `turns` are taken, each index counted without the thing. */
function taken(
  now: readonly string[],
  turns: readonly { id: string; index: number }[]
): string[] {
  const list = [...now];
  for (const t of turns) {
    list.splice(list.indexOf(t.id), 1);
    list.splice(t.index, 0, t.id);
  }
  return list;
}

/** The arguments of the one command a landing runs. */
const argsOf = (landing: unknown) =>
  ((landing as { run?: { args?: unknown } } | null)?.run ?? {}).args;

describe('the turns that take several things to an order', () => {
  it('land every thing where it is wanted, whichever leads', () => {
    const cases: [string[], string[], string[]][] = [
      [
        ['x', 'y', 'a', 'b'],
        ['a', 'b', 'x', 'y'],
        ['a', 'b'],
      ],
      [
        ['a', 'b', 'x', 'y'],
        ['x', 'y', 'a', 'b'],
        ['a', 'b'],
      ],
      [
        ['a', 'x', 'b', 'y', 'c'],
        ['x', 'a', 'y', 'b', 'c'],
        ['a', 'b'],
      ],
      [
        ['a', 'x', 'b', 'y', 'c'],
        ['x', 'y', 'a', 'b', 'c'],
        ['a', 'b', 'c'],
      ],
      [
        ['a', 'b', 'c'],
        ['a', 'b', 'c'],
        ['a', 'c'],
      ],
    ];
    for (const [now, order, moved] of cases)
      for (const lead of moved) {
        const turns = turnsFor(now, order, new Set(moved), lead);
        expect(turns[0]?.id).toBe(lead);
        expect(turns).toHaveLength(moved.length);
        expect(taken(now, turns)).toEqual(order);
      }
  });
});

describe('several lifelines of the sequence kind', () => {
  it('take their turn together where the first is let go', () => {
    const t = kind(['a', 'b']);
    const at = { at: { x: 560, y: 20 }, from: { x: 50, y: 20 } };
    const landing = t.land('lifeline', at, ['a', 'b']);
    expect(landing).toMatchObject({
      run: {
        command: 'moveLifeline',
        args: { id: 'a', others: [{ id: 'b' }] },
      },
    });
    expect(landing?.line).toBeDefined();
    expect(lifelines(t.drop('lifeline', at, ['a', 'b']).doc)).toEqual([
      'c',
      'a',
      'b',
      'd',
    ]);
    // Held by the second of them, they keep the order they stood in.
    expect(
      lifelines(
        t.drop('lifeline', { at: { x: 760, y: 20 }, from: { x: 250, y: 20 } }, [
          'b',
          'a',
        ]).doc
      )
    ).toEqual(['c', 'd', 'a', 'b']);
  });

  it('step a place along together, past the next that stays', () => {
    const t = kind(['a', 'c']);
    const right = t.step('lifeline', 'right', ['a', 'c']);
    expect(right).toMatchObject({
      run: { command: 'moveLifeline', args: { id: 'a' } },
    });
    const after = t.drop('lifeline', { at: { x: 0, y: 0 } }, []).doc;
    expect(lifelines(after)).toEqual(['a', 'b', 'c', 'd']);
    const stepped = t.run('moveLifeline', argsOf(right)).doc;
    expect(lifelines(stepped)).toEqual(['b', 'a', 'd', 'c']);
    // At the end of the row the last of them stays, and the rest close up.
    const end = kind(['c', 'd']);
    const last = end.step('lifeline', 'right', ['c', 'd']);
    expect(lifelines(end.run('moveLifeline', argsOf(last)).doc)).toEqual([
      'a',
      'b',
      'c',
      'd',
    ]);
    expect(t.step('lifeline', 'up', ['a', 'c'])).toBeNull();
  });

  it('still step one lifeline a place', () => {
    expect(kind(['b']).step('lifeline', 'right', ['b'])).toEqual({
      run: { command: 'moveLifeline', args: { id: 'b', index: 2 } },
    });
  });
});

describe('several messages of the sequence kind', () => {
  it('take their place in time together where the first is let go', () => {
    const t = kind(['m0', 'm1']);
    const at = { at: { x: 150, y: 350 }, from: { x: 150, y: 100 } };
    expect(t.land('message', at, ['m0', 'm1'])).toMatchObject({
      run: { command: 'moveMessage', args: { id: 'm0' } },
    });
    const after = t.drop('message', at, ['m0', 'm1']).doc;
    expect(messages(after)).toEqual(['m2', 'm0', 'm1', 'm3']);
    // The fragment still holds the two it held.
    expect(after.nodes.find(n => n.id === 'loop')?.messageRange).toEqual({
      from: 1,
      to: 2,
    });
  });

  it('step a place earlier or later together', () => {
    const t = kind(['m1', 'm2']);
    const down = t.step('message', 'down', ['m1', 'm2']);
    expect(messages(t.run('moveMessage', argsOf(down)).doc)).toEqual([
      'm0',
      'm3',
      'm1',
      'm2',
    ]);
    const up = t.step('message', 'up', ['m1', 'm2']);
    expect(messages(t.run('moveMessage', argsOf(up)).doc)).toEqual([
      'm1',
      'm2',
      'm0',
      'm3',
    ]);
    // Left and Right move one message's end, so they are not for several.
    expect(t.step('message', 'left', ['m1', 'm2'])).toBeNull();
  });
});

describe('a fragment with messages selected beside it', () => {
  it('moves those messages when it is the fragment that is dragged', () => {
    const t = kind(['loop', 'm0', 'm1']);
    const at = { at: { x: 30, y: 350 }, from: { x: 30, y: 100 } };
    expect(t.land('fragment', at, ['loop'])).toMatchObject({
      run: { command: 'moveMessage', args: { id: 'm0' } },
    });
    expect(messages(t.drop('fragment', at, ['loop']).doc)).toEqual([
      'm2',
      'm0',
      'm1',
      'm3',
    ]);
  });

  it('slides over the messages when it alone is selected', () => {
    const t = kind(['loop']);
    const at = { at: { x: 30, y: 200 }, from: { x: 30, y: 100 } };
    expect(t.land('fragment', at, ['loop'])).toMatchObject({
      run: { command: 'moveFragment' },
    });
  });

  it('is selected with the messages it holds by Select contents', () => {
    expect(contentsSelection(DOC, ['loop'], null)).toEqual({
      ids: ['loop', 'm0', 'm1'],
      entered: null,
    });
    // With them selected already there is nothing more to select.
    expect(contentsSelection(DOC, ['loop', 'm0', 'm1'], null)).toBeNull();
  });
});

describe('a frame round lifelines of the sequence kind', () => {
  const FRAMED: DiagramDoc = {
    ...DOC,
    groups: [{ id: 'shop', label: 'Shop' }],
    nodes: DOC.nodes.map(n =>
      n.id === 'b' || n.id === 'c' ? { ...n, group: 'shop' } : n
    ),
  };
  const framed = () =>
    testKind(sequence, { doc: FRAMED, selection: ['shop'], ...drawn });

  it('is moved by its title as the lifelines it holds', () => {
    const t = framed();
    const at = { at: { x: 760, y: 10 }, from: { x: 250, y: 10 } };
    expect(t.land('frame', at, ['shop'])).toMatchObject({
      run: {
        command: 'moveLifeline',
        args: { id: 'b', others: [{ id: 'c' }], frame: 'shop' },
      },
    });
    const after = t.drop('frame', at, ['shop']);
    expect(lifelines(after.doc)).toEqual(['a', 'd', 'b', 'c']);
    expect(after.doc.nodes.find(n => n.id === 'b')?.group).toBe('shop');
  });

  it('steps a place along by the keys, and not up or down', () => {
    const t = framed();
    const right = t.step('frame', 'right', ['shop']);
    expect(lifelines(t.run('moveLifeline', argsOf(right)).doc)).toEqual([
      'a',
      'd',
      'b',
      'c',
    ]);
    const left = t.step('frame', 'left', ['shop']);
    expect(lifelines(t.run('moveLifeline', argsOf(left)).doc)).toEqual([
      'b',
      'c',
      'a',
      'd',
    ]);
    expect(t.step('frame', 'down', ['shop'])).toBeNull();
  });

  it('still passes the standard checks', () => {
    expect(() => framed().checks()).not.toThrow();
  });
});

describe('tidying up through the sequence kind’s menu rows', () => {
  it('offers selecting, spacing, aligning and tidying, in its own words', () => {
    expect(describeKind(sequence).menu).toEqual([
      { command: 'selectFollowing', word: 'Select following' },
      { command: 'distribute', word: 'Space lifelines evenly' },
      { command: 'align', word: 'Align lifeline tops' },
      { command: 'tidySelection', word: 'Tidy up the selection' },
      { command: 'tidy', word: 'Tidy up the diagram' },
    ]);
  });

  /* b's header is nearly on the top row and d's is locked nearly there;
     m2 holds a room too small to see. */
  const SPACED: DiagramDoc = {
    ...DOC,
    nodes: DOC.nodes.map(n =>
      n.id === 'b'
        ? { ...n, drop: 3 }
        : n.id === 'd'
          ? { ...n, drop: 3, locked: true }
          : n
    ),
    edges: DOC.edges.map(e => (e.id === 'm2' ? { ...e, room: 2 } : e)),
  };
  const node = (doc: DiagramDoc, id: string) =>
    doc.nodes.find(n => n.id === id);

  it('tidies the whole diagram, keeping order and locked things', () => {
    const tidied = testKind(sequence, { doc: SPACED }).run('tidy').doc;
    expect(lifelines(tidied)).toEqual(['a', 'b', 'c', 'd']);
    expect(messages(tidied)).toEqual(['m0', 'm1', 'm2', 'm3']);
    expect(node(tidied, 'b')).not.toHaveProperty('drop');
    expect(node(tidied, 'd')?.drop).toBe(3);
    expect(tidied.edges[2]).not.toHaveProperty('room');
    expect(node(tidied, 'loop')?.messageRange).toEqual({ from: 0, to: 1 });
  });

  it('changes nothing the second time', () => {
    const once = testKind(sequence, { doc: SPACED }).run('tidy').doc;
    expect(testKind(sequence, { doc: once }).run('tidy').doc).toEqual(once);
  });

  it('tidies only what is selected', () => {
    const tidied = testKind(sequence, { doc: SPACED, selection: ['b'] }).run(
      'tidySelection'
    ).doc;
    expect(node(tidied, 'b')).not.toHaveProperty('drop');
    expect(tidied.edges[2]?.room).toBe(2);
  });
});

describe('the sequence kind with several things in hand', () => {
  it('still passes the standard checks', () => {
    expect(() => kind().checks()).not.toThrow();
  });
});
