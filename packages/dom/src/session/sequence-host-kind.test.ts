// @vitest-environment happy-dom
/* A kind of a name of the host's own made from the library's sequence
   diagram, in an editor: its region beside a plain sequence region, and a
   whole document of it, are laid out as sequence diagrams and edited by
   the host's kind, with its changes, the plain region by the library's. */

import {
  type DiagramDoc,
  defineKind,
  type Id,
  type NodeBox,
} from '@drawsmith/core';
import type { DiagramStore, KindCommands } from '@drawsmith/core/edit';
import { sequence } from '@drawsmith/core/kinds';
import { describe, expect, it } from 'vitest';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

const s = setUpSessions();

const CALL_FLOW = defineKind({
  extends: sequence,
  name: 'custom:call-flow',
  label: 'Call flow',
  words: { joined: 'It joined the call {name}.' },
  commands: {
    hangUp: {
      run: ctx => {
        const last = ctx.unit.edges.at(-1);
        return last ? { ops: [{ op: 'remove', id: last.id }] } : { ops: [] };
      },
    },
  } satisfies KindCommands,
  keys: { 'Mod+H': 'hangUp' },
  handles: (ctx, thing) =>
    (sequence.handles?.(ctx, thing) ?? []).filter(h => h.name !== 'tail'),
});

const NODES = [
  { id: 'a', label: 'Caller', shape: 'lifeline' as const },
  { id: 'b', label: 'Switch', shape: 'lifeline' as const },
  { id: 'c', label: 'Callee', shape: 'lifeline' as const },
];
const EDGES = [
  { id: 'm0', from: 'a', to: 'b', label: 'dial', variant: 'message' as const },
  { id: 'm1', from: 'b', to: 'c', label: 'ring', variant: 'message' as const },
];

const WHOLE: DiagramDoc = {
  version: 1,
  kind: 'custom:call-flow',
  nodes: NODES,
  edges: EDGES,
};

/** The same diagram twice on a free canvas: as a call flow region and,
 *  ids ending in `2`, as a plain sequence region below it. */
const CANVAS: DiagramDoc = {
  version: 1,
  kind: 'free',
  groups: [
    {
      id: 'calls',
      frame: false,
      x: 0,
      y: 0,
      layout: { name: 'custom:call-flow' },
    },
    { id: 'seq', frame: false, x: 0, y: 500, layout: { name: 'sequence' } },
  ],
  nodes: [
    ...NODES.map(n => ({ ...n, group: 'calls' })),
    ...NODES.map(n => ({ ...n, id: `${n.id}2`, group: 'seq' })),
  ],
  edges: [
    ...EDGES,
    ...EDGES.map(e => ({
      ...e,
      id: `${e.id}2`,
      from: `${e.from}2`,
      to: `${e.to}2`,
    })),
  ],
};

function head(editor: EditorSession, id: Id): NodeBox {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  return b;
}

const stem = (editor: EditorSession, id: Id): number =>
  head(editor, id).x + head(editor, id).w / 2;

function line(editor: EditorSession, id: Id): number {
  const y = editor.getGeometry()?.edges.find(e => e.id === id)?.points[0]?.y;
  if (y === undefined) throw new Error(`no ${id}`);
  return y;
}

const lifelines = (store: DiagramStore, group?: Id) =>
  store
    .getState()
    .doc.nodes.filter(
      n => n.shape === 'lifeline' && (group === undefined || n.group === group)
    )
    .map(n => n.id);

/** A drag of the header of `id` past the header of `past`. */
function dragHead(editor: EditorSession, id: Id, past: Id): void {
  const b = head(editor, id);
  const from = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  s.drag(editor, from, { x: stem(editor, past) + 40, y: from.y });
  s.runFrames();
}

/** A drag from the stem of `from` to the stem of `to`, between the two
 *  messages `first` and `second`. */
