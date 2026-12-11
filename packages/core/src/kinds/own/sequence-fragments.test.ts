/* The sequence kind's fragments with no browser: an edge takes messages
   in and lets them go, the fragment slides over messages, a section's
   rule steps between them and stops, the handles are the ones a person
   is shown, and a fragment put down lands round a message. */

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
    {
      id: 'frag',
      label: 'alt',
      shape: 'fragment',
      messageRange: { from: 1, to: 3 },
      branches: [{ at: 3, label: 'else' }],
    },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', label: 'One', variant: 'message' },
    { id: 'm1', from: 'b', to: 'a', label: 'Two', variant: 'message' },
    { id: 'm2', from: 'a', to: 'b', label: 'Three', variant: 'message' },
    { id: 'm3', from: 'b', to: 'a', label: 'Four', variant: 'message' },
    { id: 'm4', from: 'a', to: 'b', label: 'Five', variant: 'message' },
  ],
};

const row = (id: string, y: number) =>
  [
    id,
    [
      { x: 50, y },
      { x: 250, y },
    ],
  ] as const;

const drawn = {
  boxes: {
    a: { x: 0, y: 0, w: 100, h: 40, stem: 600 },
    b: { x: 200, y: 0, w: 100, h: 40, stem: 600 },
    frag: { x: 20, y: 150, w: 260, h: 300, sections: [350] },
  },
  lines: Object.fromEntries([
    row('m0', 100),
    row('m1', 200),
    row('m2', 300),
    row('m3', 400),
    row('m4', 500),
  ]),
};

const kind = (selection: string[] = [], doc: DiagramDoc = DOC) =>
  testKind(sequence, { doc, selection, ...drawn });

const frag = (doc: DiagramDoc) => doc.nodes.find(n => n.id === 'frag');

