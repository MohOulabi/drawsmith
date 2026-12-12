// @vitest-environment happy-dom
import type { DiagramDoc, Id } from '@drawsmith/core';
import {
  ABILITIES,
  ABILITY_COMMANDS,
  type Abilities,
  BUILTIN_COMMANDS,
  type Command,
  createDiagramStore,
  type EditPolicy,
} from '@drawsmith/core/edit';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { EditorRoot } from '../parts';
import { useCommands } from './use-command';
import { useAbilities } from './use-diagram';

/* Every built-in command as a control sees it: `useCommands` reports it
   enabled exactly when running it would change the document, so with a
   switch off, or read-only, every control built on it turns off by
   itself. */

const doc = (d: Record<string, unknown>): DiagramDoc =>
  ({ version: 1, nodes: [], edges: [], ...d }) as DiagramDoc;

const PICTURE = doc({
  nodes: [
    { id: 'a', x: 0, y: 0, w: 100, h: 40, label: 'A' },
    { id: 'b', x: 200, y: 0, w: 100, h: 40, label: 'B' },
    { id: 'c', x: 400, y: 10, w: 100, h: 40, label: 'C', group: 'g' },
    {
      id: 'k',
      x: 10,
      y: 200,
      w: 120,
      h: 80,
      label: 'K',
      compartments: [['field'], ['method()']],
    },
  ],
  edges: [
    {
      id: 'e',
      from: 'a',
      to: 'b',
      label: 'go',
      waypoints: [{ x: 150, y: 100 }],
    },
  ],
  groups: [{ id: 'g', label: 'G', x: 380, y: -20, w: 160, h: 100 }],
});

/** Two swimlanes, one under the other. */
const LANES = doc({
  nodes: [{ id: 's', label: 'S', x: 20, y: 20, w: 80, h: 40, group: 'l1' }],
  edges: [],
  groups: [
    { id: 'l1', label: 'One', x: 0, y: 0, w: 300, h: 100 },
    { id: 'l2', label: 'Two', x: 0, y: 100, w: 300, h: 100 },
  ],
});

const SEQUENCE = doc({
  kind: 'sequence',
  nodes: [
    { id: 'p', shape: 'lifeline', label: 'P' },
    { id: 'q', shape: 'lifeline', label: 'Q' },
  ],
  edges: [
    { id: 'm', from: 'p', to: 'q', variant: 'message', y: 50 },
    { id: 'n', from: 'q', to: 'p', variant: 'message', y: 90 },
  ],
});

/** A sequence diagram with its parts: three lifelines (q's header
 *  dropped), five messages (m3 nudged), a bar on q, a note over p and an
 *  alt over m1 to m3 whose else starts at m2. */
const PARTS = doc({
  kind: 'sequence',
  nodes: [
    { id: 'p', shape: 'lifeline', label: 'P' },
    { id: 'q', shape: 'lifeline', label: 'Q', drop: 30 },
    { id: 'r', shape: 'lifeline', label: 'R' },
    {
      id: 'bar',
      shape: 'rect',
      label: '',
      lifeline: 'q',
      messageRange: { from: 1, to: 2 },
    },
    {
      id: 'note',
      shape: 'note',
      label: 'N',
      lifeline: 'p',
      messageRange: { from: 0, to: 1 },
    },
    {
      id: 'alt',
      shape: 'fragment',
      label: 'alt',
      messageRange: { from: 1, to: 3 },
      branches: [{ at: 2, label: 'else' }],
    },
  ],
  edges: [
    { id: 'm0', from: 'p', to: 'q', variant: 'message' },
    { id: 'm1', from: 'q', to: 'r', variant: 'message' },
    { id: 'm2', from: 'r', to: 'q', variant: 'message' },
    { id: 'm3', from: 'q', to: 'p', variant: 'message', room: 2 },
    { id: 'm4', from: 'p', to: 'r', variant: 'message' },
  ],
});

/** A mind map: a root with two branches, the second with a child. */
const MAP = doc({
  kind: 'mindmap',
  nodes: [
    { id: 'r', label: 'Root' },
    { id: 'p', label: 'P' },
    { id: 'q', label: 'Q' },
    { id: 'q1', label: 'Q1' },
  ],
  edges: [
    { id: 'rp', from: 'r', to: 'p' },
    { id: 'rq', from: 'r', to: 'q' },
    { id: 'qq1', from: 'q', to: 'q1' },
  ],
});

