import type { DiagramDoc, DiagramGroup } from '@drawsmith/core';
import { describe, expect, it } from 'vitest';
import { elementTree } from '../elements';
import { DEFAULT_LABELS } from '../labels';
import {
  describeSelection,
  marqueeSelection,
  pastThreshold,
  pressClick,
  pressDown,
  selectedBoardRound,
  withRegions,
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
      groups: [{ id: 'outer' }, { id: 'inner', group: 'outer' }],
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
      '2 nodes, 1 edge and 1 frame selected'
    );
  });

  it('says a drawn frame as a frame and a group not drawn as a group', () => {
    expect(describeSelection(DOC, ['g'])).toBe('1 frame selected');
    expect(describeSelection(UNDRAWN, ['a', 'g'])).toBe(
      '1 node and 1 group selected'
    );
    const both: DiagramDoc = {
      ...DOC,
      groups: [{ id: 'g' }, { id: 'h', frame: false }, { id: 'f' }],
    };
    expect(describeSelection(both, ['g', 'h', 'f'])).toBe(
      '1 group and 2 frames selected'
    );
  });
});

/* A mind map region beside a free node, with a line from the free node
   to a topic. */
const REGIONS: DiagramDoc = {
  version: 1,
  kind: 'free',
  groups: [{ id: 'region:1', frame: false, layout: { name: 'radial' } }],
  nodes: [
    { id: 'root', label: 'Root', group: 'region:1' },
    { id: 'leaf', label: 'Leaf', group: 'region:1' },
    { id: 'free', label: 'Free', x: 400, y: 0 },
  ],
  edges: [
    { id: 'branch', from: 'root', to: 'leaf' },
    { id: 'link', from: 'free', to: 'leaf' },
  ],
};

describe('a region', () => {
  it('is selected whole, without the lines that end in it', () => {
    const found = ['root', 'leaf', 'branch', 'link', 'free'];
    expect(withRegions(REGIONS, found, ['region:1'])).toEqual([
      'free',
      'region:1',
    ]);
    expect(describeSelection(REGIONS, ['region:1'])).toBe('Mind map selected');
  });

  it('says what lies in it with the region’s words', () => {
    expect(describeSelection(REGIONS, ['leaf'])).toBe('Leaf, in Mind map');
    expect(describeSelection(REGIONS, ['root', 'leaf', 'branch'])).toBe(
      '2 nodes and 1 edge selected, in Mind map'
    );
    // Entering the region is said by its words alone.
    expect(
      describeSelection(REGIONS, ['root'], DEFAULT_LABELS, 'region:1')
    ).toBe('Root, in Mind map');
    // A line from outside it, and a selection across it, are the canvas's.
    expect(describeSelection(REGIONS, ['link'])).toBe('1 edge selected');
    expect(describeSelection(REGIONS, ['leaf', 'free'])).toBe(
      '2 nodes selected'
    );
    const named: DiagramDoc = {
      ...REGIONS,
      groups: [{ ...(REGIONS.groups?.[0] as DiagramGroup), name: 'Plans' }],
    };
    expect(describeSelection(named, ['leaf'])).toBe('Leaf, in Plans');
  });

  it('is called by what it draws in the element list', () => {
    const rows = elementTree(REGIONS, []);
    expect(rows.find(r => r.id === 'region:1')?.name).toBe('Mind map');
    const named: DiagramDoc = {
      ...REGIONS,
      groups: [
        {
          id: 'region:1',
          frame: false,
          layout: { name: 'radial' },
          name: 'Plans',
        },
      ],
    };
    expect(elementTree(named, []).find(r => r.id === 'region:1')?.name).toBe(
      'Plans'
    );
  });

  it("leaves a stack as a stack: a press on a member is the member's", () => {
    const column: DiagramDoc = {
      version: 1,
      groups: [{ id: 'col', label: 'To do', layout: { name: 'stack' } }],
      nodes: [
        { id: 'a', group: 'col' },
        { id: 'b', group: 'col' },
      ],
      edges: [],
    };
    expect(selectedBoardRound(column, ['col'], 'a')).toBeUndefined();
    expect(describeSelection(column, ['col'])).toBe('1 frame selected');
  });
});
