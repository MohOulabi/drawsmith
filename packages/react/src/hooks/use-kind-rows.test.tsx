// @vitest-environment happy-dom
/* What a host's kind adds to an editor under an `EditorRoot`: its menu
   rows, its inspector fields and the nodes it offers, in the words of the
   kind and of the host's dictionary. */

import { type DiagramDoc, type DiagramEdge, defineKind } from '@drawsmith/core';
import { sequence } from '@drawsmith/core/kinds';
import { stepLabel } from '@drawsmith/dom/edit';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  EDITED_TIMELINE,
  timelineDoc,
} from '../../../core/src/kinds/test-timeline';
import { withStore } from './test-root';
import { useCommand } from './use-command';
import { useLabels } from './use-editor';
import { useKindMenu, useKindNodes, useKindPanel } from './use-kind-rows';
import { MIXED } from './use-style';

afterEach(cleanup);

const KINDS = [EDITED_TIMELINE];
const ADD = 'custom:timeline/addAfter';

/** A store over `doc` that knows the timeline, and its root. */
function root(doc: DiagramDoc = timelineDoc(), labels = {}) {
  const made = withStore(doc, { kinds: KINDS, labels });
  act(() => made.store.setLayouts({ kinds: KINDS }));
  return made;
}

/** A canvas holding a loose node and the timeline as a region. */
function regionDoc(): DiagramDoc {
  const doc = timelineDoc();
  return {
    version: 1,
    kind: 'free',
    nodes: [
      { id: 'loose', label: 'Loose' },
      ...doc.nodes.map(n => ({ ...n, group: 'region:1' })),
    ],
    edges: doc.edges,
    groups: [{ id: 'region:1', layout: { name: 'custom:timeline' } }],
  };
}

describe('useKindMenu', () => {
  it('gives the kind’s rows for its own things, and none for others', () => {
    const { store, wrapper } = root(regionDoc());
    const { result } = renderHook(() => useKindMenu(), { wrapper });
    expect(result.current).toEqual([]);
    act(() => store.select(['launch']));
    expect(result.current).toEqual([
      { command: ADD, args: undefined, action: undefined, label: undefined },
      {
        command: ADD,
        args: { label: 'Milestone' },
        action: undefined,
        label: 'Add milestone after',
      },
    ]);
    act(() => store.select(['loose']));
    expect(result.current).toEqual([]);
    act(() => store.select(['loose', 'launch']));
    expect(result.current).toEqual([]);
  });

  it('gives a row that does an action in place of a command', () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'sequence',
      nodes: [
        { id: 'a', label: 'A', shape: 'lifeline' },
        { id: 'b', label: 'B', shape: 'lifeline' },
      ],
      edges: [{ id: 'm', from: 'a', to: 'b', variant: 'message' }],
    };
    const { store, wrapper } = withStore(doc);
    act(() => store.select(['m']));
    const { result } = renderHook(() => useKindMenu(), { wrapper });
    expect(result.current[0]).toEqual({
      command: undefined,
      args: undefined,
      action: 'selectFollowing',
      label: undefined,
    });
  });

  it('reads the words a host gives under the kind’s name', () => {
    const { store, wrapper } = root(timelineDoc(), {
      kinds: {
        'custom:timeline': {
          label: 'الخط الزمني',
          words: { addAfter: 'أضف حدثًا بعده', addMilestone: 'أضف معلمًا' },
        },
      },
    });
    act(() => store.select(['launch']));
    const menu = renderHook(() => useKindMenu(), { wrapper });
    expect(menu.result.current[1]?.label).toBe('أضف معلمًا');
    const add = renderHook(() => useCommand(ADD), { wrapper });
    expect(add.result.current.label).toBe('أضف حدثًا بعده');
    act(() => {
      add.result.current.run();
    });
    // The history names the step in the host's words too.
    const words = renderHook(() => useLabels(), { wrapper });
    const step = store.getState().history.undo[0];
    expect(step && stepLabel(step.name, words.result.current)).toBe(
      'أضف حدثًا بعده'
    );
  });
});