/** A sequence diagram that holds every place: two lifelines and a
 *  message. */
const PLACED = doc({
  kind: 'sequence',
  nodes: [
    { id: 'p', shape: 'lifeline', label: 'P', x: 0, y: 0 },
    { id: 'q', shape: 'lifeline', label: 'Q', x: 300, y: 0 },
  ],
  edges: [{ id: 'm', from: 'p', to: 'q', variant: 'message', y: 120 }],
});

const CROOKED = doc({
  nodes: [
    { id: 'a', x: 0, y: 0, w: 100, h: 40 },
    { id: 'b', x: 200, y: 3, w: 100, h: 40 },
  ],
});

/** A call of each built-in command that changes its document while
 *  everything is allowed: [document, selection, arguments]. */
/** Two lines into one node: apart, and on one point. */
const INTO = doc({
  nodes: [
    { id: 'a', x: 0, y: 0, w: 100, h: 40 },
    { id: 'b', x: 0, y: 200, w: 100, h: 40 },
    { id: 't', x: 300, y: 100, w: 100, h: 40 },
  ],
  edges: [
    { id: 'at', from: 'a', to: 't', toPort: 'left', toAt: 0.3 },
    { id: 'bt', from: 'b', to: 't' },
  ],
});
const MERGED = doc({
  ...INTO,
  edges: INTO.edges.map(e => ({ ...e, toPort: 'left', toAt: 0.3 })),
});

