import { describe, expect, it } from 'vitest';
import type { DiagramDoc, DiagramNode } from '../model/types';
import {
  addFragment,
  addSection,
  messagesWithin,
  moveFragment,
  moveSection,
  relabelSection,
  removeSection,
  setFragmentRange,
} from './sequence-fragment';
import { doc, pure, refusedWith, undoable } from './test-commands';

const life = (id: string): DiagramNode => ({
  id,
  label: id,
  shape: 'lifeline',
});
const msg = (id: string, from: string, to: string) => ({
  id,
  from,
  to,
  variant: 'message' as const,
  label: id,
});

/* Six messages between two lifelines; an alt over m1 to m4 whose else
   starts at m3. */
const SEQ: DiagramDoc = doc({
  kind: 'sequence',
  nodes: [
    life('a'),
    life('b'),
    {
      id: 'alt',
      label: 'alt',
      shape: 'fragment',
      guard: 'ok',
      messageRange: { from: 1, to: 4 },
      branches: [{ at: 3, label: 'else' }],
    },
  ],
  edges: ['m0', 'm1', 'm2', 'm3', 'm4', 'm5'].map((id, k) =>
    k % 2 === 0 ? msg(id, 'a', 'b') : msg(id, 'b', 'a')
  ),
});

const alt = (d: DiagramDoc) => d.nodes.find(n => n.id === 'alt') as DiagramNode;

describe('addFragment', () => {
  it('wraps the selected messages, from the first to the last, and selects it', () => {
    const out = undoable(SEQ, addFragment, { id: 'f' }, ['m4', 'm2', 'a']);
    const f = out.doc.nodes.find(n => n.id === 'f');
    expect(f).toMatchObject({
      shape: 'fragment',
      label: 'loop',
      messageRange: { from: 2, to: 4 },
    });
    expect(out.selection).toEqual(['f']);
  });

  it('takes a kind and a condition', () => {
    const f = pure(SEQ, addFragment, {
      ids: ['m0'],
      label: 'opt',
      guard: 'cached',
      id: 'f',
    }).doc.nodes.find(n => n.id === 'f');
    expect(f).toMatchObject({ label: 'opt', guard: 'cached' });
  });

  it('does nothing without a message', () => {
    expect(pure(SEQ, addFragment, { ids: ['a'] }).ops).toEqual([]);
  });
});

describe('setFragmentRange', () => {
  it('takes in messages at its bottom edge and lets them go', () => {
    expect(
      alt(undoable(SEQ, setFragmentRange, { id: 'alt', to: 'm5' }).doc)
        .messageRange
    ).toEqual({ from: 1, to: 5 });
    expect(
      alt(pure(SEQ, setFragmentRange, { id: 'alt', from: 'm2' }).doc)
        .messageRange
    ).toEqual({ from: 2, to: 4 });
  });

  it('keeps its sections inside it: the first after its first message, the last empty after its last', () => {
    const top = alt(pure(SEQ, setFragmentRange, { id: 'alt', from: 'm3' }).doc);
    expect(top.messageRange).toEqual({ from: 3, to: 4 });
    expect(top.branches).toEqual([{ at: 4, label: 'else' }]);
    const bottom = alt(
      pure(SEQ, setFragmentRange, { id: 'alt', to: 'm2' }).doc
    );
    expect(bottom.messageRange).toEqual({ from: 1, to: 2 });
    expect(bottom.branches).toEqual([{ at: 3, label: 'else' }]);
  });

  it('stops an end taken past the other at it', () => {
    expect(
      alt(pure(SEQ, setFragmentRange, { id: 'alt', from: 'm5' }).doc)
        .messageRange
    ).toEqual({ from: 4, to: 4 });
  });

  it('is governed by resize', () => {
    expect(
      refusedWith(SEQ, setFragmentRange, { id: 'alt', to: 'm5' }, 'resize')
    ).toEqual({ by: 'ability', ability: 'resize' });
  });
});

