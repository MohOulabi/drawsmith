/* A host's kind in an editor's store: its commands run by name as one
   undo step and under the switches, its own form of a built-in command
   runs in that command's place inside one unit, and what its things need
   is kept by delete, paste and text that arrives, wherever the kind's own
   commands do not run. */

import { describe, expect, expectTypeOf, it } from 'vitest';

import { deleteElements } from '../commands/elements';
import { collectElements, duplicate, paste } from '../commands/insert';
import { contextFor } from '../commands/model';
import { pure } from '../commands/test-commands';
import type { Command } from '../commands/types';
import { fromMermaid } from '../mermaid';
import type { DiagramDoc, Id } from '../model/types';
import { applyOps } from '../ops/apply';
import {
  commandRegistry,
  kindCommandProblems,
  runCommand,
} from '../parts/commands';
import { policyRefusal } from '../store/gate';
import { createDiagramStore } from '../store/store';
import { mergeArriving, startBase } from '../stream/merge';
import {
  type KindCommandContext,
  type KindCommands,
  REPLACEABLE_COMMANDS,
} from './commands';
import { defineKind, type Kind } from './kind';
import type { KindContext } from './moves';
import { EDITED_TIMELINE as TIMELINE, timelineDoc } from './test-timeline';
import { kindUnit, unitHolding, unitsOf, unmetAfter, unmetNeeds } from './unit';

const KINDS = [TIMELINE];
const ADD = 'custom:timeline/addAfter';

/** A timeline with a note on its middle event. */
function noted(): DiagramDoc {
  const d = timelineDoc();
  return {
    ...d,
    nodes: [
      ...d.nodes,
      { id: 'memo', label: 'Press day', meta: { about: 'launch' } },
    ],
  };
}

/** Two boxes on a free canvas beside a noted timeline held by a group. */
function canvas(): DiagramDoc {
  const events = noted();
  return {
    version: 1,
    nodes: [
      { id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 40 },
      { id: 'b', label: 'B', x: 0, y: 100, w: 100, h: 40 },
      ...events.nodes.map(n => ({ ...n, group: 'line' })),
    ],
    edges: [{ id: 'ab', from: 'a', to: 'b' }, ...events.edges],
    groups: [{ id: 'line', frame: false, layout: { name: 'custom:timeline' } }],
  };
}

const ids = (d: DiagramDoc) => d.nodes.map(n => n.id);
const lines = (d: DiagramDoc) => d.edges.map(e => `${e.from}>${e.to}`);

describe('a store given kinds', () => {
  it('holds them, and takes them again in place', () => {
    const store = createDiagramStore({ doc: timelineDoc(), kinds: KINDS });
    expect(store.getState().kinds).toBe(KINDS);
    let heard = 0;
    store.subscribe(() => heard++);
    store.setLayouts({ kinds: KINDS });
    expect(heard).toBe(0);
    store.setLayouts({});
    expect(heard).toBe(1);
    expect(store.getState().kinds).toBeUndefined();
  });
});

describe('the units of a kind', () => {
  it('are the document of the kind and each group whose rule names it', () => {
    expect(unitsOf(timelineDoc(), KINDS)).toEqual([
      { kind: TIMELINE, region: null },
    ]);
    expect(unitsOf(canvas(), KINDS)).toEqual([
      { kind: TIMELINE, region: 'line' },
    ]);
    expect(unitsOf(canvas(), undefined)).toEqual([]);
  });

  it('hold a selection that lies in one of them, and no other', () => {
    const doc = canvas();
    const held = (sel: Id[]) => unitHolding(doc, KINDS, TIMELINE, sel)?.region;
    expect(held(['launch', 'e1'])).toBe('line');
    expect(held(['launch', 'a'])).toBeUndefined();
    expect(held(['a'])).toBeUndefined();
    // The unit itself, selected, lies on the canvas.
    expect(held(['line'])).toBeUndefined();
    // With nothing selected: the only unit of the kind there is.
    expect(held([])).toBe('line');
    expect(unitHolding(timelineDoc(), KINDS, TIMELINE, [])?.region).toBeNull();
  });

  it('give a kind its own things and never the rest of the canvas', () => {
    const unit = kindUnit(canvas(), 'line', { selection: ['a', 'launch'] });
    expect(unit?.nodes.map(n => n.id)).toEqual([
      'founded',
      'launch',
      'today',
      'memo',
    ]);
    expect(unit?.edges.map(e => e.id)).toEqual(['e1', 'e2']);
    expect(unit?.node('a')).toBeUndefined();
    expect(unit?.edge('ab')).toBeUndefined();
    expect(unit?.selection).toEqual(['launch']);
    expect(unit?.region).toBe('line');
    // An id of the whole document's, not the unit's alone.
    expect(unit?.newId('node')).toBe('n1');
  });
});