const SAMPLES: Record<string, [DiagramDoc, Id[], unknown]> = {
  addChild: [MAP, ['p'], {}],
  addSibling: [MAP, ['p'], {}],
  indent: [MAP, ['q'], {}],
  outdent: [MAP, ['q1'], {}],
  moveSibling: [MAP, ['q'], { dir: 'before' }],
  moveRow: [PICTURE, [], { id: 'k', compartment: 1, row: 0, dir: 'before' }],
  moveUnder: [MAP, [], { id: 'q1', under: 'p' }],
  addConnectedNode: [PICTURE, ['a'], { side: 'bottom' }],
  addMessage: [SEQUENCE, [], { from: 'q', to: 'p', index: 0 }],
  addNode: [PICTURE, [], { node: { label: 'New' } }],
  addRow: [PICTURE, [], { id: 'k', compartment: 0, row: 0, text: 'more' }],
  addWaypoint: [PICTURE, [], { id: 'e', index: 0, at: { x: 160, y: 100 } }],
  align: [PICTURE, [], { ids: ['a', 'k'], edge: 'right' }],
  autoLayout: [PICTURE, [], { places: { a: { x: 5, y: 5 } } }],
  autoLayoutSelection: [
    PICTURE,
    [],
    { ids: ['a', 'b'], places: { a: { x: 5, y: 5 }, b: { x: 9, y: 9 } } },
  ],
  // b drawn over a, so a step forward has something to pass.
  bringForward: [
    PICTURE,
    [],
    { ids: ['a'], boxes: { b: { x: 50, y: 10, w: 100, h: 40 } } },
  ],
  bringToFront: [PICTURE, [], { ids: ['a'] }],
  clearWaypoints: [PICTURE, [], { ids: ['e'] }],
  connect: [PICTURE, [], { from: 'a', to: 'k' }],
  connectSelected: [PICTURE, ['b', 'k'], {}],
  deleteElements: [PICTURE, [], { ids: ['a'] }],
  distribute: [PICTURE, [], { ids: ['a', 'b', 'k'], axis: 'h' }],
  duplicate: [PICTURE, [], { ids: ['a'] }],
  frameSelection: [PICTURE, [], { ids: ['a', 'b'] }],
  group: [PICTURE, [], { ids: ['a', 'b'] }],
  insertTemplate: [
    PICTURE,
    [],
    { template: doc({ nodes: [{ id: 't', label: 'T' }] }) },
  ],
  matchSize: [PICTURE, [], { ids: ['a', 'k'] }],
  moveBy: [PICTURE, [], { ids: ['a'], by: { x: 5, y: 0 } }],
  moveGroup: [PICTURE, [], { id: 'g', over: 'a' }],
  moveLane: [LANES, [], { id: 'l2', index: 0 }],
  moveLifeline: [SEQUENCE, [], { id: 'q', index: 0 }],
  moveMessage: [SEQUENCE, [], { id: 'n', index: 0 }],
  reorderByOne: [PICTURE, [], { id: 'a', dir: 'up' }],
  moveWaypoint: [PICTURE, [], { id: 'e', index: 0, at: { x: 150, y: 120 } }],
  paste: [
    PICTURE,
    [],
    { elements: { nodes: [{ id: 'p1', label: 'P' }], edges: [], groups: [] } },
  ],
  patch: [PICTURE, [], { id: 'a', set: { name: 'First' } }],
  reconnect: [PICTURE, [], { id: 'e', end: 'to', target: 'k' }],
  relabel: [PICTURE, [], { id: 'a', label: 'Z' }],
  removeRow: [PICTURE, [], { id: 'k', compartment: 0, row: 0 }],
  removeWaypoint: [PICTURE, [], { id: 'e', index: 0 }],
  relabelGroup: [PICTURE, [], { id: 'g', label: 'H' }],
  reorderElement: [PICTURE, [], { id: 'a', over: 'b' }],
  resize: [PICTURE, [], { id: 'a', box: { x: 0, y: 0, w: 120, h: 50 } }],
  resizeBy: [PICTURE, [], { ids: ['a'], by: { x: 5, y: 0 } }],
  resizeSelection: [
    PICTURE,
    [],
    { ids: ['a', 'b'], to: { x: 0, y: 0, w: 600, h: 80 } },
  ],
  reverseEdge: [PICTURE, [], { ids: ['e'] }],
  mergeEnds: [INTO, [], { ids: ['at', 'bt'] }],
  separateEnds: [MERGED, [], { ids: ['bt'] }],
  rotate: [PICTURE, [], { ids: ['a'], angle: 30 }],
  flip: [PICTURE, [], { ids: ['a', 'b'], axis: 'h' }],
  sendBackward: [PICTURE, [], { ids: ['b'] }],
  sendToBack: [PICTURE, [], { ids: ['b'] }],
  setBackground: [PICTURE, [], { color: '#ff0000' }],
  setCollapsed: [PICTURE, [], { ids: ['g'], collapsed: true }],
  setDirection: [PICTURE, [], { direction: 'LR' }],
  setDocIcon: [
    PICTURE,
    [],
    {
      ids: ['a'],
      icon: {
        viewBox: [0, 0, 24, 24],
        paths: [{ d: 'M2 2h20v20H2z', paint: 'fill' }],
      },
    },
  ],
  setGrid: [PICTURE, [], { grid: 'dots' }],
  setGridSize: [PICTURE, [], { size: 20 }],
  setFrame: [PICTURE, [], { ids: ['g'], frame: false }],
  setGroup: [PICTURE, [], { ids: ['a'], group: 'g' }],
  setStack: [PICTURE, [], { ids: ['g'], axis: 'down' }],
  setBackdrop: [PICTURE, [], { ids: ['a'] }],
  setHidden: [PICTURE, [], { ids: ['a'] }],
  setLabelAt: [PICTURE, [], { id: 'e', at: 0.3, offset: 6 }],
  setLayout: [PICTURE, [], { layout: 'radial' }],
  setLocked: [PICTURE, [], { ids: ['a'] }],
  setRow: [PICTURE, [], { id: 'k', compartment: 0, row: 0, text: 'renamed' }],
  setWaypoints: [PICTURE, [], { id: 'e', waypoints: [{ x: 1, y: 2 }] }],
  styleSelection: [PICTURE, [], { ids: ['a'], style: { color: 'red' } }],
  tidy: [CROOKED, [], {}],
  tidySelection: [CROOKED, ['a', 'b'], {}],
  toggleGrid: [PICTURE, [], {}],
  ungroup: [PICTURE, [], { ids: ['g'] }],
  addActivation: [PARTS, [], { lifeline: 'p', from: 'm0', to: 'm3' }],
  moveActivation: [PARTS, [], { id: 'bar', from: 'm3' }],
  resizeActivation: [PARTS, [], { id: 'bar', to: 'm3' }],
  addNote: [PARTS, [], { lifeline: 'r', index: 2, label: 'Hi' }],
  moveNote: [PARTS, [], { id: 'note', lifeline: 'q' }],
  addFragment: [PARTS, [], { ids: ['m0', 'm1'] }],
  setFragmentRange: [PARTS, [], { id: 'alt', to: 'm4' }],
  moveFragment: [PARTS, [], { id: 'alt', from: 'm2' }],
  addSection: [PARTS, [], { id: 'alt', at: 'm3' }],
  moveSection: [PARTS, [], { id: 'alt', index: 0, at: 'm3' }],
  removeSection: [PARTS, [], { id: 'alt', index: 0 }],
  relabelSection: [PARTS, [], { id: 'alt', index: 0, label: 'else no' }],
  spaceLifelines: [
    PARTS,
    [],
    { ids: ['p', 'q', 'r'], stems: { p: 0, q: 100, r: 400 } },
  ],
  alignLifelineTops: [PARTS, [], { ids: ['p', 'q'] }],
  setCreatedBy: [PARTS, [], { id: 'r', message: 'm1' }],
  setDestroyedBy: [PARTS, [], { id: 'r', message: 'm4' }],
  tidySequence: [PARTS, [], {}],
  keepDrawnSpacing: [
    PLACED,
    [],
    { id: 'p', stems: { p: 40, q: 340 }, auto: { p: 40, q: 200 } },
  ],
};

