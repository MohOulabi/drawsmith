// @vitest-environment happy-dom
/* A host's kinds in the editing session: a document of a kind, and a
   group of it beside other things, laid out by the kind's layout and
   edited by its commands and keys. */

import { type DiagramDoc, defineKind } from '@drawsmith/core';
import { editingOf } from '@drawsmith/core/document';
import { createDiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import {
  EDITED_TIMELINE,
  EVENT_GAP,
  TIMELINE,
  timelineDoc,
} from '../../../core/src/kinds/test-timeline';
import { createKeymap, DEFAULT_BINDINGS, kindBindings } from '../keys';
import { DEFAULT_LABELS, mergeLabels } from '../labels';
import { createEditor, type EditorSession } from './session';
import { setUpSessions } from './test-session';

const s = setUpSessions();

const KINDS = [EDITED_TIMELINE];

/** Two boxes on a free canvas beside a timeline held by a group. */
function canvas(): DiagramDoc {
  const events = timelineDoc();
  return {
    version: 1,
    nodes: [
      { id: 'a', label: 'A', x: 0, y: 300, w: 100, h: 40 },
      { id: 'b', label: 'B', x: 0, y: 400, w: 100, h: 40 },
      ...events.nodes.map(n => ({ ...n, group: 'line' })),
    ],
    edges: [{ id: 'ab', from: 'a', to: 'b' }, ...events.edges],
    groups: [{ id: 'line', frame: false, layout: { name: 'custom:timeline' } }],
  };
}

function xOf(editor: EditorSession, id: string): number | undefined {
  return editor.getGeometry()?.nodes.find(n => n.id === id)?.x;
}

const ids = (d: DiagramDoc) => d.nodes.map(n => n.id);
const lines = (d: DiagramDoc) => d.edges.map(e => `${e.from}>${e.to}`);

describe('an editor given a kind', () => {
  it('lays a document of the kind out by the kind, and edits it so', async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: KINDS });
    expect(['founded', 'launch', 'today'].map(id => xOf(editor, id))).toEqual([
      0,
      EVENT_GAP,
      2 * EVENT_GAP,
    ]);
    const st = store.getState();
    expect(st.kinds).toBe(KINDS);
    expect(editingOf(st.doc, null, st)).toMatchObject({
      byPosition: false,
      bySize: false,
      model: 'custom:timeline',
      bends: false,
    });
    // The layout places every event, so none is written.
    expect(st.doc.nodes.every(n => n.x === undefined)).toBe(true);
  });

  it('lays a group of the kind out by it beside other things', async () => {
    const { store, editor } = await s.open(canvas(), { kinds: KINDS });
    const at = (id: string) => xOf(editor, id) ?? Number.NaN;
    expect(at('launch') - at('founded')).toBe(EVENT_GAP);
    expect(at('today') - at('launch')).toBe(EVENT_GAP);
    expect(at('a')).toBe(0);
    const st = store.getState();
    expect(editingOf(st.doc, 'launch', st).model).toBe('custom:timeline');
    expect(editingOf(st.doc, 'a', st).byPosition).toBe(true);
  });

  it("runs the kind's key in a unit of the kind, as one undo step", async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: KINDS });
    store.select(['launch']);
    s.key('Enter');
    const doc = store.getState().doc;
    expect(ids(doc)).toHaveLength(4);
    const added = ids(doc)[2] as string;
    expect(ids(doc)).toEqual(['founded', 'launch', added, 'today']);
    expect(lines(doc)).toEqual([
      'founded>launch',
      `${added}>today`,
      `launch>${added}`,
    ]);
    expect(store.getState().selection).toEqual([added]);
    await vi.waitFor(() => {
      s.runFrames();
      expect(xOf(editor, 'today')).toBe(3 * EVENT_GAP);
    });
    store.undo();
    expect(store.getState().doc).toEqual(timelineDoc());
  });

  it('passes the arguments a key names', async () => {
    const { store } = await s.open(timelineDoc(), { kinds: KINDS });
    store.select(['today']);
    s.key('Enter', { shiftKey: true });
    expect(store.getState().doc.nodes.at(-1)?.label).toBe('Milestone');
  });

  it("leaves the kind's key alone outside its units", async () => {
    const { store } = await s.open(canvas(), { kinds: KINDS });
    store.select(['launch']);
    s.key('Enter');
    expect(store.getState().doc.nodes).toHaveLength(6);
    store.undo();
    // Outside the timeline Enter is the editor's own, and adds nothing.
    store.select(['a']);
    s.key('Enter');
    s.key('Escape');
    expect(store.getState().doc.nodes).toHaveLength(5);
    // A selection across the unit's edge is in no one unit.
    store.select(['a', 'launch']);
    s.key('Enter');
    s.key('Escape');
    expect(store.getState().doc.nodes).toHaveLength(5);
  });

  it("runs the kind's own delete for the Delete key inside a unit", async () => {
    const { store } = await s.open(timelineDoc(), { kinds: KINDS });
    store.select(['launch']);
    s.key('Delete');
    const doc = store.getState().doc;
    expect(ids(doc)).toEqual(['founded', 'today']);
    expect(lines(doc)).toEqual(['founded>today']);
    store.undo();
    expect(store.getState().doc).toEqual(timelineDoc());
  });

  it('takes away with a deleted event what needs it', async () => {
    const doc = timelineDoc();
    const { store } = await s.open(
      {
        ...doc,
        nodes: [
          ...doc.nodes,
          { id: 'memo', label: 'Press day', meta: { about: 'launch' } },
        ],
      },
      { kinds: KINDS }
    );
    store.select(['launch']);
    s.key('Delete');
    expect(ids(store.getState().doc)).toEqual(['founded', 'today']);
  });

  it("keeps the kind's command from running while its switch is off", async () => {
    const { store } = await s.open(timelineDoc(), {
      kinds: KINDS,
      abilities: { connect: false },
    });
    store.select(['launch']);
    s.key('Enter');
    s.key('Escape');
    expect(store.getState().doc).toEqual(timelineDoc());
  });

  it('takes kinds again in place: layout, commands and keys', async () => {
    // First the timeline with no commands and no keys of its own.
    const { store, editor } = await s.open(timelineDoc(), {
      kinds: [TIMELINE],
    });
    store.select(['launch']);
    s.key('Enter');
    s.key('Escape');
    expect(store.getState().doc.nodes).toHaveLength(3);
    const before = store.getState().history;
    editor.setDefinitions({ kinds: KINDS });
    expect(store.getState().kinds).toBe(KINDS);
    expect(store.getState().history).toBe(before);
    store.select(['launch']);
    s.key('Enter');
    expect(store.getState().doc.nodes).toHaveLength(4);
    // Without its kind the document is laid out as a plain one, and Enter
    // is the editor's own again.
    editor.setDefinitions({ kinds: undefined });
    expect(store.getState().kinds).toBeUndefined();
    await vi.waitFor(() => {
      s.runFrames();
      expect(xOf(editor, 'today')).not.toBe(3 * EVENT_GAP);
    });
    store.select(['launch']);
    s.key('Enter');
    s.key('Escape');
    expect(store.getState().doc.nodes).toHaveLength(4);
  });

  it('refuses kinds that cannot be used, naming each problem', () => {
    const bad = { ...EDITED_TIMELINE, keys: { Enter: 'addAfer' } };
    const store = createDiagramStore({ doc: timelineDoc() });
    expect(() => createEditor(s.svg(), { store, kinds: [bad] })).toThrow(
      'kinds[0]: keys["Enter"]: no command is named addAfer, among the kind\'s own or the built-in ones'
    );
  });
});

