import { describe, expect, it } from 'vitest';

import { mulberry32, pick, type Rand, validDoc } from '../coerce/test-docs';
import { contextFor } from '../commands/model';
import {
  ABILITIES,
  ABILITY_COMMANDS,
  type Abilities,
  type Ability,
  abilitiesOf,
  type CanConnectQuestion,
  type EditPolicy,
} from '../commands/policy';
import { doc } from '../commands/test-commands';
import type { Command } from '../commands/types';
import type { DiagramDoc, Id } from '../model/types';
import { applyOps } from '../ops/apply';
import { BUILTIN_COMMANDS } from '../parts/commands';
import { policyRefusal, runUnderPolicy } from './gate';
import { createDiagramStore } from './store';

/* The editor's policy over every built-in command: each switch turns off
   exactly the commands its table lists, read-only turns off every one,
   `ignorePolicy` steps round both, and a program's ops still apply. */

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

interface Sample {
  doc?: DiagramDoc;
  selection?: readonly Id[];
  args: unknown;
}

/** A call of each built-in command that changes its document while
 *  everything is allowed. */
const SAMPLES: Record<string, Sample> = {
  addChild: { doc: MAP, args: { id: 'p' } },
  addSibling: { doc: MAP, args: { id: 'p' } },
  indent: { doc: MAP, args: { id: 'q' } },
  outdent: { doc: MAP, args: { id: 'q1' } },
  moveSibling: { doc: MAP, args: { id: 'q', dir: 'before' } },
  moveRow: { args: { id: 'k', compartment: 1, row: 0, dir: 'before' } },
  moveUnder: { doc: MAP, args: { id: 'q1', under: 'p' } },
  addConnectedNode: { selection: ['a'], args: { side: 'bottom' } },
  addMessage: { doc: SEQUENCE, args: { from: 'q', to: 'p', index: 0 } },
  addNode: { args: { node: { label: 'New' } } },
  addRow: { args: { id: 'k', compartment: 0, row: 0, text: 'more' } },
  addWaypoint: { args: { id: 'e', index: 0, at: { x: 160, y: 100 } } },
  align: { args: { ids: ['a', 'k'], edge: 'right' } },
  autoLayout: { args: { places: { a: { x: 5, y: 5 } } } },
  autoLayoutSelection: {
    args: { ids: ['a', 'b'], places: { a: { x: 5, y: 5 }, b: { x: 9, y: 9 } } },
  },
  // b drawn over a, so a step forward has something to pass.
  bringForward: {
    args: { ids: ['a'], boxes: { b: { x: 50, y: 10, w: 100, h: 40 } } },
  },
  bringToFront: { args: { ids: ['a'] } },
  clearWaypoints: { args: { ids: ['e'] } },
  connect: { args: { from: 'a', to: 'k' } },
  connectSelected: { selection: ['b', 'k'], args: {} },
  deleteElements: { args: { ids: ['a'] } },
  distribute: { args: { ids: ['a', 'b', 'k'], axis: 'h' } },
  duplicate: { args: { ids: ['a'] } },
  frameSelection: { args: { ids: ['a', 'b'] } },
  group: { args: { ids: ['a', 'b'] } },
  insertTemplate: {
    args: { template: doc({ nodes: [{ id: 't', label: 'T' }] }) },
  },
  matchSize: { args: { ids: ['a', 'k'] } },
  moveBy: { args: { ids: ['a'], by: { x: 5, y: 0 } } },
  moveGroup: { args: { id: 'g', over: 'a' } },
  moveLane: { doc: LANES, args: { id: 'l2', index: 0 } },
  moveLifeline: { doc: SEQUENCE, args: { id: 'q', index: 0 } },
  moveMessage: { doc: SEQUENCE, args: { id: 'n', index: 0 } },
  reorderByOne: { args: { id: 'a', dir: 'up' } },
  moveWaypoint: { args: { id: 'e', index: 0, at: { x: 150, y: 120 } } },
  paste: {
    args: {
      elements: { nodes: [{ id: 'p1', label: 'P' }], edges: [], groups: [] },
    },
  },
  patch: { args: { id: 'a', set: { name: 'First' } } },
  reconnect: { args: { id: 'e', end: 'to', target: 'k' } },
  relabel: { args: { id: 'a', label: 'Z' } },
  removeRow: { args: { id: 'k', compartment: 0, row: 0 } },
  removeWaypoint: { args: { id: 'e', index: 0 } },
  relabelGroup: { args: { id: 'g', label: 'H' } },
  reorderElement: { args: { id: 'a', over: 'b' } },
  resize: { args: { id: 'a', box: { x: 0, y: 0, w: 120, h: 50 } } },
  resizeBy: { args: { ids: ['a'], by: { x: 5, y: 0 } } },
  rotate: { args: { ids: ['a'], angle: 30 } },
  flip: { args: { ids: ['a', 'b'], axis: 'h' } },
  resizeSelection: {
    args: { ids: ['a', 'b'], to: { x: 0, y: 0, w: 600, h: 80 } },
  },
  reverseEdge: { args: { ids: ['e'] } },
  mergeEnds: { doc: INTO, args: { ids: ['at', 'bt'] } },
  separateEnds: { doc: MERGED, args: { ids: ['bt'] } },
  sendBackward: { args: { ids: ['b'] } },
  sendToBack: { args: { ids: ['b'] } },
  setBackdrop: { args: { ids: ['a'] } },
  setBackground: { args: { color: '#ff0000' } },
  setCollapsed: { args: { ids: ['g'], collapsed: true } },
  setFrame: { args: { ids: ['g'], frame: false } },
  setStack: { args: { ids: ['g'], axis: 'down' } },
  setDirection: { args: { direction: 'LR' } },
  setDocIcon: {
    args: {
      ids: ['a'],
      icon: {
        viewBox: [0, 0, 24, 24],
        paths: [{ d: 'M2 2h20v20H2z', paint: 'fill' }],
      },
    },
  },
  setGrid: { args: { grid: 'dots' } },
  setGridSize: { args: { size: 20 } },
  setGroup: { args: { ids: ['a'], group: 'g' } },
  setHidden: { args: { ids: ['a'] } },
  setLabelAt: { args: { id: 'e', at: 0.3, offset: 6 } },
  setLayout: { args: { layout: 'radial' } },
  setLocked: { args: { ids: ['a'] } },
  setRow: { args: { id: 'k', compartment: 0, row: 0, text: 'renamed' } },
  setWaypoints: { args: { id: 'e', waypoints: [{ x: 1, y: 2 }] } },
  styleSelection: { args: { ids: ['a'], style: { color: 'red' } } },
  tidy: { doc: CROOKED, args: {} },
  tidySelection: { doc: CROOKED, selection: ['a', 'b'], args: {} },
  toggleGrid: { args: {} },
  ungroup: { args: { ids: ['g'] } },
  addActivation: { doc: PARTS, args: { lifeline: 'p', from: 'm0', to: 'm3' } },
  moveActivation: { doc: PARTS, args: { id: 'bar', from: 'm3' } },
  resizeActivation: { doc: PARTS, args: { id: 'bar', to: 'm3' } },
  addNote: { doc: PARTS, args: { lifeline: 'r', index: 2, label: 'Hi' } },
  moveNote: { doc: PARTS, args: { id: 'note', lifeline: 'q' } },
  addFragment: { doc: PARTS, args: { ids: ['m0', 'm1'] } },
  setFragmentRange: { doc: PARTS, args: { id: 'alt', to: 'm4' } },
  moveFragment: { doc: PARTS, args: { id: 'alt', from: 'm2' } },
  addSection: { doc: PARTS, args: { id: 'alt', at: 'm3' } },
  moveSection: { doc: PARTS, args: { id: 'alt', index: 0, at: 'm3' } },
  removeSection: { doc: PARTS, args: { id: 'alt', index: 0 } },
  relabelSection: {
    doc: PARTS,
    args: { id: 'alt', index: 0, label: 'else no' },
  },
  spaceLifelines: {
    doc: PARTS,
    args: { ids: ['p', 'q', 'r'], stems: { p: 0, q: 100, r: 400 } },
  },
  alignLifelineTops: { doc: PARTS, args: { ids: ['p', 'q'] } },
  setCreatedBy: { doc: PARTS, args: { id: 'r', message: 'm1' } },
  setDestroyedBy: { doc: PARTS, args: { id: 'r', message: 'm4' } },
  tidySequence: { doc: PARTS, args: {} },
  keepDrawnSpacing: {
    doc: PLACED,
    args: { id: 'p', stems: { p: 40, q: 340 }, auto: { p: 40, q: 200 } },
  },
};

