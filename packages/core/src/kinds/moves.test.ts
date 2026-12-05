/* A kind's moves as the kind object holds them: started from another
   kind's name by name, checked when the kind is given, and run by the
   commands a landing names. */

import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../model/types';
import { kindCommandProblems, runCommand } from '../parts/commands';
import { createDiagramStore } from '../store/store';
import { defineKind, type Kind } from './kind';
import type { Move } from './moves';
import { EDITED_TIMELINE, timelineDoc } from './test-timeline';

const order = (d: DiagramDoc) => d.nodes.map(n => n.id);
const lines = (d: DiagramDoc) => d.edges.map(e => `${e.from}>${e.to}`).sort();

function open(doc = timelineDoc()) {
  return createDiagramStore({ doc, kinds: [EDITED_TIMELINE] });
}

describe("a kind's moves, started from another kind", () => {
  const drop: Move = { land: () => null };

  it('are merged name by name, and null takes one out', () => {
    const mine = defineKind({
      extends: EDITED_TIMELINE,
      name: 'custom:roadmap',
      editing: { moves: { milestone: null, phase: drop } },
    });
    const moves = mine.editing?.moves ?? {};
    expect(Object.keys(moves)).toEqual(['event', 'slide', 'phase']);
    expect(moves.event).toBe(EDITED_TIMELINE.editing?.moves?.event);
    expect(moves.phase).toBe(drop);
    // What it left alone is kept, and the kind it started from is whole.
    expect(mine.editing?.add).toBe(EDITED_TIMELINE.editing?.add);
    expect(Object.keys(EDITED_TIMELINE.editing?.moves ?? {})).toEqual([
      'event',
      'milestone',
      'slide',
    ]);
  });

  it('are all taken out by null', () => {
    const mine = defineKind({
      extends: EDITED_TIMELINE,
      name: 'custom:roadmap',
      editing: { moves: null },
    });
    expect(mine.editing?.moves).toBeUndefined();
    expect(mine.editing?.connect).toBe(EDITED_TIMELINE.editing?.connect);
  });
});

describe("the checks of a kind's moves", () => {
  it('pass the timeline', () => {
    expect(kindCommandProblems(EDITED_TIMELINE)).toEqual([]);
  });

  it('name each thing that is not a move', () => {
    const bad = {
      name: 'custom:bad',
      editing: {
        moves: { a: {}, b: { land: () => null, of: 'nodes', step: 1 }, c: 3 },
        add: 'yes',
        connect: {},
      },
    } as unknown as Kind;
    expect(kindCommandProblems(bad)).toEqual([
      'editing.moves.a must be an object with land',
      'editing.moves.b.of must be a function',
      'editing.moves.b.step must be a function',
      'editing.moves.c must be an object with land',
      'editing.add must be a function that gives a landing or null',
      'editing.connect must be a function that gives a landing or null',
    ]);
    expect(
      kindCommandProblems({
        name: 'custom:bad',
        editing: { moves: [] },
      } as unknown as Kind)
    ).toEqual(['editing.moves must be an object of moves by name']);
  });
});

describe('the commands the timeline lands with', () => {
  const run = (store: ReturnType<typeof open>, name: string, args: unknown) =>
    runCommand(store, undefined, `custom:timeline/${name}`, args);

  it('moves an event to a turn among the others and joins the chain', () => {
    const store = open();
    run(store, 'moveEvent', { id: 'founded', index: 2 });
    expect(order(store.getState().doc)).toEqual(['launch', 'today', 'founded']);
    expect(lines(store.getState().doc)).toEqual([
      'launch>today',
      'today>founded',
    ]);
    run(store, 'moveEvent', { id: 'founded', index: 1 });
    expect(order(store.getState().doc)).toEqual(['launch', 'founded', 'today']);
    expect(lines(store.getState().doc)).toEqual([
      'founded>today',
      'launch>founded',
    ]);
    // Its own turn changes nothing.
    const again = run(store, 'moveEvent', { id: 'founded', index: 1 });
    expect(again.ok && again.changed).toBe(false);
    store.undo();
    store.undo();
    expect(store.getState().doc).toEqual(timelineDoc());
  });

  it('adds an event at a turn, joined in', () => {
    const store = open();
    run(store, 'addEvent', { node: { label: 'Beta' }, index: 1 });
    const doc = store.getState().doc;
    const added = doc.nodes[1]?.id as string;
    expect(doc.nodes.map(n => n.label)).toEqual([
      'Founded',
      'Beta',
      'Launch',
      'Today',
    ]);
    expect(lines(doc)).toEqual(
      [`founded>${added}`, `${added}>launch`, 'launch>today'].sort()
    );
    expect(store.getState().selection).toEqual([added]);
  });

  it('slides a milestone off its place and back', () => {
    const store = open();
    const shift = () => store.getState().doc.nodes[1]?.meta;
    run(store, 'shiftMilestone', { id: 'launch', shift: 12.4 });
    expect(shift()).toEqual({ shift: 12 });
    run(store, 'shiftMilestone', { id: 'launch', shift: 0 });
    expect(shift()).toBeUndefined();
  });

  it('obeys the switches its commands need', () => {
    const store = createDiagramStore({
      doc: timelineDoc(),
      kinds: [EDITED_TIMELINE],
      abilities: { move: false },
    });
    run(store, 'moveEvent', { id: 'founded', index: 2 });
    expect(store.getState().doc).toEqual(timelineDoc());
  });
});