describe('a fragment of the sequence kind', () => {
  it('takes a message in at the edge in hand, and says how many it holds', () => {
    const t = kind(['frag']);
    const at = { at: { x: 150, y: 510 }, handle: 'fragmentBottom' };
    expect(t.land('fragmentEdge', at)).toMatchObject({
      run: { command: 'setFragmentRange', args: { id: 'frag', to: 'm4' } },
      into: 'm4',
      also: 'alt now holds 4 messages.',
    });
    expect(frag(t.drop('fragmentEdge', at).doc)?.messageRange).toEqual({
      from: 1,
      to: 4,
    });
  });

  it('lets a message go at the top edge', () => {
    const t = kind(['frag']);
    const at = { at: { x: 150, y: 260 }, handle: 'fragmentTop' };
    expect(t.land('fragmentEdge', at)).toMatchObject({
      run: { command: 'setFragmentRange', args: { id: 'frag', from: 'm2' } },
      into: 'm2',
      also: 'alt now holds 2 messages.',
    });
  });

  it('stops an edge at the other edge, keeping one message', () => {
    const landing = kind(['frag']).land('fragmentEdge', {
      at: { x: 150, y: 560 },
      handle: 'fragmentTop',
    });
    expect(landing).toMatchObject({
      run: { command: 'setFragmentRange', args: { id: 'frag', from: 'm3' } },
      stop: {
        at: { x: 150, y: 400 },
        word: 'alt keeps one message',
        axis: 'y',
      },
    });
  });

  it('slides over the messages, holding as many, its sections with it', () => {
    const t = kind(['frag']);
    const press = { from: { x: 150, y: 150 }, at: { x: 150, y: 50 } };
    expect(t.land('fragment', press)).toMatchObject({
      run: { command: 'moveFragment', args: { id: 'frag', from: 'm0' } },
      also: 'It now covers One to Three.',
    });
    expect(frag(t.drop('fragment', press).doc)).toMatchObject({
      messageRange: { from: 0, to: 2 },
      branches: [{ at: 2, label: 'else' }],
    });
    // Past the last message it holds as many as it held.
    expect(
      t.land('fragment', {
        from: { x: 150, y: 150 },
        at: { x: 150, y: 1050 },
      })
    ).toMatchObject({ run: { args: { from: 'm2' } } });
  });

  it('steps with the keys: the fragment, and with Shift its bottom edge', () => {
    const t = kind(['frag']);
    expect(t.step('fragment', 'down')).toMatchObject({
      run: { command: 'moveFragment', args: { id: 'frag', from: 'm2' } },
      word: 'It now covers Three to Five.',
    });
    expect(t.step('fragment', 'left')).toBeNull();
    expect(t.step('fragment', 'up', undefined, true)).toMatchObject({
      run: { command: 'setFragmentRange', args: { id: 'frag', to: 'm2' } },
      word: 'alt now holds 2 messages.',
    });
    expect(
      t.step('fragmentEdge', 'up', undefined, false, 'fragmentTop')
    ).toMatchObject({
      run: { command: 'setFragmentRange', args: { id: 'frag', from: 'm0' } },
      word: 'alt now holds 4 messages.',
    });
  });

  it('moves a section’s rule between its messages, and stops', () => {
    const t = kind(['frag']);
    const up = { at: { x: 20, y: 260 }, handle: 'section:0' };
    expect(t.land('section', up)).toMatchObject({
      run: {
        command: 'moveSection',
        args: { id: 'frag', index: 0, at: 'm2' },
      },
      also: 'The section now starts at Three.',
    });
    expect(frag(t.drop('section', up).doc)?.branches).toEqual([
      { at: 2, label: 'else' },
    ]);
    // Above the fragment's first message the first section keeps it.
    expect(
      t.land('section', { at: { x: 20, y: 120 }, handle: 'section:0' })
    ).toMatchObject({
      run: { args: { at: 'm2' } },
      stop: { at: { x: 150, y: 200 }, word: 'Stops at alt', axis: 'y' },
    });
    // Below its last message the section is empty.
    const down = { at: { x: 20, y: 560 }, handle: 'section:0' };
    expect(t.land('section', down)).toMatchObject({
      also: 'The section is now empty, after the last message.',
    });
    expect(frag(t.drop('section', down).doc)?.branches).toEqual([
      { at: 4, label: 'else' },
    ]);
    expect(
      t.step('section', 'up', undefined, false, 'section:0')
    ).toMatchObject({
      run: { args: { index: 0, at: 'm2' } },
      word: 'The section now starts at Three.',
    });
  });

  it('shows its edges and a grip on each rule, and a button by messages', () => {
    // A thing not selected is asked about as one under the pointer.
    const names = (id: string, selection: string[]) =>
      kind(selection)
        .handles(id, selection.includes(id) ? 'selected' : 'hovered')
        .map(h => [h.name, h.glyph, h.at]);
    expect(names('frag', ['frag'])).toEqual([
      ['fragmentTop', 'square', { x: 150, y: 150 }],
      ['fragmentBottom', 'square', { x: 150, y: 450 }],
      ['section:0', 'grip', { x: 20, y: 350 }],
    ]);
    expect(names('frag', [])).toEqual([]);
    const wrap = kind(['m1', 'm2'])
      .handles('m1')
      .find(h => h.name === 'wrap');
    expect(wrap).toMatchObject({
      glyph: 'plus',
      run: { command: 'addFragment', args: { ids: ['m1', 'm2'] } },
    });
    expect(
      kind(['m1', 'm2'])
        .handles('m2')
        .some(h => h.name === 'wrap')
    ).toBe(false);
    expect(
      kind(['m1', 'a'])
        .handles('m1')
        .some(h => h.name === 'wrap')
    ).toBe(false);
  });

  it('lands a fragment put down round the nearest message', () => {
    const t = kind();
    const landing = t.add(
      { label: 'loop', shape: 'fragment' },
      { x: 150, y: 310 }
    );
    expect(landing).toMatchObject({
      run: { command: 'addFragment', args: { ids: ['m2'], label: 'loop' } },
      into: 'm2',
    });
    const empty = kind([], { ...DOC, edges: [], nodes: DOC.nodes.slice(0, 2) });
    expect(
      empty.add({ label: 'loop', shape: 'fragment' }, { x: 150, y: 310 })
    ).toEqual({ word: 'A fragment goes round messages.' });
  });

  it('passes the standard checks', () => {
    expect(() => kind().checks()).not.toThrow();
  });
});