describe('useKindPanel', () => {
  it('reads each field on the selection, and writes it as one undo step', () => {
    const { store, wrapper } = root();
    const { result } = renderHook(() => useKindPanel(), { wrapper });
    expect(result.current).toEqual([]);
    act(() => store.select(['launch']));
    const [field] = result.current;
    expect(field?.field).toBe('milestone');
    expect(field?.type).toBe('switch');
    expect(field?.label).toBe('Milestone');
    expect(field?.value).toBe(false);
    act(() => field?.set(true));
    expect(store.getState().doc.nodes[1]?.shape).toBe('diamond');
    expect(result.current[0]?.value).toBe(true);
    act(() => store.select(['launch', 'today']));
    expect(result.current[0]?.value).toBe(MIXED);
    act(() => store.undo());
    expect(store.getState().doc).toEqual(timelineDoc());
  });

  it('leaves out a field that is not about every element selected', () => {
    const doc = timelineDoc();
    const { store, wrapper } = root({
      ...doc,
      nodes: [
        ...doc.nodes,
        { id: 'note', label: 'A note', meta: { about: 'launch' } },
      ],
    });
    const { result } = renderHook(() => useKindPanel(), { wrapper });
    act(() => store.select(['note']));
    expect(result.current).toEqual([]);
    act(() => store.select(['e1']));
    expect(result.current).toEqual([]);
  });
});

describe('useKindMenu for the library’s sequence diagram', () => {
  const SEQ: DiagramDoc = {
    version: 1,
    kind: 'sequence',
    nodes: [
      { id: 'a', label: 'A', shape: 'lifeline' },
      { id: 'b', label: 'B', shape: 'lifeline', drop: 3 },
    ],
    edges: [{ id: 'm0', from: 'a', to: 'b', variant: 'message' }],
  };

  it('gives the rows that select, space, align and tidy, with no kind given', () => {
    const { store, wrapper } = withStore(SEQ);
    const { result } = renderHook(() => useKindMenu(), { wrapper });
    expect(result.current).toEqual([]);
    act(() => store.select(['b']));
    expect(result.current).toEqual([
      {
        command: undefined,
        args: undefined,
        action: 'selectFollowing',
        label: undefined,
      },
      {
        command: 'distribute',
        args: { axis: 'h' },
        label: 'Space lifelines evenly',
      },
      { command: 'align', args: { edge: 'top' }, label: 'Align lifeline tops' },
      {
        command: 'tidySelection',
        args: undefined,
        label: 'Tidy up the selection',
      },
      { command: 'tidy', args: undefined, label: 'Tidy up the diagram' },
    ]);
  });

  it('runs a row as any command, and says when it would do nothing', () => {
    const { store, wrapper } = withStore(SEQ);
    act(() => store.select(['b']));
    const { result } = renderHook(
      () => ({
        tidy: useCommand('tidy'),
        space: useCommand('distribute', { axis: 'h' }),
      }),
      { wrapper }
    );
    expect(result.current.tidy.enabled).toBe(true);
    // One lifeline cannot be spaced.
    expect(result.current.space.enabled).toBe(false);
    act(() => result.current.tidy.run());
    expect(store.getState().doc.nodes[1]).not.toHaveProperty('drop');
    expect(result.current.tidy.enabled).toBe(false);
  });
});