const NAMES = Object.keys(BUILTIN_COMMANDS);

/** Whether a control built on `useCommands` shows the sample of `name`
 *  enabled under the root's `policy`, checked against what the store does
 *  when it is run. */
function shownEnabled(name: string, policy: EditPolicy): boolean {
  const [d, selection, args] = SAMPLES[name] as [DiagramDoc, Id[], unknown];
  const store = createDiagramStore({ doc: d });
  store.select(selection);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <EditorRoot store={store} {...policy}>
      {children}
    </EditorRoot>
  );
  const calls = [{ name, args }];
  const { result, unmount } = renderHook(() => useCommands(calls), {
    wrapper,
  });
  const enabled = result.current[0]?.enabled === true;
  const before = store.getState().doc;
  act(() => {
    store.run(BUILTIN_COMMANDS[name] as Command<unknown>, args);
  });
  // What the control said is what running it does.
  expect([name, store.getState().doc !== before]).toEqual([name, enabled]);
  unmount();
  return enabled;
}

describe('a control built on useCommands', () => {
  it('has a sample for every built-in command', () => {
    expect(Object.keys(SAMPLES).sort()).toEqual([...NAMES].sort());
  });

  it('is enabled for every sample with everything allowed', () => {
    for (const name of NAMES)
      expect([name, shownEnabled(name, {})]).toEqual([name, true]);
  });

  for (const ability of ABILITIES)
    it(`turns off by itself with ${ability} off, and only then`, () => {
      const abilities: Abilities = { [ability]: false };
      const governed = new Set(ABILITY_COMMANDS[ability]);
      for (const name of NAMES)
        expect([name, shownEnabled(name, { abilities })]).toEqual([
          name,
          !governed.has(name),
        ]);
    });

  it('turns off for every command when read-only', () => {
    for (const name of NAMES)
      expect([name, shownEnabled(name, { readOnly: true })]).toEqual([
        name,
        false,
      ]);
  });
});

describe('useAbilities', () => {
  it('says what the root gives, and follows a change in place', () => {
    const store = createDiagramStore({ doc: PICTURE });
    let policy: EditPolicy = { abilities: { resize: false } };
    const wrapper = ({ children }: { children: ReactNode }) => (
      <EditorRoot store={store} {...policy}>
        {children}
      </EditorRoot>
    );
    const { result, rerender } = renderHook(() => useAbilities(), {
      wrapper,
    });
    expect(result.current).toEqual({
      move: true,
      resize: false,
      rotate: true,
      connect: true,
      editText: true,
      delete: true,
      readOnly: false,
    });
    policy = { readOnly: true };
    rerender();
    expect(result.current).toEqual({
      move: false,
      resize: false,
      rotate: false,
      connect: false,
      editText: false,
      delete: false,
      readOnly: true,
    });
    policy = {};
    rerender();
    expect(result.current.readOnly).toBe(false);
    expect(result.current.resize).toBe(true);
  });

  it('leaves a store’s own policy alone when the root is given none', () => {
    const store = createDiagramStore({ doc: PICTURE, readOnly: true });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <EditorRoot store={store}>{children}</EditorRoot>
    );
    const { result } = renderHook(() => useAbilities(), { wrapper });
    expect(result.current.readOnly).toBe(true);
  });
});