function drawLine(
  editor: EditorSession,
  from: Id,
  to: Id,
  first: Id,
  second: Id
): void {
  const y = (line(editor, first) + line(editor, second)) / 2;
  s.drag(editor, { x: stem(editor, from), y }, { x: stem(editor, to), y });
  s.runFrames();
}

describe('a call flow region beside a plain sequence region', () => {
  it('draws both as sequence diagrams', async () => {
    const { editor } = await s.open(CANVAS, { kinds: [CALL_FLOW] });
    for (const id of ['a', 'b', 'c']) {
      expect(head(editor, id).stem).toBeGreaterThan(0);
      expect(head(editor, id).stem).toBe(head(editor, `${id}2`).stem);
      expect(stem(editor, id)).toBe(stem(editor, `${id}2`));
    }
  });

  it('moves a lifeline of each by a drag, within its own region', async () => {
    const { store, editor } = await s.open(CANVAS, { kinds: [CALL_FLOW] });
    dragHead(editor, 'a', 'c');
    expect(lifelines(store, 'calls')).toEqual(['b', 'c', 'a']);
    expect(lifelines(store, 'seq')).toEqual(['a2', 'b2', 'c2']);
    // Laid out again where it stands.
    expect(stem(editor, 'a')).toBeGreaterThan(stem(editor, 'c'));
    dragHead(editor, 'a2', 'c2');
    expect(lifelines(store, 'seq')).toEqual(['b2', 'c2', 'a2']);
  });

  it('draws a message between two stems of the call flow', async () => {
    const { store, editor } = await s.open(CANVAS, { kinds: [CALL_FLOW] });
    drawLine(editor, 'a', 'c', 'm0', 'm1');
    const added = store.getState().doc.edges.find(e => !e.id.startsWith('m'));
    expect(added).toMatchObject({ from: 'a', to: 'c', variant: 'message' });
    expect(editor.getAnnouncement()).toBe(
      'Added a message from Caller to Callee'
    );
  });

  it('leaves out the handle the call flow takes out, and only there', async () => {
    const { store, editor } = await s.open(CANVAS, {
      kinds: [CALL_FLOW],
    });
    store.select(['b']);
    s.runFrames();
    expect(editor.getOverlay().handles.map(h => h.handle)).not.toContain(
      'tail'
    );
    store.select(['b2']);
    s.runFrames();
    expect(editor.getOverlay().handles.map(h => h.handle)).toContain('tail');
  });

  it('runs the call flow’s own key in its region only', async () => {
    const { store, editor } = await s.open(CANVAS, { kinds: [CALL_FLOW] });
    store.select(['m0']);
    s.runFrames();
    s.key('h', { ctrlKey: true, code: 'KeyH' });
    expect(store.getState().doc.edges.map(e => e.id)).toEqual([
      'm0',
      'm02',
      'm12',
    ]);
    store.select(['m02']);
    s.runFrames();
    s.key('h', { ctrlKey: true, code: 'KeyH' });
    expect(store.getState().doc.edges).toHaveLength(3);
    expect(editor.getAnnouncement()).not.toBe('');
  });
});

describe('a whole document of the call flow', () => {
  it('is drawn and edited as a sequence diagram', async () => {
    const { store, editor } = await s.open(WHOLE, { kinds: [CALL_FLOW] });
    // Edited as one region of its kind, as the library's own sequence
    // diagram is edited as one region of the built-in rule.
    expect(store.getState().doc.groups?.[0]?.layout?.name).toBe(
      'custom:call-flow'
    );
    expect(head(editor, 'a').stem).toBeGreaterThan(0);
    dragHead(editor, 'a', 'c');
    expect(lifelines(store)).toEqual(['b', 'c', 'a']);
    store.undo();
    s.runFrames();
    drawLine(editor, 'a', 'c', 'm0', 'm1');
    expect(store.getState().doc.edges).toHaveLength(3);
  });
});
