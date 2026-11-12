import type { DiagramDoc } from '@drawsmith/core';
import { describe, expect, it } from 'vitest';
import { DEFAULT_KEYMAP, type KeyInput } from './keymap';
import {
  describeSelection,
  marqueeSelection,
  pastThreshold,
  pressClick,
  pressDown,
} from './selection';

const DOC: DiagramDoc = {
  version: 1,
  groups: [{ id: 'g' }],
  nodes: [
    { id: 'a', x: 0, y: 0 },
    { id: 'b', x: 200, y: 0, group: 'g' },
    { id: 'c', x: 400, y: 0, group: 'g' },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

/** DOC with its group not drawn, so it selects as one unit. */
const UNDRAWN: DiagramDoc = { ...DOC, groups: [{ id: 'g', frame: false }] };

describe('a press', () => {
  it('selects an unselected element at once, so a drag moves it', () => {
    const { press, change } = pressDown(DOC, [], null, 'a', false);
    expect(change).toEqual({ type: 'unit', id: 'a', toggle: false });
    expect(pressClick(press, 'a')).toEqual({ type: 'none' });
  });

  it('waits for the release on a selected element', () => {
    const { press, change } = pressDown(DOC, ['a', 'ab'], null, 'a', false);
    expect(change).toEqual({ type: 'none' });
    expect(pressClick(press, 'a')).toEqual({
      type: 'unit',
      id: 'a',
      toggle: false,
    });
  });

  it('takes a selected element out with Shift on release', () => {
    const { press } = pressDown(DOC, ['a', 'ab'], null, 'a', true);
    expect(pressClick(press, 'a')).toEqual({
      type: 'unit',
      id: 'a',
      toggle: true,
    });
  });

  it('reads a member of an undrawn group as its group', () => {
    const { press } = pressDown(UNDRAWN, ['g'], null, 'b', false);
    expect(press).toMatchObject({
      on: 'element',
      unit: 'g',
      wasSelected: true,
    });
  });

  it('reads a member of a drawn frame as itself', () => {
    const { press, change } = pressDown(DOC, ['g'], null, 'b', false);
    expect(press).toMatchObject({ unit: 'b', wasSelected: false });
    expect(change).toEqual({ type: 'unit', id: 'b', toggle: false });
  });

  it('clears on empty canvas, unless Shift is held', () => {
    expect(
      pressClick(pressDown(DOC, ['a'], null, undefined, false).press, undefined)
    ).toEqual({ type: 'clear' });
    expect(
      pressClick(pressDown(DOC, ['a'], null, undefined, true).press, undefined)
    ).toEqual({ type: 'none' });
  });

  it('becomes a drag only past the threshold', () => {
    expect(pastThreshold({ x: 0, y: 0 }, { x: 3, y: 0 })).toBe(false);
    expect(pastThreshold({ x: 0, y: 0 }, { x: 3, y: 3 })).toBe(true);
  });
});

describe('a selection rectangle', () => {
  const ref = (id: string, kind: 'node' | 'edge' | 'group' = 'node') => ({
    kind,
    id,
  });

  it('selects members of a frame that is not wholly inside as themselves', () => {
    const found = [ref('a'), ref('b'), ref('ab', 'edge')];
    expect(marqueeSelection(DOC, found, null, [], false)).toEqual([
      'a',
      'b',
      'ab',
    ]);
    expect(marqueeSelection(DOC, found, null, ['c'], true)).toEqual([
      'c',
      'a',
      'b',
      'ab',
    ]);
  });

  it('selects a frame wholly inside, and not its members as well', () => {
    const found = [ref('g', 'group'), ref('b'), ref('c')];
    expect(marqueeSelection(DOC, found, null, [], false)).toEqual(['g']);
  });

  it('selects an undrawn group when all of it is inside', () => {
    expect(
      marqueeSelection(UNDRAWN, [ref('a'), ref('b')], null, [], false)
    ).toEqual(['a']);
    expect(
      marqueeSelection(UNDRAWN, [ref('b'), ref('c')], null, [], false)
    ).toEqual(['g']);
    // Inside the entered group its members count one by one.
    expect(marqueeSelection(UNDRAWN, [ref('b')], 'g', [], false)).toEqual([
      'b',
    ]);
    // What is not drawn need not be inside.
    expect(
      marqueeSelection(UNDRAWN, [ref('b')], null, [], false, id => id !== 'c')
    ).toEqual(['g']);
  });

  it('selects a frame in a frame, and members of an outer one', () => {
    const nested: DiagramDoc = {
      version: 1,
      groups: [{ id: 'outer' }, { id: 'inner', parent: 'outer' }],
      nodes: [
        { id: 'p', x: 0, y: 0, group: 'outer' },
        { id: 'q', x: 0, y: 0, group: 'inner' },
      ],
      edges: [],
    };
    expect(
      marqueeSelection(
        nested,
        [ref('inner', 'group'), ref('p'), ref('q')],
        null,
        [],
        false
      )
    ).toEqual(['inner', 'p']);
  });
});

describe('the selection in words', () => {
  it('counts each kind', () => {
    expect(describeSelection(DOC, [])).toBe('Nothing selected');
    expect(describeSelection(DOC, ['a'])).toBe('1 node selected');
    expect(describeSelection(DOC, ['a', 'b', 'ab', 'g'])).toBe(
      '2 nodes, 1 edge and 1 group selected'
    );
  });
});

describe('the default keys', () => {
  const k = (key: string, mods: Partial<KeyInput> = {}) =>
    DEFAULT_KEYMAP({
      key,
      shiftKey: false,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
      ...mods,
    });

  it('map to the editor actions', () => {
    expect(k('Delete')).toEqual({ type: 'delete' });
    expect(k('Backspace')).toEqual({ type: 'delete' });
    expect(k('z', { metaKey: true })).toEqual({ type: 'undo' });
    expect(k('Z', { ctrlKey: true, shiftKey: true })).toEqual({ type: 'redo' });
    expect(k('a', { metaKey: true })).toEqual({ type: 'select-all' });
    expect(k('Escape')).toEqual({ type: 'escape' });
    expect(k('ArrowUp')).toEqual({ type: 'nudge', dx: 0, dy: -1 });
    expect(k('ArrowLeft', { shiftKey: true })).toEqual({
      type: 'nudge',
      dx: -10,
      dy: 0,
    });
    expect(k('a')).toBeNull();
    expect(k('ArrowUp', { altKey: true })).toBeNull();
  });
});