describe('moveFragment', () => {
  it('slides over the messages with its sections, the messages staying', () => {
    const out = undoable(SEQ, moveFragment, { id: 'alt', from: 'm0' });
    expect(alt(out.doc)).toMatchObject({
      messageRange: { from: 0, to: 3 },
      branches: [{ at: 2, label: 'else' }],
    });
    expect(out.doc.edges).toEqual(SEQ.edges);
  });

  it('holds what there is after the message it starts at', () => {
    expect(
      alt(pure(SEQ, moveFragment, { id: 'alt', from: 'm4' }).doc)
    ).toMatchObject({
      messageRange: { from: 4, to: 5 },
      branches: [{ at: 6, label: 'else' }],
    });
  });

  it('takes the notes whose row lies inside it, and leaves the others', () => {
    const note = (id: string, from: number, to: number): DiagramNode => ({
      id,
      label: id,
      shape: 'note',
      lifeline: 'a',
      messageRange: { from, to },
    });
    const withNotes: DiagramDoc = {
      ...SEQ,
      nodes: [
        ...SEQ.nodes,
        note('in', 1, 2),
        note('last', 4, 5),
        note('out', 5, 5),
        note('before', 0, 1),
      ],
    };
    const out = undoable(withNotes, moveFragment, { id: 'alt', from: 'm0' });
    const range = (id: string) =>
      out.doc.nodes.find(n => n.id === id)?.messageRange;
    expect(alt(out.doc).messageRange).toEqual({ from: 0, to: 3 });
    expect(range('in')).toEqual({ from: 0, to: 1 });
    expect(range('last')).toEqual({ from: 3, to: 4 });
    expect(range('out')).toEqual({ from: 5, to: 5 });
    expect(range('before')).toEqual({ from: 0, to: 1 });
    // Where it holds fewer messages, a note stays within what it holds.
    const end = pure(withNotes, moveFragment, { id: 'alt', from: 'm4' }).doc;
    expect(end.nodes.find(n => n.id === 'last')?.messageRange).toEqual({
      from: 5,
      to: 6,
    });
  });

  it('is governed by move', () => {
    expect(
      refusedWith(SEQ, moveFragment, { id: 'alt', from: 'm0' }, 'move')
    ).toEqual({ by: 'ability', ability: 'move' });
  });
});

describe('sections', () => {
  it('adds a section at a message it holds after its first, in order', () => {
    const out = undoable(SEQ, addSection, {
      id: 'alt',
      at: 'm2',
      label: 'else retry',
    });
    expect(alt(out.doc).branches).toEqual([
      { at: 2, label: 'else retry' },
      { at: 3, label: 'else' },
    ]);
    expect(pure(SEQ, addSection, { id: 'alt', at: 'm1' }).ops).toEqual([]);
    expect(pure(SEQ, addSection, { id: 'alt', at: 'm3' }).ops).toEqual([]);
    expect(pure(SEQ, addSection, { id: 'alt', at: 'm5' }).ops).toEqual([]);
  });

  it('moves a section’s line both ways, stopping short of what is before and after it', () => {
    expect(
      alt(undoable(SEQ, moveSection, { id: 'alt', index: 0, at: 'm2' }).doc)
        .branches
    ).toEqual([{ at: 2, label: 'else' }]);
    expect(
      alt(pure(SEQ, moveSection, { id: 'alt', index: 0, at: 'm4' }).doc)
        .branches
    ).toEqual([{ at: 4, label: 'else' }]);
    // Up past the first message, it stops after it.
    expect(
      alt(pure(SEQ, moveSection, { id: 'alt', index: 0, at: 'm0' }).doc)
        .branches
    ).toEqual([{ at: 2, label: 'else' }]);
    // The last section may be left empty after the last message.
    expect(
      alt(pure(SEQ, moveSection, { id: 'alt', index: 0, at: null }).doc)
        .branches
    ).toEqual([{ at: 5, label: 'else' }]);
    const two = pure(SEQ, addSection, { id: 'alt', at: 'm2' }).doc;
    expect(
      alt(pure(two, moveSection, { id: 'alt', index: 0, at: 'm4' }).doc)
        .branches
    ).toEqual([
      { at: 2, label: 'else' },
      { at: 3, label: 'else' },
    ]);
  });

  it('removes a section, and the last one leaves no list', () => {
    const out = undoable(SEQ, removeSection, { id: 'alt', index: 0 });
    expect(alt(out.doc)).not.toHaveProperty('branches');
    expect(
      refusedWith(SEQ, removeSection, { id: 'alt', index: 0 }, 'delete')
    ).toEqual({ by: 'ability', ability: 'delete' });
  });

  it('changes a section’s words, governed by editText', () => {
    expect(
      alt(
        undoable(SEQ, relabelSection, {
          id: 'alt',
          index: 0,
          label: 'else failed',
        }).doc
      ).branches
    ).toEqual([{ at: 3, label: 'else failed' }]);
    expect(
      refusedWith(
        SEQ,
        relabelSection,
        { id: 'alt', index: 0, label: 'x' },
        'editText'
      )
    ).toEqual({ by: 'ability', ability: 'editText' });
  });
});

describe('messagesWithin', () => {
  it('reads the first and last message whose lines lie between two heights', () => {
    const lines = { m0: 100, m1: 140, m2: 180, m3: 220, m4: 260, m5: 300 };
    expect(messagesWithin(SEQ, 'alt', lines, 130, 230)).toEqual({
      from: 'm1',
      to: 'm3',
    });
    expect(messagesWithin(SEQ, 'm0', lines, 0, 100)).toEqual({
      from: 'm0',
      to: 'm0',
    });
    expect(messagesWithin(SEQ, 'alt', lines, 101, 139)).toBeNull();
  });
});