describe("a kind's command", () => {
  it('joins the registry under the kind’s name, after the host’s own', () => {
    const registry = commandRegistry(undefined, KINDS);
    expect(registry.names().slice(-5)).toEqual([
      ADD,
      'custom:timeline/setMilestone',
      'custom:timeline/moveEvent',
      'custom:timeline/addEvent',
      'custom:timeline/shiftMilestone',
    ]);
    expect(registry.get(ADD)?.label).toBe('Add event after');
    expect(registry.get(ADD)?.needs).toEqual(['connect']);
    // Its own form of a built-in has no name of its own.
    expect(registry.has('custom:timeline/deleteElements')).toBe(false);
    expect(commandRegistry(undefined, KINDS)).toBe(registry);
    expect(commandRegistry().has(ADD)).toBe(false);
  });

  it('runs by name as one undo step, in a document of the kind', () => {
    const store = createDiagramStore({ doc: timelineDoc(), kinds: KINDS });
    store.select(['founded']);
    const out = runCommand(store, undefined, ADD, { label: 'Seed round' });
    expect(out.ok && out.changed).toBe(true);
    const doc = store.getState().doc;
    expect(ids(doc)).toEqual(['founded', 'n1', 'launch', 'today']);
    expect(lines(doc)).toEqual(['n1>launch', 'launch>today', 'founded>n1']);
    expect(store.getState().selection).toEqual(['n1']);
    expect(store.getState().history.undo.map(s => s.name.command)).toEqual([
      ADD,
    ]);
    store.undo();
    expect(store.getState().doc).toEqual(timelineDoc());
  });

  it('runs in a region of the kind, and nowhere else', () => {
    const store = createDiagramStore({ doc: canvas(), kinds: KINDS });
    store.select(['a']);
    expect(runCommand(store, undefined, ADD)).toMatchObject({ changed: false });
    store.select(['a', 'today']);
    expect(runCommand(store, undefined, ADD)).toMatchObject({ changed: false });
    store.select(['today']);
    expect(runCommand(store, undefined, ADD)).toMatchObject({ changed: true });
    const added = store.getState().doc.nodes.find(n => n.id === 'n1');
    expect(added?.group).toBe('line');
  });

  it('is kept by the switches it says it needs, and by read-only', () => {
    const entry = commandRegistry(undefined, KINDS).get(ADD);
    const run = entry?.run as Command<unknown>;
    for (const policy of [
      { abilities: { connect: false } },
      { readOnly: true },
    ]) {
      const store = createDiagramStore({
        doc: timelineDoc(),
        kinds: KINDS,
        ...policy,
      });
      store.select(['founded']);
      const st = store.getState();
      const ctx = contextFor(st.doc, { ...st });
      expect(policyRefusal(ctx, run, {}, entry?.needs)).not.toBeNull();
      expect(runCommand(store, undefined, ADD)).toMatchObject({
        changed: false,
      });
    }
  });

  it('reads the document alone: nothing drawn is in its context', () => {
    type Unit = KindCommandContext['unit'];
    expectTypeOf<Unit>().not.toHaveProperty('boxes');
    expectTypeOf<Unit>().not.toHaveProperty('lines');
    expectTypeOf<Unit>().not.toHaveProperty('layout');
    expectTypeOf<KindContext>().toHaveProperty('boxes');
    expectTypeOf<KindContext>().toExtend<Unit>();
    const seen: string[][] = [];
    const kind = defineKind({
      name: 'custom:probe',
      commands: {
        look: {
          run(ctx) {
            seen.push(Object.keys(ctx.unit).sort());
            return { ops: [] };
          },
        },
      } satisfies KindCommands,
    });
    const store = createDiagramStore({
      doc: { ...timelineDoc(), kind: 'custom:probe' },
      kinds: [kind],
    });
    runCommand(store, undefined, 'custom:probe/look');
    expect(seen).toEqual([
      [
        'direction',
        'doc',
        'edge',
        'edges',
        'newId',
        'node',
        'nodes',
        'region',
        'selection',
      ],
    ]);
  });
});