describe('a kind whose things are always one unit', () => {
  const ALWAYS = defineKind({
    extends: EDITED_TIMELINE,
    name: EDITED_TIMELINE.name,
    grouped: 'always',
  });

  it('is edited as one region that ungrouping leaves whole', async () => {
    const { store, editor } = await s.open(timelineDoc(), { kinds: [ALWAYS] });
    const region = store.getState().doc.groups?.[0];
    expect(region?.layout?.name).toBe('custom:timeline');
    store.select([region?.id ?? '']);
    // Ungrouping does nothing to it.
    expect(editor.perform({ type: 'command', name: 'ungroup' })).toBe(false);
    s.runFrames();
    expect(store.getState().doc.groups).toEqual([region]);
    expect(store.getState().doc.nodes.every(n => n.group === region?.id)).toBe(
      true
    );
  });
});

describe("a kind's words in a session with no framework", () => {
  /** What the chip of the timeline's region says, with an event selected. */
  function chipWords(
    store: { select(ids: string[]): void },
    editor: EditorSession
  ): string | null | undefined {
    store.select(['founded']);
    s.runFrames();
    return editor.getOverlay().regions[0]?.words;
  }

  it("names a region of the kind with the kind's own label", async () => {
    const { store, editor } = await s.open(canvas(), { kinds: KINDS });
    expect(chipWords(store, editor)).toBe('Timeline');
  });

  it("puts the host's words over the kind's, and keeps the kind's under new ones", async () => {
    const translated = mergeLabels({
      kinds: { 'custom:timeline': { label: 'Zeitleiste' } },
    });
    const { store, editor } = await s.open(canvas(), {
      kinds: KINDS,
      labels: translated,
    });
    expect(chipWords(store, editor)).toBe('Zeitleiste');
    editor.setLabels(DEFAULT_LABELS);
    s.runFrames();
    expect(editor.getOverlay().regions[0]?.words).toBe('Timeline');
  });
});

