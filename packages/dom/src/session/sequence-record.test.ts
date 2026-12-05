// @vitest-environment happy-dom
/* A record of what editing a sequence diagram by hand leaves behind: for
   each drag and key, what is drawn over the diagram while it is held, the
   document after, what is said, and the undo step. The record is kept in
   a snapshot, so anything that changes how a sequence diagram is edited
   shows here as a difference to read. */

import type { DiagramDoc, NodeBox, Point } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import type { EditorOptions, EditorSession } from './session';
import { setUpSessions } from './test-session';

const s = setUpSessions();

const SEQ: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Web app', shape: 'lifeline' },
    { id: 'b', label: 'Orders', shape: 'lifeline' },
    { id: 'c', label: 'Payments', shape: 'lifeline' },
    {
      id: 'bar',
      shape: 'rect',
      lifeline: 'b',
      messageRange: { from: 0, to: 1 },
    },
    {
      id: 'loop',
      label: 'loop',
      shape: 'fragment',
      messageRange: { from: 1, to: 2 },
    },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'order' },
    { id: 'm1', from: 'b', to: 'c', variant: 'message', label: 'charge' },
    { id: 'm2', from: 'c', to: 'b', variant: 'message', label: 'charged' },
    { id: 'm3', from: 'b', to: 'a', variant: 'message', label: 'placed' },
  ],
};

/* The same diagram as a region beside a box. */
const CANVAS: DiagramDoc = {
  version: 1,
  groups: [{ id: 'seq', frame: false, layout: { name: 'sequence' } }],
  nodes: [
    { id: 'box', label: 'Box', x: -400, y: 0, w: 120, h: 60 },
    ...SEQ.nodes.map(n => ({ ...n, group: 'seq' })),
  ],
  edges: [...SEQ.edges, { id: 'plain', from: 'box', to: 'a' }],
};

/* Every lifeline and message holding a place. */
const PLACED: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Web app', shape: 'lifeline', x: 0, y: 0 },
    { id: 'b', label: 'Orders', shape: 'lifeline', x: 260, y: 30 },
    { id: 'c', label: 'Payments', shape: 'lifeline', x: 700, y: 0 },
  ],
  edges: [
    {
      id: 'm0',
      from: 'a',
      to: 'b',
      variant: 'message',
      label: 'order',
      y: 120,
    },
    {
      id: 'm1',
      from: 'b',
      to: 'c',
      variant: 'message',
      label: 'charge',
      y: 260,
    },
    {
      id: 'm2',
      from: 'b',
      to: 'a',
      variant: 'message',
      label: 'placed',
      y: 300,
    },
  ],
};

const DOCS = { whole: SEQ, region: CANVAS } as const;

function lockedAt(doc: DiagramDoc, id: string): DiagramDoc {
  return {
    ...doc,
    nodes: doc.nodes.map(n => (n.id === id ? { ...n, locked: true } : n)),
    edges: doc.edges.map(e => (e.id === id ? { ...e, locked: true } : e)),
  };
}

function head(editor: EditorSession, id: string): NodeBox {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  return b;
}

const stem = (editor: EditorSession, id: string): number => {
  const b = head(editor, id);
  return b.x + b.w / 2;
};

const middle = (editor: EditorSession, id: string): Point => {
  const b = head(editor, id);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
};

function points(editor: EditorSession, id: string): readonly Point[] {
  const p = editor.getGeometry()?.edges.find(e => e.id === id)?.points;
  if (!p) throw new Error(`no ${id}`);
  return p;
}

const line = (editor: EditorSession, id: string): number =>
  (points(editor, id)[0] as Point).y;

const onLine = (editor: EditorSession, id: string): Point => {
  const p = points(editor, id);
  return {
    x: ((p[0] as Point).x + (p.at(-1) as Point).x) / 2,
    y: (p[0] as Point).y,
  };
};