const NAMES = Object.keys(BUILTIN_COMMANDS);

function command(name: string): Command<unknown> {
  return BUILTIN_COMMANDS[name] as Command<unknown>;
}

/** Whether the sample of `name` changes its document under `policy`, as a
 *  pure command run and through a store, which must agree. */
function changes(
  name: string,
  policy: EditPolicy,
  ignorePolicy = false
): boolean {
  const s = SAMPLES[name] as Sample;
  const before = s.doc ?? PICTURE;
  const ctx = contextFor(before, {
    selection: s.selection ?? [],
    policy,
    ignorePolicy,
  });
  const pure = runUnderPolicy(ctx, command(name), s.args).ops.length > 0;
  const store = createDiagramStore({ doc: before, ...policy });
  store.select(s.selection ?? []);
  const out = store.run(command(name), s.args, { ignorePolicy });
  expect(out.ok).toBe(true);
  const stored = out.ok && out.changed;
  expect(stored).toBe(pure);
  return pure;
}

function off(ability: Ability): Abilities {
  return { [ability]: false };
}

const GOVERNED = new Set(ABILITIES.flatMap(a => ABILITY_COMMANDS[a]));

describe('the policy over every built-in command', () => {
  it('has a sample for every built-in command, and the table names only built-ins', () => {
    expect(Object.keys(SAMPLES).sort()).toEqual([...NAMES].sort());
    for (const name of GOVERNED) expect(NAMES).toContain(name);
    // No command is governed by two switches.
    expect(GOVERNED.size).toBe(
      ABILITIES.reduce((n, a) => n + ABILITY_COMMANDS[a].length, 0)
    );
  });

  it('lets every sample change its document with everything allowed', () => {
    for (const name of NAMES)
      expect([name, changes(name, {})]).toEqual([name, true]);
  });

  for (const ability of ABILITIES)
    it(`turns off exactly what ${ability} governs`, () => {
      const listed = new Set(ABILITY_COMMANDS[ability]);
      for (const name of NAMES)
        expect([name, changes(name, { abilities: off(ability) })]).toEqual([
          name,
          !listed.has(name),
        ]);
    });

  it('turns off every governed command with every switch off', () => {
    const none: Abilities = Object.fromEntries(ABILITIES.map(a => [a, false]));
    for (const name of NAMES)
      expect([name, changes(name, { abilities: none })]).toEqual([
        name,
        !GOVERNED.has(name),
      ]);
  });

  it('turns off every command when read-only, and ignorePolicy steps round it', () => {
    for (const name of NAMES) {
      expect([name, changes(name, { readOnly: true })]).toEqual([name, false]);
      expect([name, changes(name, { readOnly: true }, true)]).toEqual([
        name,
        true,
      ]);
    }
  });

  it('governs patch field by field', () => {
    const run = (set: Record<string, unknown>, abilities: Abilities) =>
      runUnderPolicy(
        contextFor(PICTURE, { policy: { abilities } }),
        command('patch'),
        { id: 'a', set }
      ).ops.length > 0;
    expect(run({ x: 3 }, off('move'))).toBe(false);
    expect(run({ w: 3 }, off('resize'))).toBe(false);
    expect(run({ angle: 30 }, off('rotate'))).toBe(false);
    expect(run({ flipX: true }, off('rotate'))).toBe(false);
    expect(run({ flipY: true }, off('rotate'))).toBe(false);
    expect(run({ flipX: true }, off('move'))).toBe(true);
    expect(run({ x: 3 }, off('rotate'))).toBe(true);
    expect(run({ label: 'Q' }, off('editText'))).toBe(false);
    expect(run({ name: 'Q' }, off('editText'))).toBe(true);
    expect(run({ x: 3 }, off('editText'))).toBe(true);
  });

  it('asks canConnect about connect, reconnect, connectSelected and addConnectedNode', () => {
    const asked: CanConnectQuestion[] = [];
    const canConnect = (q: CanConnectQuestion) => {
      asked.push(q);
      return { allowed: false, reason: 'not here' };
    };
    for (const name of [
      'connect',
      'reconnect',
      'connectSelected',
      'addConnectedNode',
    ])
      expect(changes(name, { canConnect })).toBe(false);
    expect(asked.map(q => [q.from.id, q.to.id, q.dragging])).toEqual([
      ['a', 'k', 'to'],
      ['a', 'k', 'to'],
      ['a', 'k', 'to'],
      ['a', 'k', 'to'],
      ['b', 'k', 'to'],
      ['b', 'k', 'to'],
      ['a', 'n1', 'to'],
      ['a', 'n1', 'to'],
    ]);
    const ctx = contextFor(PICTURE, { policy: { canConnect } });
    expect(
      policyRefusal(ctx, command('connect'), { from: 'a', to: 'b' })
    ).toEqual({
      by: 'canConnect',
      from: { id: 'a', port: undefined },
      to: { id: 'b', port: undefined },
      reason: 'not here',
    });
    // Saying yes lets them through; a function that throws counts as yes.
    expect(changes('connect', { canConnect: () => true })).toBe(true);
    const warn = console.warn;
    console.warn = () => {};
    try {
      expect(
        changes('connect', {
          canConnect: () => {
            throw new Error('broken');
          },
        })
      ).toBe(true);
    } finally {
      console.warn = warn;
    }
  });

  it('keeps locks as they were with every switch on', () => {
    const locked = doc({
      ...PICTURE,
      nodes: PICTURE.nodes.map(n =>
        n.id === 'a' ? { ...n, locked: true } : n
      ),
    });
    const store = createDiagramStore({ doc: locked });
    expect(
      store.run(command('moveBy'), { ids: ['a'], by: { x: 1, y: 0 } })
    ).toMatchObject({ changed: false });
    expect(
      store.run(
        command('moveBy'),
        { ids: ['a'], by: { x: 1, y: 0 } },
        {
          ignorePolicy: true,
        }
      )
    ).toMatchObject({ changed: true });
  });
});

