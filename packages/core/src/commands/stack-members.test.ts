import { describe, expect, it } from 'vitest';

import { fromMermaid } from '../mermaid/from-mermaid';
import { toMermaid } from '../mermaid/write/to-mermaid';
import type { DiagramDoc, Id } from '../model/types';
import { addConnectedNode } from './add-connected';
import { setGroup, stackStep } from './frames';
import { contextFor } from './model';
import { frameSelection } from './structure';
import { pure, undoable } from './test-commands';
import { addChild, addSibling, moveSibling } from './tree';

function read(text: string): DiagramDoc {
  const r = fromMermaid(text);
  if (r.status !== 'ok') throw new Error(r.status);
  return r.doc;
}

const timeline = (): DiagramDoc =>
  read('timeline\n  section S\n    2020 : a : b\n    2021 : c');
const journey = (): DiagramDoc =>
  read(
    'journey\n  section One\n    a: 5: Me\n    b: 2\n  section Two\n    c: 3'
  );

/** The document's text as a timeline or a journey, the type it says. */
const text = (doc: DiagramDoc): string => toMermaid(doc).text;

describe('a timeline edited as stacks', () => {
  it('moves an event within its period by a drop', () => {
    const r = undoable(timeline(), setGroup, {
      ids: ['event:1'],
      group: 'period:0',
      index: 0,
    });
    expect(text(r.doc)).toContain('2020 : b : a');
  });

  it('moves an event to another period by a drop', () => {
    const r = undoable(timeline(), setGroup, {
      ids: ['event:0'],
      group: 'period:1',
      index: 1,
    });
    expect(text(r.doc)).toContain('2020 : b\n');
    expect(text(r.doc)).toContain('2021 : c : a');
  });

  it('moves a period earlier by a drop and by Move earlier', () => {
    const dropped = undoable(timeline(), setGroup, {
      ids: ['period:1'],
      group: 'section:0',
      index: 0,
    });
    const moved = undoable(timeline(), moveSibling, {
      id: 'period:1',
      dir: 'before',
    });
    for (const r of [dropped, moved])
      expect(text(r.doc)).toContain('    2021 : c\n    2020 : a : b');
    expect(moved.selection).toEqual(['period:1']);
  });

  it('moves an event later with Move later and the arrow keys alike', () => {
    const doc = timeline();
    const moved = undoable(doc, moveSibling, { id: 'event:0', dir: 'after' });
    expect(text(moved.doc)).toContain('2020 : b : a');
    const key = stackStep(contextFor(doc, { selection: ['event:0'] }), {
      x: 0,
      y: 1,
    });
    expect(key).toEqual({ ids: ['event:0'], group: 'period:0', index: 1 });
    // At the end there is nowhere to go.
    expect(pure(doc, moveSibling, { id: 'event:1', dir: 'after' }).ops).toEqual(
      []
    );
  });

  it('adds an event at the end of a period, and after an event, like it', () => {
    const last = undoable(timeline(), addChild, {
      id: 'period:0',
      node: { id: 'new', label: 'z' },
    });
    expect(last.doc.nodes.find(n => n.id === 'new')).toEqual({
      id: 'new',
      label: 'z',
      shape: 'round',
      w: 160,
      style: { color: 'teal' },
      group: 'period:0',
    });
    expect(text(last.doc)).toContain('2020 : a : b : z');
    expect(last.selection).toEqual(['new']);
    const next = undoable(timeline(), addSibling, {
      id: 'event:0',
      node: { id: 'new', label: 'z' },
    });
    expect(text(next.doc)).toContain('2020 : a : z : b');
  });

  it('adds the first event of an empty period like the events beside it, in its colour', () => {
    const empty = pure(timeline(), addSibling, { id: 'period:0' });
    const period = empty.doc.groups?.find(
      g => !timeline().groups?.some(o => o.id === g.id)
    );
    if (!period) throw new Error('no new period');
    const first = undoable(empty.doc, addChild, {
      id: period.id,
      node: { id: 'new', label: 'z' },
    });
    expect(first.doc.nodes.find(n => n.id === 'new')).toEqual({
      id: 'new',
      label: 'z',
      shape: 'round',
      w: 160,
      style: { color: 'teal' },
      group: period.id,
    });
    // A period of another colour gives the event its own.
    const recoloured: DiagramDoc = {
      ...empty.doc,
      groups: empty.doc.groups?.map(g =>
        g.id === period.id ? { ...g, style: { ...g.style, color: 'rose' } } : g
      ),
    };
    const rose = pure(recoloured, addChild, {
      id: period.id,
      node: { id: 'new' },
    });
    expect(rose.doc.nodes.find(n => n.id === 'new')?.style).toEqual({
      color: 'rose',
    });
    // A task of a journey's new stage is like the stage before's last,
    // its colour its own, since stages wear none.
    const stage = pure(journey(), addSibling, { id: 'section:0' });
    const fresh = stage.doc.groups?.find(
      g => !journey().groups?.some(o => o.id === g.id)
    );
    if (!fresh) throw new Error('no new stage');
    const task = pure(stage.doc, addChild, {
      id: fresh.id,
      node: { id: 'new' },
    });
    expect(task.doc.nodes.find(n => n.id === 'new')).toMatchObject({
      shape: 'rect',
      style: { color: 'amber' },
    });
  });

  it('adds a period after a period, like it and empty, by the keys and the menu', () => {
    for (const r of [
      undoable(timeline(), addSibling, { id: 'period:0' }),
      undoable(timeline(), frameSelection, { ids: ['period:0'] }),
    ]) {
      const added = r.doc.groups?.find(g => g.id === r.selection[0]);
      expect(added).toMatchObject({
        label: '',
        group: 'section:0',
        style: { header: true, rail: 'dashed', color: 'teal' },
        layout: { name: 'stack' },
      });
      expect(text(r.doc)).toContain('2020 : a : b\n    #160;\n    2021 : c');
    }
  });

  it('adds a section after a section on a board that stacks down', () => {
    const doc = read('timeline TD\n  section S\n    1 : a');
    const r = undoable(doc, frameSelection, { ids: ['section:0'] });
    const added = r.doc.groups?.find(g => g.id === r.selection[0]);
    expect(added).toMatchObject({
      group: 'board',
      layout: { name: 'stack' },
    });
  });

  it('adds the next event from an event, with no line, before it from the top', () => {
    const doc = timeline();
    const boxes = { 'event:0': { x: 0, y: 40, w: 160, h: 40 } };
    const below = undoable(
      doc,
      addConnectedNode,
      { id: 'event:0', side: 'bottom', boxes },
      ['event:0']
    );
    expect(below.doc.edges).toEqual([]);
    const made = below.doc.nodes.find(n => n.id === below.selection[0]);
    expect(made).toMatchObject({ shape: 'round', group: 'period:0', w: 160 });
    expect(made?.x).toBeUndefined();
    expect(text(below.doc)).toContain('2020 : a : #160; : b');
    const above = pure(doc, addConnectedNode, {
      id: 'event:0',
      side: 'top',
      boxes,
    });
    expect(text(above.doc)).toContain('2020 : #160; : a : b');
  });

  it('leaves a locked period as it is', () => {
    const doc = timeline();
    const locked: DiagramDoc = {
      ...doc,
      groups: doc.groups?.map(g =>
        g.id === 'period:0' ? { ...g, locked: true } : g
      ),
    };
    expect(pure(locked, addChild, { id: 'period:0' }).ops).toEqual([]);
    expect(
      pure(locked, moveSibling, { id: 'period:0', dir: 'after' }).ops
    ).toEqual([]);
  });
});