const tailEnd = (editor: EditorSession, id: string): Point => {
  const b = head(editor, id);
  return { x: b.x + b.w / 2, y: b.y + b.h + (b.stem ?? 0) };
};

const round = (v: unknown): unknown =>
  JSON.parse(
    JSON.stringify(v, (_k, x) =>
      typeof x === 'number' ? Math.round(x * 100) / 100 : x
    )
  );

/** What is drawn over the diagram for a gesture. */
function marks(editor: EditorSession): unknown {
  const o = editor.getOverlay();
  return round({
    guides: o.guides.map(g => {
      const line = g as {
        axis: string;
        at?: number;
        from?: number;
        to?: number;
      };
      return { axis: line.axis, at: line.at, from: line.from, to: line.to };
    }),
    handles: o.handles.filter(h => h.handle === 'tail'),
    connect: o.connect
      ? {
          ends: o.connect.ends.map(e => ({ end: e.end, x: e.x, y: e.y })),
          preview: o.connect.preview,
          target: o.connect.target,
        }
      : null,
    drop: o.drop,
    ghost: o.ghost ? o.ghost.box : null,
    insert: o.insert,
    stop: o.stop,
    hint: o.hint ? { x: o.hint.x, y: o.hint.y, text: o.hint.text } : null,
    dragging: o.dragging,
  });
}

/** What a gesture left: the diagram's parts as the document holds them,
 *  the last undo step, and what was said. */
function left(store: DiagramStore, editor: EditorSession): unknown {
  const st = store.getState();
  return round({
    nodes: st.doc.nodes
      .filter(n => n.id !== 'box')
      .map(({ group: _g, ...n }) => n),
    edges: st.doc.edges.filter(e => e.id !== 'plain'),
    region: (st.doc.groups ?? []).map(g => ({ x: g.x, y: g.y })),
    selection: st.selection,
    steps: st.history.undo.length,
    step: st.history.undo[0]?.name ?? null,
    said: editor.getAnnouncement(),
    tool: editor.getTool(),
  });
}

type Act = (editor: EditorSession, store: DiagramStore) => void;

/** Runs `held`, a drag not yet let go, records what is drawn, lets go at
 *  `to` and records what is left, then what undoing gives. */
async function drag(
  doc: DiagramDoc,
  from: (editor: EditorSession) => Point,
  to: (editor: EditorSession, from: Point) => Point,
  options: {
    open?: Partial<EditorOptions>;
    before?: Act;
    init?: PointerEventInit;
    mod?: boolean;
    steps?: number;
    via?: (editor: EditorSession, from: Point) => Point;
  } = {}
): Promise<unknown> {
  const { store, editor } = await s.open(doc, options.open);
  options.before?.(editor, store);
  s.runFrames();
  const a = from(editor);
  const b = to(editor, a);
  const fields = { ctrlKey: options.mod === true, ...options.init };
  if (options.via) {
    const mid = options.via(editor, a);
    s.drag(editor, a, mid, { ...options, init: fields, release: false });
    const n = options.steps ?? 5;
    for (let i = 1; i <= n; i++) {
      s.pointer(
        editor,
        window,
        'pointermove',
        {
          x: mid.x + ((b.x - mid.x) * i) / n,
          y: mid.y + ((b.y - mid.y) * i) / n,
        },
        fields
      );
      s.runFrames();
    }
  } else s.drag(editor, a, b, { ...options, init: fields, release: false });
  const held = marks(editor);
  s.pointer(editor, window, 'pointerup', b, fields);
  s.runFrames();
  const after = left(store, editor);
  store.undo();
  s.runFrames();
  const undone = store.getState().history.undo.length;
  return { held, after, undone };
}