describe('the store holds the policy', () => {
  it('takes it at creation and changes it in place, telling listeners', () => {
    const store = createDiagramStore({ doc: PICTURE, abilities: off('move') });
    expect(abilitiesOf(store.getState().policy).move).toBe(false);
    let told = 0;
    store.subscribe(() => told++);
    const was = store.getState().policy;
    store.setPolicy({ abilities: { move: false, resize: true } });
    expect(told).toBe(0);
    expect(store.getState().policy).toBe(was);
    store.setPolicy({});
    expect(told).toBe(1);
    expect(abilitiesOf(store.getState().policy).move).toBe(true);
  });

  it('keeps undo and redo from a read-only editor', () => {
    const store = createDiagramStore({ doc: PICTURE });
    store.run(command('moveBy'), { ids: ['a'], by: { x: 1, y: 0 } });
    store.setPolicy({ readOnly: true });
    expect(store.getState().canUndo).toBe(false);
    expect(store.undo()).toBe(false);
    expect(store.goTo(null)).toBe(false);
    store.setPolicy({});
    expect(store.getState().canUndo).toBe(true);
    expect(store.undo()).toBe(true);
  });
});

/** Arguments for `name` drawn from what `d` holds, valid or not. */
function randomArgs(rand: Rand, name: string, d: DiagramDoc): unknown {
  const ids = [
    ...d.nodes.map(n => n.id),
    ...d.edges.map(e => e.id),
    ...(d.groups ?? []).map(g => g.id),
    'missing',
  ];
  const id = () => pick(rand, ids);
  const some = () => ids.filter(() => rand() < 0.4);
  const at = () => ({
    x: Math.round(rand() * 400),
    y: Math.round(rand() * 400),
  });
  const base = SAMPLES[name]?.args as Record<string, unknown>;
  const out: Record<string, unknown> = { ...base };
  for (const key of Object.keys(out))
    if (
      key === 'id' ||
      key === 'from' ||
      key === 'to' ||
      key === 'target' ||
      key === 'over'
    )
      out[key] = id();
    else if (key === 'ids') out[key] = some();
    else if (key === 'at') out[key] = at();
    else if (key === 'by')
      out[key] = { x: rand() * 20 - 10, y: rand() * 20 - 10 };
  if (
    name === 'tidy' ||
    name === 'tidySelection' ||
    name === 'align' ||
    name === 'distribute'
  )
    out.ids = some();
  return out;
}

