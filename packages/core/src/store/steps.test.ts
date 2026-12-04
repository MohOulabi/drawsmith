import { describe, expect, it } from 'vitest';
import * as C from '../commands';
import { doc } from '../commands/test-commands';
import type { DiagramDoc } from '../model/types';
import { applyOps } from '../ops/apply';
import { type CommandEntry, runCommand } from '../parts/commands';
import type { DiagramStore, OpsEvent } from './store';
import { createDiagramStore } from './store';

const FLOW: DiagramDoc = doc({
  nodes: [
    { id: 'a', label: 'Cart', x: 0, y: 0 },
    { id: 'b', label: 'Checkout', x: 200, y: 0 },
    { id: 'c', label: 'Paid?', name: 'Payment check', x: 400, y: 0 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
});

const bytes = (store: DiagramStore) => JSON.stringify(store.getState().doc);
const names = (store: DiagramStore) =>
  store.getState().history.undo.map(s => s.name);

describe('the steps of a history', () => {
  it('names each step by its command and what it acted on', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.run(C.relabel, { id: 'a', label: 'Basket' });
    store.run(C.moveBy, { ids: ['a', 'b', 'c'], by: { x: 5, y: 0 } });
    store.run(C.connect, { from: 'b', to: 'c' });
    store.run(C.addNode, { node: { label: 'Ship' }, at: { x: 0, y: 99 } });
    store.select(['c']);
    store.run(C.deleteElements, {});
    store.run(C.setDirection, { direction: 'LR' });
    expect(names(store)).toEqual([
      { command: 'setDirection', ids: [], value: 'LR' },
      { command: 'deleteElements', ids: ['c'], names: ['Payment check'] },
      { command: 'addNode', ids: ['n1'], names: ['Ship'] },
      {
        command: 'connect',
        ids: ['b', 'c'],
        names: ['Checkout', 'Payment check'],
      },
      { command: 'moveBy', ids: ['a', 'b', 'c'] },
      { command: 'relabel', ids: ['a'], names: ['Basket'], value: 'Basket' },
    ]);
  });

  it('says when setGroup only gave a card another turn in its column', () => {
    const store = createDiagramStore({
      doc: doc({
        nodes: [
          { id: 'a', label: 'A', group: 'todo' },
          { id: 'b', label: 'B', group: 'todo' },
        ],
        groups: [
          { id: 'todo', label: 'To do', layout: { name: 'stack' } },
          { id: 'done', label: 'Done', layout: { name: 'stack' } },
        ],
      }),
    });
    store.run(C.setGroup, { ids: ['b'], group: 'todo', index: 0 });
    store.run(C.setGroup, { ids: ['a'], group: 'done' });
    expect(names(store)).toEqual([
      { command: 'setGroup', ids: ['a'], names: ['A'] },
      { command: 'setGroup', ids: ['b'], names: ['B'], value: 'reordered' },
    ]);
  });

  it("says the length a lifeline's tail was given, and null when given back", () => {
    const store = createDiagramStore({
      doc: doc({
        kind: 'sequence',
        nodes: [{ id: 'l', shape: 'lifeline', label: 'API' }],
      }),
    });
    store.run(C.resize, { id: 'l', stem: 120 });
    store.run(C.resize, { id: 'l', stem: null });
    store.run(C.resize, { id: 'l', box: { x: 0, y: 0, w: 90, h: 40 } });
    expect(names(store)).toEqual([
      { command: 'resize', ids: ['l'], names: ['API'] },
      { command: 'resize', ids: ['l'], names: ['API'], value: null },
      { command: 'resize', ids: ['l'], names: ['API'], value: 120 },
    ]);
  });

  it('says when a reconnect only moved an end along its side', () => {
    const store = createDiagramStore({
      doc: {
        ...FLOW,
        edges: [{ id: 'ab', from: 'a', to: 'b', toPort: 'left' }],
      },
    });
    store.run(C.reconnect, {
      id: 'ab',
      end: 'to',
      target: 'b',
      port: 'left',
      at: 0.3,
    });
    store.run(C.reconnect, { id: 'ab', end: 'to', target: 'c', port: 'top' });
    expect(names(store).map(n => n.value)).toEqual([undefined, 'along']);
  });

  it('says whether a label was placed or given back', () => {
    const store = createDiagramStore({
      doc: { ...FLOW, edges: [{ id: 'ab', from: 'a', to: 'b', label: 'go' }] },
    });
    store.run(C.setLabelAt, { id: 'ab', at: 0.3, offset: 4 });
    store.run(C.setLabelAt, { id: 'ab', at: null });
    expect(names(store).map(n => [n.command, n.ids, n.value])).toEqual([
      ['setLabelAt', ['ab'], null],
      ['setLabelAt', ['ab'], 0.3],
    ]);
  });

  it('says which way a flag was turned when the command was not told', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.run(C.setHidden, { ids: ['a'] });
    store.run(C.setLocked, { ids: ['b'], locked: true });
    expect(names(store).map(n => n.value)).toEqual([true, true]);
  });

  it('leaves ops unnamed and takes a name the caller gives', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.apply([{ op: 'update', id: 'a', set: { label: 'x' } }]);
    store.apply([{ op: 'update', id: 'a', set: { label: 'y' } }], {
      step: { label: 'Imported' },
    });
    store.run(C.relabel, { id: 'a', label: 'z' }, { step: { label: 'Typed' } });
    expect(names(store)).toEqual([
      { label: 'Typed' },
      { label: 'Imported' },
      {},
    ]);
  });

  it('names a host command by the name it was run under', () => {
    const commands: CommandEntry[] = [
      {
        name: 'custom:stamp',
        run: () => ({ ops: [{ op: 'update', id: 'a', set: { label: 'S' } }] }),
      },
    ];
    const store = createDiagramStore({ doc: FLOW });
    runCommand(store, commands, 'custom:stamp', {});
    runCommand(store, commands, 'relabel', { id: 'b', label: 'T' });
    expect(names(store).map(n => n.command)).toEqual([
      'relabel',
      'custom:stamp',
    ]);
  });

  it('names a gesture by its first command, with that command’s last words', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.select(['a']);
    const typing = store.gesture();
    typing.run(C.relabel, { id: 'a', label: 'Cart' });
    typing.run(C.relabel, { id: 'a', label: 'Cart a' });
    typing.run(C.patch, { id: 'a', set: { h: 80 } });
    typing.run(C.relabel, { id: 'a', label: 'Cart again' });
    typing.commit();
    const drag = store.gesture();
    for (let i = 0; i < 5; i++) drag.run(C.moveBy, { by: { x: 1, y: 0 } });
    drag.run(C.setGroup, { group: null });
    drag.commit();
    const named = store.gesture({ step: { label: 'Drew' } });
    named.run(C.moveBy, { by: { x: 1, y: 0 } });
    named.commit();
    store.transact(() => {
      store.run(C.relabel, { id: 'b', label: 'B1' });
      store.run(C.relabel, { id: 'b', label: 'B2' });
    });
    store.transact(() => store.run(C.relabel, { id: 'b', label: 'B3' }), {
      step: { label: 'Both' },
    });
    expect(names(store)).toEqual([
      { label: 'Both' },
      { command: 'relabel', ids: ['b'], names: ['B2'], value: 'B2' },
      { label: 'Drew' },
      { command: 'moveBy', ids: ['a'], names: ['Cart again'] },
      {
        command: 'relabel',
        ids: ['a'],
        names: ['Cart again'],
        value: 'Cart again',
      },
    ]);
  });

  it('keeps the first name for a merged run', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.run(C.styleSelection, { ids: ['a'], style: { strokeWidth: 2 } });
    const v = store.getState().version;
    store.run(
      C.styleSelection,
      { ids: ['a'], style: { strokeWidth: 3 } },
      { merge: true, ifVersion: v }
    );
    expect(store.getState().history.undo).toHaveLength(1);
    expect(names(store)[0]).toMatchObject({ command: 'styleSelection' });
  });

  it('keeps each step the same object and the list the same until it changes', () => {
    const store = createDiagramStore({ doc: FLOW });
    store.run(C.relabel, { id: 'a', label: '1' });
    store.run(C.relabel, { id: 'a', label: '2' });
    const list = store.getState().history;
    const [two, one] = list.undo;
    store.select(['b']);
    expect(store.getState().history).toBe(list);
    store.undo();
    const after = store.getState().history;
    expect(after.undo).toEqual([one]);
    expect(after.undo[0]).toBe(one);
    expect(after.redo[0]).toBe(two);
    expect(new Set([one?.id, two?.id]).size).toBe(2);
  });

  it('says how many older steps the limit dropped, until a load', () => {
    const store = createDiagramStore({ doc: FLOW, historyLimit: 3 });
    for (let i = 0; i < 5; i++)
      store.run(C.relabel, { id: 'a', label: `${i}` });
    expect(store.getState().history).toMatchObject({ dropped: 2 });
    expect(store.getState().history.undo).toHaveLength(3);
    store.load(FLOW);
    expect(store.getState().history).toEqual({
      undo: [],
      redo: [],
      dropped: 0,
    });
  });

  it('records the time by the clock it is given, and none without one', () => {
    let t = 1000;
    const timed = createDiagramStore({ doc: FLOW, clock: () => t++ });
    timed.run(C.relabel, { id: 'a', label: 'x' });
    timed.run(C.relabel, { id: 'a', label: 'y' });
    expect(timed.getState().history.undo.map(s => s.at)).toEqual([1001, 1000]);
    const plain = createDiagramStore({ doc: FLOW });
    plain.run(C.relabel, { id: 'a', label: 'x' });
    expect(plain.getState().history.undo[0]).not.toHaveProperty('at');
  });
});