describe("a kind's own form of a built-in command", () => {
  it('is offered for a short written list', () => {
    expect(REPLACEABLE_COMMANDS).toEqual([
      'deleteElements',
      'duplicate',
      'paste',
    ]);
  });

  it('runs in the built-in’s place when the selection lies in one unit', () => {
    const store = createDiagramStore({ doc: canvas(), kinds: KINDS });
    store.select(['launch']);
    store.run(deleteElements, {});
    const doc = store.getState().doc;
    // The chain is joined round the event deleted, and its note went.
    expect(ids(doc)).toEqual(['a', 'b', 'founded', 'today']);
    expect(lines(doc)).toEqual(['a>b', 'founded>today']);
    // One step, named as the built-in command is.
    expect(store.getState().history.undo.map(s => s.name.command)).toEqual([
      'deleteElements',
    ]);
    store.undo();
    expect(store.getState().doc).toEqual(canvas());
  });

  it('runs on the elements a command names, not only the selection', () => {
    const store = createDiagramStore({ doc: timelineDoc(), kinds: KINDS });
    store.run(deleteElements, { ids: ['launch'] });
    expect(lines(store.getState().doc)).toEqual(['founded>today']);
  });

  it('does not run for a selection that reaches outside the unit', () => {
    const store = createDiagramStore({ doc: canvas(), kinds: KINDS });
    store.select(['launch', 'a']);
    store.run(deleteElements, {});
    const doc = store.getState().doc;
    // The built-in delete: no line joins the gap. The note still went.
    expect(ids(doc)).toEqual(['b', 'founded', 'today']);
    expect(lines(doc)).toEqual([]);
  });

  it('does not run without the kind, or called as a plain function', () => {
    const bare = createDiagramStore({ doc: timelineDoc() });
    bare.run(deleteElements, { ids: ['launch'] });
    expect(lines(bare.getState().doc)).toEqual([]);
    const direct = pure(
      timelineDoc(),
      deleteElements,
      { ids: ['launch'] },
      {
        kinds: KINDS,
      }
    );
    expect(lines(direct.doc)).toEqual([]);
  });

  it('is refused as the built-in is while its switch is off', () => {
    const store = createDiagramStore({
      doc: timelineDoc(),
      kinds: KINDS,
      abilities: { delete: false },
    });
    store.select(['launch']);
    const st = store.getState();
    expect(
      policyRefusal(contextFor(st.doc, { ...st }), deleteElements, {})
    ).toEqual({ by: 'ability', ability: 'delete' });
    expect(store.run(deleteElements, {})).toMatchObject({ changed: false });
    expect(store.getState().doc).toEqual(timelineDoc());
  });

  it('is also kept by a switch of its own', () => {
    const kind = defineKind({
      extends: TIMELINE,
      name: TIMELINE.name,
      commands: {
        deleteElements: {
          needs: ['connect'],
          run: (ctx, args) => deleteElements(ctx, args),
        },
      } satisfies KindCommands,
    });
    const store = createDiagramStore({
      doc: timelineDoc(),
      kinds: [kind],
      abilities: { connect: false },
    });
    store.select(['launch']);
    expect(store.run(deleteElements, {})).toMatchObject({ changed: false });
    // Outside a unit of the kind the built-in asks for `delete` alone.
    const free = createDiagramStore({
      doc: canvas(),
      kinds: [kind],
      abilities: { connect: false },
    });
    free.select(['a']);
    expect(free.run(deleteElements, {})).toMatchObject({ changed: true });
  });

  it('stands for paste where the selection is, and for duplicate', () => {
    const ran: string[] = [];
    const kind = defineKind({
      extends: TIMELINE,
      name: TIMELINE.name,
      commands: {
        paste: {
          run(ctx, args) {
            ran.push(`paste in ${ctx.unit.region}`);
            return paste(ctx, args);
          },
        },
        duplicate: {
          run(ctx, args) {
            ran.push(`duplicate in ${ctx.unit.region}`);
            return duplicate(ctx, args);
          },
        },
      } satisfies KindCommands,
    });
    const store = createDiagramStore({ doc: canvas(), kinds: [kind] });
    const elements = collectElements(canvas(), ['today']);
    store.select(['a']);
    store.run(paste, { elements });
    expect(ran).toEqual([]);
    store.select(['today']);
    store.run(paste, { elements });
    store.select(['today']);
    store.run(duplicate, {});
    expect(ran).toEqual(['paste in line', 'duplicate in line']);
    // With nothing selected a document of the kind is the unit.
    const whole = createDiagramStore({ doc: timelineDoc(), kinds: [kind] });
    whole.run(paste, { elements });
    expect(ran.at(-1)).toBe('paste in null');
    // Nothing to act on: the built-in, which does nothing.
    whole.clearSelection();
    whole.run(duplicate, {});
    expect(ran).toHaveLength(3);
  });
});