describe('a user journey edited as stacks', () => {
  it('moves a task to another stage, and a stage earlier', () => {
    const task = undoable(journey(), setGroup, {
      ids: ['task:0'],
      group: 'section:1',
      index: 1,
    });
    expect(text(task.doc)).toContain('section Two\n    c: 3\n    a: 5: Me');
    const stage = undoable(journey(), moveSibling, {
      id: 'section:1',
      dir: 'before',
    });
    expect(text(stage.doc).indexOf('section Two')).toBeLessThan(
      text(stage.doc).indexOf('section One')
    );
  });

  it('adds a task after a task from the side the stage runs on, and a stage after a stage', () => {
    const boxes = { 'task:0': { x: 0, y: 40, w: 160, h: 60 } };
    const next = undoable(journey(), addConnectedNode, {
      id: 'task:0',
      side: 'right',
      boxes,
    });
    expect(next.doc.nodes.find(n => n.id === next.selection[0])).toMatchObject({
      shape: 'rect',
      group: 'section:0',
      style: { color: 'emerald' },
    });
    const stage = undoable(journey(), addSibling, { id: 'section:0' });
    const ids = (stage.doc.groups ?? []).map(g => g.id as Id);
    expect(ids.indexOf(stage.selection[0] as Id)).toBe(
      ids.indexOf('section:0') + 1
    );
  });
});
