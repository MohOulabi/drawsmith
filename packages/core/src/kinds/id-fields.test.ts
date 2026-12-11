/* Ids a kind keeps in fields of its own (`Kind.editing.idFields`): a copy
   names the copy of what it named, copying takes along what names a
   copied thing, anything else is kept as written, and arriving text under
   an id already taken has its fields renamed with it. And a kind's own
   form of a built-in command, which runs the built-in on its own terms. */

import { describe, expect, it } from 'vitest';

import { deleteElements } from '../commands/elements';
import { collectElements, duplicate, paste } from '../commands/insert';
import { pure } from '../commands/test-commands';
import type { DiagramDoc, DiagramNode, Id } from '../model/types';
import type { Op } from '../ops/types';
import { createDiagramStore } from '../store/store';
import { mergeArriving, startBase } from '../stream/merge';
import type { KindTypes } from './commands';
import { kindIdFields } from './find';
import { defineKind } from './kind';
import { kindProblems } from './problems';
import { EDITED_TIMELINE, timelineDoc } from './test-timeline';

/** The test timeline, whose notes name their event in `meta.about`. */
const NOTED = defineKind({
  extends: EDITED_TIMELINE,
  name: EDITED_TIMELINE.name,
  editing: { idFields: ['meta.about'] },
});
const KINDS = [NOTED];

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

const node = (doc: DiagramDoc, id: Id): DiagramNode | undefined =>
  doc.nodes.find(n => n.id === id);

describe('the fields a kind says hold ids', () => {
  it('are checked, and read once per list', () => {
    expect(kindProblems(NOTED)).toEqual([]);
    expect(kindIdFields(KINDS)).toEqual(['meta.about']);
    expect(kindIdFields(KINDS)).toBe(kindIdFields(KINDS));
    const bad = defineKind({
      name: 'custom:bad',
      editing: { idFields: ['meta..about'] },
    });
    expect(kindProblems(bad)).toEqual([
      "editing.idFields must be a list of dot paths to the fields that hold ids, as 'meta.stage'",
    ]);
  });

  it('name the copy of what they named when both are copied', () => {
    const r = pure(
      noted(),
      duplicate,
      { ids: ['launch', 'memo'] },
      { kinds: KINDS }
    );
    const [event, note] = r.doc.nodes.slice(-2) as [DiagramNode, DiagramNode];
    expect(event.label).toBe('Launch');
    expect(event.id).not.toBe('launch');
    expect(note.meta).toEqual({ about: event.id });
  });

  it('take along what names a copied thing', () => {
    const copied = collectElements(noted(), ['launch'], KINDS);
    expect(copied.nodes.map(n => n.id)).toEqual(['launch', 'memo']);
    // Without the kinds a copy takes the event alone, as before.
    expect(collectElements(noted(), ['launch']).nodes).toHaveLength(1);
    const r = pure(noted(), duplicate, { ids: ['launch'] }, { kinds: KINDS });
    const [event, note] = r.doc.nodes.slice(-2) as [DiagramNode, DiagramNode];
    expect(note.meta).toEqual({ about: event.id });
  });

  it('keep an id that names something not copied as written', () => {
    const alone = collectElements(noted(), ['memo'], KINDS);
    const r = pure(noted(), paste, { elements: alone }, { kinds: KINDS });
    expect(r.doc.nodes.at(-1)?.meta).toEqual({ about: 'launch' });
    // Where it names nothing, what the note needs leaves it out.
    const other: DiagramDoc = {
      ...timelineDoc(),
      nodes: timelineDoc().nodes.filter(n => n.id !== 'launch'),
      edges: [],
    };
    const out = pure(other, paste, { elements: alone }, { kinds: KINDS });
    expect(out.doc.nodes.map(n => n.id)).toEqual(['founded', 'today']);
  });

  it('rename a list of ids, and a field deeper in', () => {
    const LINKED = defineKind({
      name: 'custom:linked',
      editing: { idFields: ['meta.links', 'meta.at.node'] },
    });
    const doc: DiagramDoc = {
      version: 1,
      kind: 'custom:linked',
      nodes: [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B', meta: { links: ['a', 'x'], at: { node: 'a' } } },
      ],
      edges: [],
    };
    const r = pure(doc, duplicate, { ids: ['a', 'b'] }, { kinds: [LINKED] });
    const [a, b] = r.doc.nodes.slice(-2) as [DiagramNode, DiagramNode];
    expect(b.meta).toEqual({ links: [a.id, 'x'], at: { node: a.id } });
  });

  it('follow arriving text given another id', () => {
    // A person's own node holds the id the text gives its event.
    const canvas: DiagramDoc = {
      version: 1,
      kind: 'custom:timeline',
      nodes: [{ id: 'launch', label: 'Mine', w: 120, h: 40 }],
      edges: [],
    };
    const r = mergeArriving(canvas, noted(), startBase(canvas), {
      held: new Set(),
      named: new Set(),
      idFields: kindIdFields(KINDS),
    });
    const event = r.base.ids.get('launch') as Id;
    const note = r.base.ids.get('memo') as Id;
    expect(event).not.toBe('launch');
    const add = r.ops.find(op => op.op === 'add' && op.node?.id === note);
    expect(add?.op === 'add' && add.node?.meta).toEqual({ about: event });
    expect(node(canvas, 'launch')?.label).toBe('Mine');
  });
});

describe('a kind’s own form of a built-in command', () => {
  /** A delete that moves the notes of a deleted event to the event
   *  before it, then deletes as the editor does. */
  const MOVING = defineKind<KindTypes>({
    extends: EDITED_TIMELINE,
    name: EDITED_TIMELINE.name,
    commands: {
      deleteElements: {
        run(ctx, args) {
          const going = new Set(args.ids ?? ctx.selection);
          const events = ctx.unit.nodes.filter(n => !n.meta?.about);
          const before: Op[] = [];
          for (const n of ctx.unit.nodes) {
            const about = n.meta?.about;
            if (typeof about !== 'string' || !going.has(about)) continue;
            const at = events.findIndex(e => e.id === about);
            const home = events.slice(0, at).findLast(e => !going.has(e.id));
            if (home)
              before.push({
                op: 'update',
                id: n.id,
                set: { meta: { about: home.id } },
              });
          }
          return ctx.builtin(args, { before });
        },
      },
    },
  });

  it('runs the built-in on the document its own ops leave, as one step', () => {
    const store = createDiagramStore({ doc: noted(), kinds: [MOVING] });
    store.select(['launch']);
    store.run(deleteElements, {});
    const doc = store.getState().doc;
    expect(doc.nodes.map(n => n.id)).toEqual(['founded', 'today', 'memo']);
    expect(node(doc, 'memo')?.meta).toEqual({ about: 'founded' });
    expect(store.getState().history.undo).toHaveLength(1);
    store.undo();
    expect(store.getState().doc).toEqual(noted());
  });

  it('adds ops of its own after the built-in’s', () => {
    const ADDING = defineKind<KindTypes>({
      extends: EDITED_TIMELINE,
      name: EDITED_TIMELINE.name,
      commands: {
        deleteElements: {
          run: (ctx, args) =>
            ctx.builtin(args, {
              after: [{ op: 'update', id: 'today', set: { label: 'Now' } }],
            }),
        },
      },
    });
    const store = createDiagramStore({ doc: timelineDoc(), kinds: [ADDING] });
    store.run(deleteElements, { ids: ['founded'] });
    const labels = store.getState().doc.nodes.map(n => n.label);
    expect(labels).toEqual(['Launch', 'Now']);
  });
});