describe('what a kind says its things need', () => {
  it('is asked of every unit, of the kind’s own things', () => {
    expect(unmetNeeds(noted(), KINDS)).toEqual([]);
    const lost = {
      ...noted(),
      nodes: noted().nodes.filter(n => n.id !== 'launch'),
      edges: [],
    };
    expect(unmetNeeds(lost, KINDS)).toEqual(['memo']);
    expect(unmetNeeds(lost, undefined)).toEqual([]);
    // Something the unit does not hold is not there for the kind.
    const outside = canvas();
    outside.nodes = outside.nodes.map(n =>
      n.id === 'memo' ? { ...n, meta: { about: 'a' } } : n
    );
    expect(unmetNeeds(outside, KINDS)).toEqual(['memo']);
  });

  it('goes with a delete that the kind’s own delete does not run for', () => {
    // Select all but the last event, across the canvas and the unit.
    const r = pure(
      canvas(),
      deleteElements,
      {},
      { selection: ['a', 'founded', 'launch'], kinds: KINDS }
    );
    expect(ids(r.doc)).toEqual(['b', 'today']);
    // Without the kind the note is left pointing at nothing.
    const bare = pure(
      canvas(),
      deleteElements,
      {},
      {
        selection: ['a', 'founded', 'launch'],
      }
    );
    expect(ids(bare.doc)).toEqual(['b', 'today', 'memo']);
  });

  it('is one undo step with the delete, as a cut is', () => {
    const store = createDiagramStore({ doc: canvas(), kinds: KINDS });
    store.select(['a', 'launch']);
    store.run(deleteElements, {});
    expect(store.getState().history.undo).toHaveLength(1);
    store.undo();
    expect(store.getState().doc).toEqual(canvas());
  });

  it('follows on: what needed what went goes too', () => {
    const doc = noted();
    doc.nodes = [
      ...doc.nodes,
      { id: 'aside', label: 'See also', meta: { about: 'memo' } },
    ];
    const r = pure(doc, deleteElements, { ids: ['memo'] }, { kinds: KINDS });
    expect(ids(r.doc)).toEqual(['founded', 'launch', 'today']);
  });

  it('leaves a locked thing, and what already lacked something', () => {
    const doc = noted();
    doc.nodes = [
      ...doc.nodes.map(n => (n.id === 'memo' ? { ...n, locked: true } : n)),
      { id: 'stray', label: 'Stray', meta: { about: 'gone' } },
    ];
    const r = pure(doc, deleteElements, { ids: ['launch'] }, { kinds: KINDS });
    expect(ids(r.doc)).toEqual(['founded', 'today', 'memo', 'stray']);
  });

  it('keeps a pasted copy out when what it needs is not there', () => {
    const source = noted();
    const alone = collectElements(source, ['memo']);
    // Into a timeline without that event: the note has nothing to be on.
    const other: DiagramDoc = {
      ...timelineDoc(),
      nodes: timelineDoc().nodes.filter(n => n.id !== 'launch'),
      edges: [],
    };
    const out = pure(other, paste, { elements: alone }, { kinds: KINDS });
    expect(ids(out.doc)).toEqual(['founded', 'today']);
    expect(out.select).toEqual([]);
    // Where its event is, it lands.
    const kept = pure(
      timelineDoc(),
      paste,
      { elements: alone },
      {
        kinds: KINDS,
      }
    );
    expect(ids(kept.doc)).toEqual(['founded', 'launch', 'today', 'n1']);
    expect(kept.select).toEqual(['n1']);
    // And a duplicate is a paste.
    const twice = pure(source, duplicate, { ids: ['memo'] }, { kinds: KINDS });
    expect(twice.doc.nodes.at(-1)?.meta).toEqual({ about: 'launch' });
  });

  it('keeps arriving text out until what it needs is on the canvas', () => {
    const context = { held: new Set<Id>(), named: new Set<Id>() };
    const text = noted();
    // The first batch holds the events, and a person deletes one.
    const first = mergeArriving(
      { version: 1, nodes: [], edges: [] },
      timelineDoc(),
      startBase({ version: 1, nodes: [], edges: [] }),
      context
    );
    let on = applyOps({ version: 1, nodes: [], edges: [] }, first.ops);
    if (!on.ok) throw new Error('not applied');
    on = applyOps(on.doc, [{ op: 'remove', id: 'launch' }]);
    if (!on.ok) throw new Error('not applied');
    // The text goes on to a note about the deleted event: left out, as
    // the lines to that event are.
    const canvas = on.doc;
    const next = mergeArriving(canvas, text, first.base, {
      ...context,
      lacking: ops => unmetAfter(canvas, ops, KINDS),
    });
    expect(next.ops).toEqual([]);
    expect(next.added).toEqual([]);
    expect(next.base.ids.has('memo')).toBe(false);
    // Without the kind it would be written, pointing at nothing.
    const bare = mergeArriving(on.doc, text, first.base, {
      held: context.held,
      named: context.named,
    });
    expect(bare.added).toEqual(['memo']);
  });

  it('writes arriving text whose needs arrive with it, in any order', () => {
    const text = noted();
    text.nodes = [
      text.nodes.at(-1) as (typeof text.nodes)[0],
      ...text.nodes.slice(0, -1),
    ];
    const empty: DiagramDoc = { version: 1, nodes: [], edges: [] };
    const r = mergeArriving(empty, text, startBase(empty), {
      held: new Set(),
      named: new Set(),
      lacking: ops => unmetAfter(empty, ops, KINDS),
    });
    expect(r.added).toEqual(['memo', 'founded', 'launch', 'today', 'e1', 'e2']);
  });
});