describe.each(Object.entries(DOCS))('a sequence diagram, %s', (_, doc) => {
  it('draws a message from a stem', async () => {
    expect(
      await drag(
        doc,
        e => ({ x: stem(e, 'a'), y: (line(e, 'm0') + line(e, 'm1')) / 2 }),
        (e, from) => ({ x: stem(e, 'c'), y: from.y })
      )
    ).toMatchSnapshot();
  });

  it('draws a self message to the left', async () => {
    expect(
      await drag(
        doc,
        e => ({ x: stem(e, 'a'), y: line(e, 'm3') + 25 }),
        (e, from) => ({ x: stem(e, 'a') - 2, y: from.y + 6 }),
        { via: (e, from) => ({ x: stem(e, 'a') - 90, y: from.y }) }
      )
    ).toMatchSnapshot();
  });

  it('draws nothing on its own lifeline, or over nothing', async () => {
    expect(
      await drag(
        doc,
        e => ({ x: stem(e, 'a'), y: (line(e, 'm0') + line(e, 'm1')) / 2 }),
        (_e, from) => ({ x: from.x + 3, y: from.y + 30 })
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        doc,
        e => ({ x: stem(e, 'c'), y: (line(e, 'm0') + line(e, 'm1')) / 2 }),
        (_e, from) => ({ x: from.x + 400, y: from.y })
      )
    ).toMatchSnapshot();
  });

  it('draws a message with the connect tool from a header', async () => {
    expect(
      await drag(
        doc,
        e => middle(e, 'a'),
        e => ({ x: stem(e, 'c'), y: line(e, 'm3') + 30 }),
        { before: e => e.setTool('connect') }
      )
    ).toMatchSnapshot();
  });

  it('shows end handles and moves an end', async () => {
    const { store, editor } = await s.open(doc);
    store.select(['m1']);
    s.runFrames();
    expect(marks(editor)).toMatchSnapshot();
    const p = points(editor, 'm1').at(-1) as Point;
    s.drag(editor, p, { x: stem(editor, 'a'), y: p.y + 4 }, { release: false });
    expect(marks(editor)).toMatchSnapshot();
    s.pointer(editor, window, 'pointerup', {
      x: stem(editor, 'a'),
      y: p.y + 4,
    });
    s.runFrames();
    expect(left(store, editor)).toMatchSnapshot();
  });

  it('moves the start end of a message, and leaves it over nothing', async () => {
    expect(
      await drag(
        doc,
        e => points(e, 'm0')[0] as Point,
        (e, from) => ({ x: stem(e, 'c'), y: from.y }),
        { before: (_e, store) => store.select(['m0']) }
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        doc,
        e => points(e, 'm0').at(-1) as Point,
        (_e, from) => ({ x: from.x + 900, y: from.y }),
        { before: (_e, store) => store.select(['m0']) }
      )
    ).toMatchSnapshot();
  });

  it('moves a message in time', async () => {
    expect(
      await drag(
        doc,
        e => onLine(e, 'm3'),
        (e, from) => ({ x: from.x, y: line(e, 'm0') - 20 })
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        doc,
        e => onLine(e, 'm0'),
        (_e, from) => ({ x: from.x, y: from.y + 3 })
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        doc,
        e => onLine(e, 'm0'),
        (_e, from) => ({ x: from.x, y: from.y + 33 }),
        { mod: true }
      )
    ).toMatchSnapshot();
  });

  it('takes a message into and out of a fragment', async () => {
    expect(
      await drag(
        doc,
        e => onLine(e, 'm3'),
        (e, from) => ({
          x: from.x,
          y: Math.round((line(e, 'm1') + line(e, 'm2')) / 2),
        }),
        { mod: true }
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        doc,
        e => onLine(e, 'm2'),
        (e, from) => ({ x: from.x, y: line(e, 'm3') + 40 })
      )
    ).toMatchSnapshot();
  });

  it('moves the selected messages together', async () => {
    expect(
      await drag(
        doc,
        e => onLine(e, 'm0'),
        (e, from) => ({ x: from.x, y: line(e, 'm3') + 60 }),
        {
          before: (_e, store) => store.select(['m0', 'm1']),
          steps: 8,
        }
      )
    ).toMatchSnapshot();
  });

  it('moves a lifeline on both axes', async () => {
    expect(
      await drag(
        doc,
        e => middle(e, 'b'),
        (_e, from) => ({ x: from.x + 70, y: from.y + 40 })
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        doc,
        e => middle(e, 'b'),
        (_e, from) => ({ x: from.x + 3, y: from.y + 4 })
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        doc,
        e => middle(e, 'b'),
        (_e, from) => ({ x: from.x + 3, y: from.y + 4 }),
        { mod: true }
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        doc,
        e => middle(e, 'b'),
        (_e, from) => ({ x: from.x + 50, y: from.y + 30 }),
        { init: { shiftKey: true } }
      )
    ).toMatchSnapshot();
  });

  it('takes a lifeline past the others, and the first one aside', async () => {
    expect(
      await drag(
        doc,
        e => middle(e, 'a'),
        (e, from) => ({ x: stem(e, 'c') + 120, y: from.y + 12 }),
        { steps: 9 }
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        doc,
        e => middle(e, 'a'),
        (_e, from) => ({ x: from.x - 70, y: from.y }),
        { mod: true }
      )
    ).toMatchSnapshot();
  });

  it('stops a header above the first thing on its lifeline', async () => {
    expect(
      await drag(
        doc,
        e => middle(e, 'c'),
        (_e, from) => ({ x: from.x + 10, y: from.y + 2000 })
      )
    ).toMatchSnapshot();
  });

  it('lands copies with Alt held', async () => {
    expect(
      await drag(
        doc,
        e => onLine(e, 'm0'),
        (e, from) => ({ x: from.x, y: line(e, 'm3') + 30 }),
        { init: { altKey: true } }
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        doc,
        e => middle(e, 'a'),
        (e, from) => ({ x: stem(e, 'c') + 100, y: from.y }),
        { init: { altKey: true } }
      )
    ).toMatchSnapshot();
  });

  it('drags a tail longer, and stops it at the last thing', async () => {
    expect(
      await drag(
        doc,
        e => tailEnd(e, 'c'),
        (_e, from) => ({ x: from.x, y: from.y + 80 }),
        { before: (_e, store) => store.select(['c']) }
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        doc,
        e => tailEnd(e, 'c'),
        (_e, from) => ({ x: from.x, y: from.y - 2000 }),
        { before: (_e, store) => store.select(['c']) }
      )
    ).toMatchSnapshot();
  });

  it('answers the arrow keys', async () => {
    const out: unknown[] = [];
    const press = async (
      select: string,
      key: string,
      init: KeyboardEventInit = {}
    ) => {
      const { store, editor } = await s.open(doc);
      store.select([select]);
      s.runFrames();
      s.key(key, init);
      s.runFrames();
      out.push([select, key, init, left(store, editor)]);
      editor.destroy();
    };
    await press('m1', 'ArrowUp');
    await press('m1', 'ArrowDown');
    await press('m0', 'ArrowUp');
    await press('m0', 'ArrowRight');
    await press('m1', 'ArrowLeft');
    await press('m0', 'ArrowRight', { shiftKey: true });
    await press('m1', 'ArrowLeft', { shiftKey: true });
    await press('b', 'ArrowLeft');
    await press('b', 'ArrowRight');
    await press('a', 'ArrowLeft');
    await press('b', 'ArrowDown');
    await press('b', 'ArrowDown', { ctrlKey: true });
    await press('b', 'ArrowUp', { ctrlKey: true });
    await press('b', 'ArrowRight', { ctrlKey: true });
    await press('b', 'ArrowLeft', { ctrlKey: true });
    await press('bar', 'ArrowDown');
    await press('loop', 'ArrowDown');
    expect(out).toMatchSnapshot();
  });

  it('walks its parts in reading order and by the arrows', async () => {
    const { store, editor } = await s.open(doc);
    const seen: unknown[] = [];
    const go = (key: string, init: KeyboardEventInit = {}) => {
      s.key(key, { altKey: true, ...init });
      s.runFrames();
      seen.push([key, store.getState().selection, editor.getAnnouncement()]);
    };
    store.select(['a']);
    s.runFrames();
    for (let i = 0; i < 10; i++) go('.');
    for (let i = 0; i < 3; i++) go(',');
    store.select(['b']);
    s.runFrames();
    for (const key of ['ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowLeft'])
      go(key);
    go('ArrowUp');
    expect(seen).toMatchSnapshot();
  });

  it('changes nothing where something is locked, and says so', async () => {
    expect(
      await drag(
        lockedAt(doc, 'b'),
        e => middle(e, 'b'),
        (_e, from) => ({ x: from.x + 60, y: from.y + 30 })
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        lockedAt(doc, 'm1'),
        e => onLine(e, 'm1'),
        (_e, from) => ({ x: from.x, y: from.y + 90 })
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        lockedAt(doc, 'c'),
        e => ({ x: stem(e, 'a'), y: (line(e, 'm0') + line(e, 'm1')) / 2 }),
        (e, from) => ({ x: stem(e, 'c'), y: from.y })
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        lockedAt(doc, 'c'),
        e => tailEnd(e, 'c'),
        (_e, from) => ({ x: from.x, y: from.y + 80 }),
        { before: (_e, store) => store.select(['c']) }
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        lockedAt(doc, 'm1'),
        e => points(e, 'm1').at(-1) as Point,
        (e, from) => ({ x: stem(e, 'a'), y: from.y }),
        { before: (_e, store) => store.select(['m1']) }
      )
    ).toMatchSnapshot();
  });

  it('changes nothing in a read-only editor', async () => {
    const open = { readOnly: true };
    expect(
      await drag(
        doc,
        e => middle(e, 'b'),
        (_e, from) => ({ x: from.x + 60, y: from.y + 30 }),
        { open }
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        doc,
        e => onLine(e, 'm1'),
        (_e, from) => ({ x: from.x, y: from.y + 90 }),
        { open }
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        doc,
        e => ({ x: stem(e, 'a'), y: (line(e, 'm0') + line(e, 'm1')) / 2 }),
        (e, from) => ({ x: stem(e, 'c'), y: from.y }),
        { open }
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        doc,
        e => tailEnd(e, 'c'),
        (_e, from) => ({ x: from.x, y: from.y + 80 }),
        { open, before: (_e, store) => store.select(['c']) }
      )
    ).toMatchSnapshot();
    const { store, editor } = await s.open(doc, open);
    store.select(['m1']);
    s.runFrames();
    s.key('ArrowUp');
    s.runFrames();
    expect(left(store, editor)).toMatchSnapshot();
  });

  it('keeps to the switches that are off', async () => {
    const stemDrag = (open: Partial<EditorOptions>) =>
      drag(
        doc,
        e => ({ x: stem(e, 'a'), y: (line(e, 'm0') + line(e, 'm1')) / 2 }),
        (e, from) => ({ x: stem(e, 'c'), y: from.y }),
        { open }
      );
    expect(await stemDrag({ abilities: { connect: false } })).toMatchSnapshot();
    expect(
      await drag(
        doc,
        e => points(e, 'm1').at(-1) as Point,
        (e, from) => ({ x: stem(e, 'a'), y: from.y }),
        {
          open: { abilities: { connect: false } },
          before: (_e, store) => store.select(['m1']),
        }
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        doc,
        e => middle(e, 'b'),
        (_e, from) => ({ x: from.x + 60, y: from.y + 30 }),
        { open: { abilities: { move: false } } }
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        doc,
        e => onLine(e, 'm1'),
        (_e, from) => ({ x: from.x, y: from.y + 90 }),
        { open: { abilities: { move: false } } }
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        doc,
        e => tailEnd(e, 'c'),
        (_e, from) => ({ x: from.x, y: from.y + 80 }),
        {
          open: { abilities: { resize: false } },
          before: (_e, store) => store.select(['c']),
        }
      )
    ).toMatchSnapshot();
    expect(
      await stemDrag({
        canConnect: q =>
          q.to.id === 'c'
            ? { allowed: false, reason: 'Payments is closed' }
            : true,
      })
    ).toMatchSnapshot();
  });

  it('puts everything back on Escape', async () => {
    const { store, editor } = await s.open(doc);
    const from = middle(editor, 'b');
    s.drag(
      editor,
      from,
      { x: from.x + 70, y: from.y + 40 },
      { release: false }
    );
    s.key('Escape');
    s.runFrames();
    expect(left(store, editor)).toMatchSnapshot();
    const on = onLine(editor, 'm1');
    s.drag(editor, on, { x: on.x, y: on.y + 120 }, { release: false });
    s.key('Escape');
    s.runFrames();
    expect(left(store, editor)).toMatchSnapshot();
  });

  it('keeps a click a click', async () => {
    const { store, editor } = await s.open(doc);
    for (const at of [middle(editor, 'b'), onLine(editor, 'm1')]) {
      s.pointer(editor, s.svg(), 'pointerdown', at);
      s.pointer(editor, window, 'pointerup', at);
      s.runFrames();
      expect(left(store, editor)).toMatchSnapshot();
    }
  });

  it('adds a shape put down in it as a lifeline', async () => {
    const { store, editor } = await s.open(doc);
    const at = {
      x: (stem(editor, 'a') + stem(editor, 'b')) / 2,
      y: line(editor, 'm0'),
    };
    editor.place.arm({ shape: 'rect', label: 'New' });
    s.pointer(editor, s.svg(), 'pointerdown', at);
    s.pointer(editor, window, 'pointerup', at);
    s.runFrames();
    expect(left(store, editor)).toMatchSnapshot();
  });
});