describe('over random documents', () => {
  it('no built-in command changes one with every switch off (governed ones) or read-only', () => {
    const rand = mulberry32(20261114);
    const none: Abilities = Object.fromEntries(ABILITIES.map(a => [a, false]));
    let programs = 0;
    for (let i = 0; i < 150; i++) {
      const d = validDoc(rand);
      const ids = [...d.nodes, ...d.edges].map(el => el.id);
      const selection = ids.filter(() => rand() < 0.3);
      for (const name of NAMES) {
        const args = randomArgs(rand, name, d);
        const text = JSON.stringify(d);
        for (const policy of [{ abilities: none }, { readOnly: true }]) {
          if (!policy.readOnly && !GOVERNED.has(name)) continue;
          const store = createDiagramStore({ doc: d, ...policy });
          store.select(selection);
          let out: unknown;
          try {
            out = store.run(command(name), args);
          } catch {
            continue;
          }
          expect([name, out]).toMatchObject([name, { changed: false }]);
          expect(JSON.stringify(store.getState().doc)).toBe(text);
          // A program's own edit still goes through, both ways.
          let given: readonly unknown[] = [];
          try {
            given = command(name)(
              contextFor(d, { selection, ignorePolicy: true }),
              args
            ).ops;
          } catch {
            continue;
          }
          if (given.length === 0) continue;
          const applied = applyOps(d, given);
          if (!applied.ok) continue;
          programs++;
          const again = store.run(command(name), args, { ignorePolicy: true });
          expect(again).toMatchObject({ ok: true, changed: true });
          expect(
            createDiagramStore({ doc: d, ...policy }).apply(given as never)
          ).toMatchObject({ ok: true, changed: true });
        }
      }
    }
    expect(programs).toBeGreaterThan(200);
    // Every built-in command twice over 150 documents: a few seconds, more
    // on a busy machine.
  }, 30_000);
});