describe('a rule of the sequence diagram’s, said as a need', () => {
  /* A sequence diagram takes a fragment with its last message
     (`emptiedParts`). A host's kind says the same in one answer: a
     fragment needs any one of the messages it names. */
  const CALLS: Kind = defineKind({
    name: 'custom:calls',
    editing: {
      needs(unit, element) {
        const messages = element.meta?.messages;
        if (!Array.isArray(messages)) return [];
        return messages.some(id => unit.edge(id as Id))
          ? []
          : (messages.slice(0, 1) as Id[]);
      },
    },
  });
  const calls: DiagramDoc = {
    version: 1,
    kind: 'custom:calls',
    nodes: [
      { id: 'W' },
      { id: 'A' },
      { id: 'D' },
      { id: 'loop', meta: { messages: ['poll'] } },
      { id: 'opt', meta: { messages: ['badge', 'write'] } },
    ],
    edges: [
      { id: 'start', from: 'W', to: 'A' },
      { id: 'poll', from: 'A', to: 'D' },
      { id: 'badge', from: 'A', to: 'W' },
      { id: 'write', from: 'A', to: 'D' },
    ],
  };

  it('takes a fragment with its last message, as ours does', () => {
    const read = fromMermaid(
      [
        'sequenceDiagram',
        '  W->>A: Start',
        '  loop every second',
        '    A->>D: Poll',
        '  end',
        '  opt cached',
        '    A->>W: Badge',
        '    A->>D: Write',
        '  end',
      ].join('\n')
    );
    if (read.status !== 'ok') throw new Error('not read');
    const ours = (ids: Id[]) =>
      pure(read.doc, deleteElements, { ids })
        .doc.nodes.filter(n => n.shape === 'fragment')
        .map(n => n.id);
    const theirs = (ids: Id[]) =>
      pure(calls, deleteElements, { ids }, { kinds: [CALLS] })
        .doc.nodes.filter(n => n.meta?.messages)
        .map(n => n.id);
    expect(ours(['message:1'])).toEqual(['fragment:1']);
    expect(theirs(['poll'])).toEqual(['opt']);
    expect(ours(['message:2'])).toEqual(['fragment:0', 'fragment:1']);
    expect(theirs(['badge'])).toEqual(['loop', 'opt']);
    expect(ours(['message:2', 'message:3'])).toEqual(['fragment:0']);
    expect(theirs(['badge', 'write'])).toEqual(['loop']);
    // A lifeline takes its messages, and so the fragments left empty.
    expect(ours(['D'])).toEqual(['fragment:1']);
    expect(theirs(['D'])).toEqual(['opt']);
  });
});