describe('going to a step', () => {
  function edited(): { store: DiagramStore; states: string[] } {
    const store = createDiagramStore({ doc: FLOW });
    const states = [bytes(store)];
    store.run(C.relabel, { id: 'a', label: 'Basket' });
    states.push(bytes(store));
    store.run(C.moveBy, { ids: ['a', 'b'], by: { x: 10, y: 5 } });
    states.push(bytes(store));
    store.run(C.connect, { from: 'b', to: 'c' });
    states.push(bytes(store));
    store.run(C.deleteElements, { ids: ['a'] });
    states.push(bytes(store));
    store.run(C.styleSelection, { ids: ['b'], style: { fill: 'sky' } });
    states.push(bytes(store));
    return { store, states };
  }

  it('lands where repeated undo lands, byte for byte, in one change', () => {
    const { store, states } = edited();
    const copy = { doc: store.getState().doc };
    const events: OpsEvent[] = [];
    let told = 0;
    store.onOps(e => events.push(e));
    store.subscribe(() => told++);
    const target = store.getState().history.undo[3];
    expect(target?.name.command).toBe('moveBy');
    expect(store.goTo(target?.id ?? -1)).toBe(true);
    expect(bytes(store)).toBe(states[2]);
    expect(told).toBe(1);
    expect(events).toHaveLength(1);
    expect(events[0]?.source).toBe('undo');
    const r = applyOps(copy.doc, events[0]?.ops ?? []);
    expect(r.ok && JSON.stringify(r.doc)).toBe(states[2]);
    const back = applyOps(store.getState().doc, events[0]?.inverse ?? []);
    expect(back.ok && JSON.stringify(back.doc)).toBe(states[5]);
    expect(store.getState().history.undo[0]).toBe(target);
    expect(store.getState().history.redo).toHaveLength(3);
  });

  it('goes forward, to the start, and refuses an unknown step', () => {
    const { store, states } = edited();
    const steps = store.getState().history.undo;
    expect(store.goTo(null)).toBe(true);
    expect(bytes(store)).toBe(states[0]);
    expect(store.getState().history.redo).toEqual([...steps].reverse());
    let told = 0;
    store.subscribe(() => told++);
    expect(store.goTo(steps[1]?.id ?? -1)).toBe(true);
    expect(bytes(store)).toBe(states[4]);
    expect(told).toBe(1);
    expect(store.goTo(steps[1]?.id ?? -1)).toBe(true);
    expect(told).toBe(1);
    expect(store.goTo(9999)).toBe(false);
    expect(told).toBe(1);
    expect(store.getState().history.undo[0]).toBe(steps[1]);
  });

  it('drops the steps ahead when a new edit follows a jump back', () => {
    const { store } = edited();
    const steps = store.getState().history.undo;
    store.goTo(steps[2]?.id ?? -1);
    expect(store.getState().history.redo).toHaveLength(2);
    store.run(C.relabel, { id: 'b', label: 'New' });
    expect(store.getState().history.redo).toEqual([]);
    expect(store.getState().history.undo).toHaveLength(4);
  });

  it('commits an open gesture first, then undoes it with the rest', () => {
    const { store, states } = edited();
    const g = store.gesture();
    g.run(C.moveBy, { ids: ['b'], by: { x: 1, y: 1 } });
    expect(store.goTo(null)).toBe(true);
    expect(bytes(store)).toBe(states[0]);
    expect(store.getState().history.redo).toHaveLength(6);
  });
});