describe("the keys a kind's keys make", () => {
  it('are bindings for that kind alone, under the full command name', () => {
    expect(kindBindings(KINDS)).toEqual([
      {
        keys: 'Enter',
        command: 'custom:timeline/addAfter',
        kind: 'custom:timeline',
      },
      {
        keys: 'Shift+Enter',
        command: 'custom:timeline/addAfter',
        args: { label: 'Milestone' },
        kind: 'custom:timeline',
      },
    ]);
    expect(kindBindings(undefined)).toEqual([]);
  });

  it('win in the kind over the defaults, and lose to a later binding', () => {
    const enter = {
      key: 'Enter',
      shiftKey: false,
      altKey: false,
      ctrlKey: false,
      metaKey: false,
    };
    const own = createKeymap([...DEFAULT_BINDINGS, ...kindBindings(KINDS)], {
      platform: 'other',
    });
    expect(own({ ...enter, kind: 'custom:timeline' })).toEqual({
      type: 'command',
      name: 'custom:timeline/addAfter',
    });
    expect(own(enter)).not.toMatchObject({ type: 'command' });
    expect(own.shortcut('custom:timeline/addAfter')).toBe('Enter');
    const hosts = createKeymap(
      [
        ...DEFAULT_BINDINGS,
        ...kindBindings(KINDS),
        { keys: 'Enter', command: 'custom:mine' },
      ],
      { platform: 'other' }
    );
    expect(hosts({ ...enter, kind: 'custom:timeline' })).toEqual({
      type: 'command',
      name: 'custom:mine',
    });
  });

  it("name a built-in command, or the kind's own form of one, as it is", () => {
    const kind = {
      ...EDITED_TIMELINE,
      keys: { Backspace: 'deleteElements', 'Mod+D': 'duplicate' },
    };
    expect(
      kindBindings([kind]).map(b => (b as { command?: string }).command)
    ).toEqual(['deleteElements', 'duplicate']);
  });
});

describe('an editor given shapes', () => {
  it('writes them to the store its commands read, and again when they change', async () => {
    const plate = {
      name: 'custom:plate',
      size: { w: 100, h: 50 },
      outline: (w: number, h: number) => `M0 0H${w}V${h}H0Z`,
      flips: false,
    };
    const shapes = [plate];
    const placed: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'p', x: 0, y: 0, w: 100, h: 50, shape: 'custom:plate' },
        { id: 'a', x: 300, y: 0, w: 100, h: 50 },
      ],
      edges: [{ id: 'pa', from: 'p', to: 'a', fromPort: 'right' }],
    };
    const { store, editor } = await s.open(placed, { shapes });
    expect(store.getState().shapes).toBe(shapes);
    expect(
      editor.perform({
        type: 'command',
        name: 'flip',
        args: { ids: ['p', 'a'], axis: 'h' },
      })
    ).toBe(true);
    const d = store.getState().doc;
    expect(d.nodes.find(n => n.id === 'p')).not.toHaveProperty('flipX');
    expect(d.edges[0]?.fromPort).toBe('left');
    const more = [plate, { ...plate, name: 'custom:other' }];
    editor.setDefinitions({ shapes: more });
    expect(store.getState().shapes).toBe(more);
    editor.setDefinitions({ shapes: undefined });
    expect(store.getState().shapes).toBeUndefined();
  });
});