describe('useKindPanel for the library’s sequence diagram', () => {
  /** Two lifelines and two messages, the second to its own lifeline. */
  const SEQ: DiagramDoc = {
    version: 1,
    kind: 'sequence',
    nodes: [
      { id: 'a', label: 'A', shape: 'lifeline' },
      { id: 'b', label: 'B', shape: 'lifeline' },
    ],
    edges: [
      { id: 'm0', from: 'a', to: 'b', variant: 'message' },
      { id: 'm1', from: 'b', to: 'b', variant: 'message' },
    ],
  };

  it('gives a message’s rows under its heading, with no kind given', () => {
    const { store, wrapper } = withStore(SEQ);
    const { result } = renderHook(() => useKindPanel(), { wrapper });
    act(() => store.select(['m1']));
    expect(
      result.current.map(f => [f.field, f.section, f.sectionLabel, f.label])
    ).toEqual([
      ['messageType', 'message', 'Message', 'Message'],
      ['space-above', 'message', 'Message', 'Space above'],
      ['loopSide', 'message', 'Message', 'Loop side'],
    ]);
    const [kind, space, side] = result.current;
    expect(kind?.choices.map(c => c.label)).toEqual(['Call', 'Async', 'Reply']);
    expect(kind?.value).toBe('sync');
    expect(kind?.isSet).toBeUndefined();
    expect(space?.isSet).toBe(false);
    expect(space?.resetLabel).toBe('Reset space above');
    expect(side?.value).toBe('loopRight');
    act(() => kind?.set('async'));
    expect(store.getState().doc.edges[1]?.messageType).toBe('async');
    act(() => result.current[1]?.set(24));
    expect(store.getState().doc.edges[1]?.room).toBe(24);
    expect(result.current[1]?.isSet).toBe(true);
    act(() => result.current[1]?.reset());
    expect(store.getState().doc.edges[1]?.room).toBeUndefined();
    // A message between two lifelines has no loop.
    act(() => store.select(['m0']));
    expect(result.current.map(f => f.field)).toEqual([
      'messageType',
      'space-above',
    ]);
  });

  it('cannot be changed on a locked message, nor moved with move off', () => {
    const { store, wrapper } = withStore({
      ...SEQ,
      edges: [{ ...(SEQ.edges[0] as DiagramEdge), locked: true }],
    });
    const { result } = renderHook(() => useKindPanel(), { wrapper });
    act(() => store.select(['m0']));
    expect(result.current.map(f => f.disabled)).toEqual([true, true]);
    act(() => {
      store.apply([{ op: 'update', id: 'm0', unset: ['locked'] }]);
      store.setPolicy({ abilities: { move: false } });
    });
    expect(result.current.map(f => f.disabled)).toEqual([false, true]);
  });

  it('gives way to a sequence kind the host gives', () => {
    const own = defineKind({ extends: sequence, name: 'sequence', panel: [] });
    const { store, wrapper } = withStore(SEQ, { kinds: [own] });
    act(() => store.setLayouts({ kinds: [own] }));
    const { result } = renderHook(() => useKindPanel(), { wrapper });
    act(() => store.select(['m1']));
    expect(result.current).toEqual([]);
  });
});

describe('useKindNodes', () => {
  it('offers the kind’s nodes in a document of the kind', () => {
    const { wrapper } = root();
    const { result } = renderHook(() => useKindNodes(), { wrapper });
    expect(result.current).toEqual([
      {
        type: 'event',
        label: 'Event',
        spec: { shape: 'round', label: 'Event', w: 120, h: 40 },
      },
      {
        type: 'milestone',
        label: 'Milestone',
        spec: { shape: 'diamond', label: 'Milestone', w: 120, h: 40 },
      },
    ]);
  });

  it('offers none for a selection outside a unit of a kind', () => {
    const { store, wrapper } = root(regionDoc());
    const { result } = renderHook(() => useKindNodes(), { wrapper });
    act(() => store.select(['loose']));
    expect(result.current).toEqual([]);
    act(() => store.select(['today']));
    expect(result.current.map(n => n.type)).toEqual(['event', 'milestone']);
  });

  it('gives a node’s icon with it and on the node it adds', () => {
    const kind = defineKind({
      extends: EDITED_TIMELINE,
      name: EDITED_TIMELINE.name,
      nodes: {
        milestone: { shape: 'diamond', label: 'Milestone', icon: 'bell' },
      },
    });
    const made = withStore(timelineDoc(), { kinds: [kind] });
    act(() => made.store.setLayouts({ kinds: [kind] }));
    const { result } = renderHook(() => useKindNodes(), {
      wrapper: made.wrapper,
    });
    const milestone = result.current.find(n => n.type === 'milestone');
    expect(milestone?.icon).toBe('bell');
    expect(milestone?.spec).toEqual({
      shape: 'diamond',
      label: 'Milestone',
      icon: 'bell',
    });
    expect(result.current.find(n => n.type === 'event')).not.toHaveProperty(
      'icon'
    );
  });
});