describe('a selected sequence region', () => {
  it('moves whole by a drag on a lifeline', async () => {
    expect(
      await drag(
        CANVAS,
        e => middle(e, 'b'),
        (_e, from) => ({ x: from.x + 60, y: from.y + 30 }),
        { before: (_e, store) => store.select(['seq']) }
      )
    ).toMatchSnapshot();
  });
});

describe('a sequence diagram that holds every place', () => {
  it('is spaced by room on the first frame of a lifeline’s move', async () => {
    expect(
      await drag(
        PLACED,
        e => middle(e, 'b'),
        (_e, from) => ({ x: from.x + 1, y: from.y }),
        { steps: 1, mod: true }
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        PLACED,
        e => middle(e, 'b'),
        (_e, from) => ({ x: from.x + 80, y: from.y + 20 })
      )
    ).toMatchSnapshot();
  });

  it('is spaced by room on the first frame of a message’s move', async () => {
    expect(
      await drag(
        PLACED,
        e => onLine(e, 'm1'),
        (_e, from) => ({ x: from.x, y: from.y + 1 }),
        { steps: 1, mod: true }
      )
    ).toMatchSnapshot();
    expect(
      await drag(
        PLACED,
        e => onLine(e, 'm2'),
        (e, from) => ({ x: from.x, y: line(e, 'm0') - 30 })
      )
    ).toMatchSnapshot();
  });

  it('keeps its places where a locked part is dragged', async () => {
    expect(
      await drag(
        lockedAt(PLACED, 'b'),
        e => middle(e, 'b'),
        (_e, from) => ({ x: from.x + 80, y: from.y + 20 })
      )
    ).toMatchSnapshot();
  });

  it('draws a message at the height it is let go', async () => {
    expect(
      await drag(
        PLACED,
        e => ({ x: stem(e, 'a'), y: 190 + head(e, 'a').y }),
        (e, from) => ({ x: stem(e, 'c'), y: from.y })
      )
    ).toMatchSnapshot();
  });
});