describe('kindCommandProblems', () => {
  it('says nothing of commands and keys that can be used', () => {
    expect(kindCommandProblems(TIMELINE)).toEqual([]);
    expect(kindCommandProblems(defineKind({ name: 'custom:plain' }))).toEqual(
      []
    );
  });

  it('names every problem in a sentence, and never throws', () => {
    const run = () => ({ ops: [] });
    const bad = {
      name: 'custom:bad',
      commands: {
        moveBy: { run },
        'add after': { run },
        hollow: {},
        loose: { run, needs: ['fly'] },
        worded: { run, label: 3 },
        fine: { run },
      },
      keys: {
        Enter: 'addAfer',
        Tab: 'fine',
        Delete: 'deleteElements',
        Space: { command: 'fine', when: 'sometimes', repeat: 'yes' },
        'Mod+K': {},
      },
    } as unknown as Kind;
    expect(kindCommandProblems(bad)).toEqual([
      'commands.moveBy: moveBy is a built-in command a kind cannot give its own form of (only deleteElements, duplicate and paste); give the command another name',
      "commands.add after: a command's name is letters, digits, ., _ or -, and custom:bad/add after must be no longer than a name may be",
      'commands.hollow.run must be a function',
      'commands.loose.needs must be a list of move, resize, rotate, connect, editText and delete',
      "commands.worded.label: a kind's command is named in the kind's words, under worded",
      'keys["Enter"]: no command is named addAfer, among the kind\'s own or the built-in ones',
      'keys["Space"].repeat must be true or false',
      'keys["Space"].when must be canvas or always',
      'keys["Mod+K"] must be a command\'s name, or an object with command',
    ]);
    expect(
      kindCommandProblems({
        name: 'custom:x',
        commands: 3,
        keys: 'Enter',
      } as unknown as Kind)
    ).toEqual(['commands must be an object', 'keys must be an object']);
    expect(kindCommandProblems(null as unknown as Kind)).toEqual([]);
  });

  it('fails the registry, naming each kind by its place', () => {
    const bad = [
      TIMELINE,
      { name: 'custom:bad', keys: { Enter: 'nothing' } } as unknown as Kind,
    ];
    expect(() => commandRegistry(undefined, bad)).toThrow(
      'kinds[1]: keys["Enter"]: no command is named nothing'
    );
  });
});

describe('commands and keys of a kind that starts from another', () => {
  it('are merged name by name, and null removes one', () => {
    const run = () => ({ ops: [] });
    const next = defineKind({
      extends: TIMELINE,
      name: TIMELINE.name,
      commands: { deleteElements: null, mark: { run } },
      keys: { 'Shift+Enter': null, M: 'mark' },
    });
    expect(Object.keys(next.commands ?? {})).toEqual([
      'addAfter',
      'setMilestone',
      'moveEvent',
      'addEvent',
      'shiftMilestone',
      'mark',
    ]);
    expect(next.keys).toEqual({ Enter: 'addAfter', M: 'mark' });
    expect(kindCommandProblems(next)).toEqual([]);
  });
});
