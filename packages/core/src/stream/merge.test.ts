import { describe, expect, it } from 'vitest';
import { setRunStyle } from '../commands/text-runs';
import { EDITED_TIMELINE, timelineDoc } from '../kinds/test-timeline';
import { unmetAfter } from '../kinds/unit';
import { fromMermaid } from '../mermaid';
import type { DiagramDoc, DiagramEdge, DiagramNode, Id } from '../model/types';
import { applyOps } from '../ops/apply';
import type { Op } from '../ops/types';
import { createDiagramStore, type OpenStep } from '../store/store';
import {
  type MergeContext,
  type MergeResult,
  mergeArriving,
  startBase,
  tookPlaces,
} from './merge';

// The merge on plain documents: the text's value lands where the canvas
// still holds what the writing last wrote, and a person's change stays.

const EMPTY: DiagramDoc = { version: 1, nodes: [], edges: [] };

function apply(doc: DiagramDoc, ops: readonly Op[]): DiagramDoc {
  const r = applyOps(doc, ops);
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.doc;
}

/** A writing onto `start`: each merge is applied to the canvas, as the
 *  editor applies it, and a person's edits go between. */
function writing(start: DiagramDoc = EMPTY) {
  let canvas = start;
  let base = startBase(start);
  return {
    get canvas() {
      return canvas;
    },
    merge(arriving: DiagramDoc, context: Partial<MergeContext> = {}) {
      const r: MergeResult = mergeArriving(canvas, arriving, base, {
        held: new Set(),
        named: new Set(),
        ...context,
      });
      base = r.base;
      canvas = apply(canvas, r.ops);
      return r;
    },
    /** The editor's layout gave these written boxes a place. */
    place(ops: Op[]) {
      canvas = apply(canvas, ops);
      base = tookPlaces(
        base,
        canvas,
        ops.map(op => (op as { id: Id }).id)
      );
    },
    edit(ops: Op[]) {
      canvas = apply(canvas, ops);
    },
    node(id: Id): DiagramNode | undefined {
      return canvas.nodes.find(n => n.id === id);
    },
    edge(id: Id): DiagramEdge | undefined {
      return canvas.edges.find(e => e.id === id);
    },
  };
}

function doc(
  nodes: DiagramNode[],
  edges: DiagramEdge[] = [],
  extra: Partial<DiagramDoc> = {}
): DiagramDoc {
  return { version: 1, nodes, edges, ...extra };
}

function mermaid(text: string): DiagramDoc {
  const r = fromMermaid(text, { streaming: true });
  if (r.status !== 'ok') throw new Error(r.status);
  return r.doc;
}

describe('adds', () => {
  it('adds what the text gives, frames before boxes before lines', () => {
    const w = writing();
    const r = w.merge(
      doc(
        [
          { id: 'a', label: 'A', group: 'f' },
          { id: 'b', label: 'B' },
        ],
        [{ id: 'l', from: 'a', to: 'b' }],
        { groups: [{ id: 'f', label: 'F' }] }
      )
    );
    expect(r.added).toEqual(['f', 'a', 'b', 'l']);
    expect(w.node('a')).toEqual({ id: 'a', label: 'A', group: 'f' });
    expect(w.edge('l')).toEqual({ id: 'l', from: 'a', to: 'b' });
  });

  it('adds nothing a second time, and a line once both its ends are there', () => {
    const w = writing();
    w.merge(mermaid('flowchart TD\n  A --> B\n  B --> C'));
    expect(w.canvas.nodes.map(n => n.id)).toEqual(['A', 'B']);
    const r = w.merge(mermaid('flowchart TD\n  A --> B\n  B --> C\n  C --> D'));
    expect(r.added).toEqual(['C', 'link:1']);
    expect(
      w.merge(mermaid('flowchart TD\n  A --> B\n  B --> C\n')).ops
    ).toEqual([]);
  });
  it('adds after the last element before it in the text, wherever a person moved that one', () => {
    const SEQ = 'sequenceDiagram\n  A->>B: one\n  B->>A: two\n  A->>B: three\n';
    const ids = () => w.canvas.edges.map(e => e.id);
    const w = writing();
    w.merge(mermaid(SEQ));
    // The last message, moved first in time.
    w.edit([{ op: 'reorder', id: 'message:2', to: 0 }]);
    w.merge(mermaid(`${SEQ}  B->>A: four\n`));
    expect(ids()).toEqual(['message:2', 'message:0', 'message:1', 'message:3']);
    // The same while the moved one is held.
    w.edit([{ op: 'reorder', id: 'message:3', to: 1 }]);
    w.merge(mermaid(`${SEQ}  B->>A: four\n  A->>B: five\n`), {
      held: new Set(['message:3']),
    });
    expect(ids()).toEqual([
      'message:2',
      'message:3',
      'message:0',
      'message:1',
      'message:4',
    ]);
  });
});

describe('message places', () => {
  it('a fragment, a bar and a created lifeline name the messages the text gives them, line by line', () => {
    const SEQ = [
      'sequenceDiagram',
      '  A->>B: one',
      '  activate B',
      '  B->>A: two',
      '  loop again',
      '    A->>A: three',
      '    A->>B: more',
      '  end',
      '  create participant C',
      '  B->>C: hello',
      '  deactivate B',
      '  B->>A: four',
    ];
    const w = writing();
    for (let n = 1; n <= SEQ.length; n++) {
      const text = SEQ.slice(0, n).join('\n');
      const r = fromMermaid(text, { streaming: true });
      if (r.status !== 'ok') continue;
      w.merge(r.doc);
      // Each node names the messages the text says, at every batch, or
      // waits for a message the text has not given yet.
      for (const node of r.doc.nodes) {
        const now = w.node(node.id);
        if (now)
          for (const f of ['messageRange', 'createAt', 'destroyAt'] as const)
            expect(now[f], `${node.id} ${f} at line ${n}`).toEqual(node[f]);
      }
    }
    const end = fromMermaid(SEQ.join('\n'));
    if (end.status !== 'ok') throw new Error(end.status);
    w.merge(end.doc);
    expect(w.canvas.nodes.map(n => [n.id, n.messageRange, n.createAt])).toEqual(
      end.doc.nodes.map(n => [n.id, n.messageRange, n.createAt])
    );
    expect(w.node('fragment:0')?.messageRange).toEqual({ from: 2, to: 3 });
  });
});

describe('fields that must agree are one group', () => {
  const START = doc([
    {
      id: 'a',
      label: 'A',
      shape: 'rect',
      style: { fill: '#336699', color: '#111111' },
      meta: { one: 1, two: 2 },
    },
    { id: 'b', label: 'B' },
  ]);

  function written() {
    const w = writing();
    w.merge(START);
    return w;
  }

  it('place: a node a person moved keeps its place', () => {
    const w = written();
    w.edit([{ op: 'update', id: 'a', set: { x: 10, y: 20 } }]);
    w.merge(
      doc([{ ...(START.nodes[0] as DiagramNode), x: 500, y: 600 }, { id: 'b' }])
    );
    expect(w.node('a')).toMatchObject({ x: 10, y: 20 });
  });

  it('place: a place the editor gave is followed when the text gives one', () => {
    const w = written();
    w.place([{ op: 'update', id: 'a', set: { x: 10, y: 20 } }]);
    w.merge(
      doc([{ ...(START.nodes[0] as DiagramNode), x: 500, y: 600 }, { id: 'b' }])
    );
    expect(w.node('a')).toMatchObject({ x: 500, y: 600 });
  });

  it('place: a place the editor gave is kept when the text gives none', () => {
    const w = written();
    w.place([{ op: 'update', id: 'a', set: { x: 10, y: 20 } }]);
    w.merge(START);
    expect(w.node('a')).toMatchObject({ x: 10, y: 20 });
  });

  it('size: a node a person resized keeps both sides', () => {
    const w = writing();
    w.merge(doc([{ id: 'a', label: 'A', w: 100, h: 50 }]));
    w.edit([{ op: 'update', id: 'a', set: { w: 200 } }]);
    w.merge(doc([{ id: 'a', label: 'A', w: 100, h: 80 }]));
    expect(w.node('a')).toMatchObject({ w: 200, h: 50 });
  });

  it('flips: a mirror a person set or took off stays, each way its own', () => {
    const w = writing();
    w.merge(doc([{ id: 'a', label: 'A', flipY: true }]));
    w.edit([{ op: 'update', id: 'a', set: { flipX: true, flipY: false } }]);
    // The text takes its flip off and later mirrors across: neither lands
    // over what the person chose.
    w.merge(doc([{ id: 'a', label: 'A', flipX: false }]));
    expect(w.node('a')).toMatchObject({ flipX: true, flipY: false });
    // Untouched by a person, a flip follows the text.
    const v = writing();
    v.merge(doc([{ id: 'a', label: 'A', flipY: true }]));
    v.merge(doc([{ id: 'a', label: 'A' }]));
    expect(v.node('a')).not.toHaveProperty('flipY');
  });

  it('label: a name a person gave stays', () => {
    const w = written();
    w.edit([{ op: 'update', id: 'a', set: { label: 'Mine' } }]);
    w.merge(doc([{ ...(START.nodes[0] as DiagramNode), label: 'Theirs' }]));
    expect(w.node('a')?.label).toBe('Mine');
  });

  it('a line’s run: an end a person slid keeps the whole run', () => {
    const w = writing();
    w.merge(
      doc(
        [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
        [{ id: 'l', from: 'a', to: 'b' }]
      )
    );
    w.edit([
      { op: 'update', id: 'l', set: { fromPort: 'right', fromAt: 0.2 } },
    ]);
    w.merge(
      doc(
        [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
        [{ id: 'l', from: 'a', to: 'c', label: 'yes' }]
      )
    );
    expect(w.edge('l')).toEqual({
      id: 'l',
      from: 'a',
      to: 'b',
      fromPort: 'right',
      fromAt: 0.2,
      label: 'yes',
    });
  });

  it('a line’s run: bends a person made stay', () => {
    const w = writing();
    w.merge(doc([{ id: 'a' }, { id: 'b' }], [{ id: 'l', from: 'a', to: 'b' }]));
    w.edit([{ op: 'update', id: 'l', set: { waypoints: [{ x: 40, y: 90 }] } }]);
    w.merge(
      doc(
        [{ id: 'a' }, { id: 'b' }],
        [{ id: 'l', from: 'a', to: 'b', toPort: 'left' }]
      )
    );
    expect(w.edge('l')).toEqual({
      id: 'l',
      from: 'a',
      to: 'b',
      waypoints: [{ x: 40, y: 90 }],
    });
  });

  it('a label’s place: a label a person placed keeps its offset too', () => {
    const w = writing();
    w.merge(
      doc(
        [{ id: 'a' }, { id: 'b' }],
        [{ id: 'l', from: 'a', to: 'b', label: 'L', labelAt: 0.5 }]
      )
    );
    w.edit([{ op: 'update', id: 'l', set: { labelAt: 0.3 } }]);
    w.merge(
      doc(
        [{ id: 'a' }, { id: 'b' }],
        [
          {
            id: 'l',
            from: 'a',
            to: 'b',
            label: 'L',
            labelAt: 0.5,
            labelOffset: 12,
          },
        ]
      )
    );
    expect(w.edge('l')).toMatchObject({ labelAt: 0.3 });
    expect(w.edge('l')?.labelOffset).toBeUndefined();
  });

  it('style: each key is its own, so a person’s fill stays and the text’s colour lands', () => {
    const w = written();
    w.edit([{ op: 'update', id: 'a', set: { style: { fill: '#993366' } } }]);
    w.merge(
      doc([
        {
          ...(START.nodes[0] as DiagramNode),
          style: { fill: '#669933', color: '#222222' },
        },
      ])
    );
    expect(w.node('a')?.style).toEqual({ fill: '#993366', color: '#222222' });
  });

  it('meta: each key is its own', () => {
    const w = written();
    w.edit([{ op: 'update', id: 'a', set: { meta: { one: 'mine' } } }]);
    w.merge(
      doc([{ ...(START.nodes[0] as DiagramNode), meta: { one: 9, two: 9 } }])
    );
    expect(w.node('a')?.meta).toEqual({ one: 'mine', two: 9 });
  });

  it('everything else is each field alone: a renamed node still takes a new shape', () => {
    const w = written();
    w.edit([{ op: 'update', id: 'a', set: { label: 'Mine' } }]);
    w.merge(
      doc([
        { ...(START.nodes[0] as DiagramNode), label: 'Theirs', shape: 'round' },
      ])
    );
    expect(w.node('a')).toMatchObject({ label: 'Mine', shape: 'round' });
  });

  it('a group writes in one update, so the op’s rule about ports never fires half way', () => {
    const w = writing();
    w.merge(
      doc(
        [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
        [{ id: 'l', from: 'a', to: 'b', toPort: 'left' }]
      )
    );
    const r = w.merge(
      doc(
        [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
        [{ id: 'l', from: 'a', to: 'c', toPort: 'top' }]
      )
    );
    expect(r.ops).toEqual([
      { op: 'update', id: 'l', set: { to: 'c', toPort: 'top' } },
    ]);
    expect(w.edge('l')).toEqual({ id: 'l', from: 'a', to: 'c', toPort: 'top' });
  });
});

describe('labels with runs', () => {
  /** What a text field writes when a person makes `from` up to `to` of a
   *  node's label bold. */
  function bold(node: DiagramNode, from: number, to: number): Op {
    const r = setRunStyle({ text: node.label ?? '' }, from, to, {
      fontWeight: 700,
    });
    return {
      op: 'update',
      id: node.id,
      set: { label: r.text, ...(r.runs ? { labelRuns: r.runs } : {}) },
    };
  }

  it('keeps the runs a person typed, and their label, as the text renames the node', () => {
    const w = writing();
    w.merge(doc([{ id: 'a', label: 'Orders API' }]));
    w.edit([bold(w.node('a') as DiagramNode, 0, 6)]);
    const typed = w.node('a');
    expect(typed?.labelRuns).toEqual([
      { text: 'Orders', fontWeight: 700 },
      { text: ' API' },
    ]);
    w.merge(
      doc([
        {
          id: 'a',
          label: 'Orders API v2',
          labelRuns: [{ text: 'Orders API v2', italic: true }],
          shape: 'round',
        },
      ])
    );
    expect(w.node('a')).toEqual({ ...typed, shape: 'round' });
  });

  it('takes the text’s runs where the person left the label as written', () => {
    const w = writing();
    w.merge(
      doc([
        { id: 'a', label: 'Orders' },
        { id: 'b', label: 'Pay' },
      ])
    );
    w.edit([bold(w.node('b') as DiagramNode, 0, 1)]);
    w.merge(
      doc([
        {
          id: 'a',
          label: 'Orders API',
          labelRuns: [{ text: 'Orders', fontWeight: 700 }, { text: ' API' }],
        },
        { id: 'b', label: 'Pay now' },
      ])
    );
    expect(w.node('a')?.labelRuns).toEqual([
      { text: 'Orders', fontWeight: 700 },
      { text: ' API' },
    ]);
    expect(w.node('b')).toMatchObject({
      label: 'Pay',
      labelRuns: [{ text: 'P', fontWeight: 700 }, { text: 'ay' }],
    });
  });

  it('keeps an end label’s runs a person typed on a line', () => {
    const w = writing();
    const AB = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ];
    w.merge(doc(AB, [{ id: 'l', from: 'a', to: 'b', fromLabel: 'one' }]));
    w.edit([
      {
        op: 'update',
        id: 'l',
        set: { fromLabelRuns: [{ text: 'one', italic: true }] },
      },
    ]);
    w.merge(
      doc(AB, [
        { id: 'l', from: 'a', to: 'b', fromLabel: 'many', label: 'has' },
      ])
    );
    expect(w.edge('l')).toMatchObject({
      fromLabel: 'one',
      fromLabelRuns: [{ text: 'one', italic: true }],
      label: 'has',
    });
  });
});

describe('what a person did', () => {
  it('moves a node: it stays, and its label and shape follow the text', () => {
    const w = writing();
    w.merge(doc([{ id: 'a', label: 'A' }]));
    w.edit([{ op: 'update', id: 'a', set: { x: 5, y: 5 } }]);
    w.merge(doc([{ id: 'a', label: 'Alpha', shape: 'round' }]));
    expect(w.node('a')).toEqual({
      id: 'a',
      label: 'Alpha',
      x: 5,
      y: 5,
      shape: 'round',
    });
  });

  it('resizes a node: its size stays as the label grows', () => {
    const w = writing();
    w.merge(doc([{ id: 'a', label: 'A' }]));
    w.edit([{ op: 'update', id: 'a', set: { w: 300, h: 90 } }]);
    w.merge(doc([{ id: 'a', label: 'A much longer label' }]));
    expect(w.node('a')).toMatchObject({
      label: 'A much longer label',
      w: 300,
      h: 90,
    });
  });

  it('deletes a node: it stays deleted, and the lines the text draws to it are left out', () => {
    const w = writing();
    w.merge(mermaid('flowchart TD\n  A --> B\n'));
    w.edit([{ op: 'remove', id: 'B' }]);
    w.merge(mermaid('flowchart TD\n  A --> B\n  C --> B\n  A --> C\n'));
    expect(w.canvas.nodes.map(n => n.id)).toEqual(['A', 'C']);
    expect(w.canvas.edges.map(e => [e.from, e.to])).toEqual([['A', 'C']]);
  });

  it('deletes a node and brings it back: it follows the text again, and gains its lines at once', () => {
    const w = writing();
    w.merge(mermaid('flowchart TD\n  A --> B\n'));
    const before = w.canvas;
    w.edit([{ op: 'remove', id: 'B' }]);
    w.merge(mermaid('flowchart TD\n  A --> B\n  B --> C\n'));
    expect(w.edge('link:1')).toBeUndefined();
    // Undo puts the node back as it was.
    w.edit([{ op: 'add', node: before.nodes[1] as DiagramNode, at: 1 }]);
    w.edit([{ op: 'add', edge: before.edges[0] as DiagramEdge }]);
    w.merge(mermaid('flowchart TD\n  A --> B[Bee]\n  B --> C\n'));
    expect(w.node('B')?.label).toBe('Bee');
    expect(w.edge('link:1')).toMatchObject({ from: 'B', to: 'C' });
  });

  it('adds a node of their own: it is left alone, and its id is never taken', () => {
    const w = writing(doc([{ id: 'A', label: 'Mine', x: 0, y: 0 }]));
    w.merge(mermaid('flowchart TD\n  A[Theirs] --> B\n'));
    expect(w.node('A')).toEqual({ id: 'A', label: 'Mine', x: 0, y: 0 });
    const theirs = w.canvas.nodes.find(n => n.label === 'Theirs');
    expect(theirs?.id).toBe('n1');
    // Later lines that name A land on the writing's own A.
    w.merge(mermaid('flowchart TD\n  A[Theirs] --> B\n  B --> A\n'));
    expect(w.canvas.edges.map(e => [e.from, e.to])).toEqual([
      ['n1', 'B'],
      ['B', 'n1'],
    ]);
  });

  it('adds a node, deletes it, and the text then uses that id: the writing’s element gets another', () => {
    const w = writing();
    w.merge(mermaid('flowchart TD\n  A --> B\n'));
    // n1 was the person's, and is named by a step above the writing.
    w.merge(mermaid('flowchart TD\n  A --> B\n  n1 --> A\n'), {
      named: new Set(['n1']),
    });
    expect(w.node('n1')).toBeUndefined();
    expect(w.canvas.edges.at(-1)).toMatchObject({ from: 'n2', to: 'A' });
  });

  it('a text that names an id the writing gave out as fresh gets a fresh one too', () => {
    const w = writing(doc([{ id: 'A', label: 'Mine' }]));
    w.merge(mermaid('flowchart TD\n  A --> B\n'));
    expect(w.canvas.nodes.map(n => n.id)).toEqual(['A', 'n1', 'B']);
    w.merge(mermaid('flowchart TD\n  A --> B\n  n1[Other] --> B\n'));
    const other = w.canvas.nodes.find(n => n.label === 'Other');
    expect(other?.id).toBe('n2');
    expect(w.node('n1')?.label).toBe('A');
  });

  it('a second writing that reuses A after the first A was deleted gives it the id A', () => {
    const first = writing();
    first.merge(mermaid('flowchart TD\n  A --> B\n'));
    first.edit([{ op: 'remove', id: 'A' }]);
    const second = writing(first.canvas);
    second.merge(mermaid('flowchart TD\n  A[Again] --> C\n'));
    expect(second.node('A')?.label).toBe('Again');
    expect(second.edge('link:0')).toMatchObject({ from: 'A', to: 'C' });
  });

  it('slides a line’s end along its side: the run stays and a new label lands', () => {
    const w = writing();
    w.merge(mermaid('flowchart TD\n  A --> B\n  C\n'));
    w.edit([{ op: 'update', id: 'link:0', set: { toAt: 0.3, toPort: 'top' } }]);
    w.merge(mermaid('flowchart TD\n  A -->|yes| C\n  B\n'));
    expect(w.edge('link:0')).toMatchObject({
      from: 'A',
      to: 'B',
      toAt: 0.3,
      label: 'yes',
    });
  });

  it('moves a node into a frame: their frame stays', () => {
    const w = writing();
    w.merge(
      doc([{ id: 'a' }], [], {
        groups: [
          { id: 'f', label: 'F' },
          { id: 'g', label: 'G' },
        ],
      })
    );
    w.edit([{ op: 'update', id: 'a', set: { group: 'f' } }]);
    w.merge(
      doc([{ id: 'a', group: 'g' }], [], {
        groups: [
          { id: 'f', label: 'F' },
          { id: 'g', label: 'G' },
        ],
      })
    );
    expect(w.node('a')?.group).toBe('f');
  });

  it('locks an element: nothing of it changes', () => {
    const w = writing();
    w.merge(doc([{ id: 'a', label: 'A' }], [], { groups: [{ id: 'f' }] }));
    w.edit([{ op: 'update', id: 'a', set: { locked: true } }]);
    w.merge(doc([{ id: 'a', label: 'Changed', shape: 'round' }]));
    expect(w.node('a')).toEqual({ id: 'a', label: 'A', locked: true });
  });

  it('locks a frame: what is in it does not change', () => {
    const w = writing();
    w.merge(
      doc([{ id: 'a', label: 'A', group: 'f' }], [], { groups: [{ id: 'f' }] })
    );
    w.edit([{ op: 'update', id: 'f', set: { locked: true } }]);
    w.merge(
      doc([{ id: 'a', label: 'Changed', group: 'f' }], [], {
        groups: [{ id: 'f' }],
      })
    );
    expect(w.node('a')?.label).toBe('A');
  });

  it('is dragging or typing in an element: the change waits, and lands once let go', () => {
    const w = writing();
    w.merge(doc([{ id: 'a', label: 'A' }]));
    const held = w.merge(doc([{ id: 'a', label: 'Alpha' }]), {
      held: new Set(['a']),
    });
    expect(held.waiting).toEqual(['a']);
    expect(w.node('a')?.label).toBe('A');
    w.merge(doc([{ id: 'a', label: 'Alpha' }]));
    expect(w.node('a')?.label).toBe('Alpha');
  });

  it('is dragging a frame while a box inside it is reworded: the wording waits for the members', () => {
    const w = writing();
    const frame = (label: string) =>
      doc([{ id: 'm', label, group: 'f' }], [], { groups: [{ id: 'f' }] });
    w.merge(frame('M'));
    w.merge(frame('Member'), { held: new Set(['f', 'm']) });
    expect(w.node('m')?.label).toBe('M');
    w.merge(frame('Member'));
    expect(w.node('m')?.label).toBe('Member');
  });

  it('is dragging a line’s end while the text takes back the box at its other end: the box stays', () => {
    const w = writing();
    w.merge(mermaid('flowchart TD\n  A --> B\n'));
    w.merge(mermaid('flowchart TD\n  A\n'), { held: new Set(['link:0']) });
    expect(w.node('B')).toBeDefined();
    expect(w.edge('link:0')).toBeDefined();
  });

  it('makes one word of a label bold: the label and its looks stay as the text changes it', () => {
    const w = writing();
    w.merge(doc([{ id: 'a', label: 'Pay now' }]));
    const r = setRunStyle({ text: 'Pay now' }, 0, 3, { fontWeight: 700 });
    w.edit([
      {
        op: 'update',
        id: 'a',
        set: { label: r.text, labelRuns: r.runs ?? [] },
      },
    ]);
    const typed = w.node('a');
    w.merge(doc([{ id: 'a', label: 'Pay later' }]));
    expect(w.node('a')).toEqual(typed);
  });

  it('draws a line from their node to a written node: the node stays when the text takes it back', () => {
    const w = writing(doc([{ id: 'mine', label: 'Mine', x: 0, y: 0 }]));
    w.merge(mermaid('flowchart TD\n  A --> B\n'));
    w.edit([{ op: 'add', edge: { id: 'their', from: 'mine', to: 'B' } }]);
    w.merge(mermaid('flowchart TD\n  A\n'));
    expect(w.node('B')).toBeDefined();
    expect(w.edge('their')).toBeDefined();
    // The writing's own line between A and B is taken back.
    expect(w.edge('link:0')).toBeUndefined();
  });

  it('draws that line, then undoes it: the node stays while Redo could bring it back', () => {
    const w = writing(doc([{ id: 'mine', label: 'Mine', x: 0, y: 0 }]));
    w.merge(mermaid('flowchart TD\n  A --> B\n'));
    w.edit([{ op: 'add', edge: { id: 'their', from: 'mine', to: 'B' } }]);
    w.edit([{ op: 'remove', id: 'their' }]);
    // The step that drew the line is on the redo list, and names B.
    const redo = new Set(['their', 'mine', 'B']);
    w.merge(mermaid('flowchart TD\n  A\n'), { named: redo });
    expect(w.node('B')).toBeDefined();
    // Once that step is gone, the next merge takes B back.
    w.merge(mermaid('flowchart TD\n  A\n'));
    expect(w.node('B')).toBeUndefined();
  });

  it('nudges a written node right, then left again: the node stays while those steps are in the history', () => {
    const w = writing();
    w.merge(doc([{ id: 'a', x: 0, y: 0 }, { id: 'b' }]));
    w.edit([{ op: 'update', id: 'a', set: { x: 10 } }]);
    w.edit([{ op: 'update', id: 'a', set: { x: 0 } }]);
    w.merge(doc([{ id: 'b' }]), { named: new Set(['a']) });
    expect(w.node('a')).toEqual({ id: 'a', x: 0, y: 0 });
    w.merge(doc([{ id: 'b' }]));
    expect(w.node('a')).toBeUndefined();
  });

  it('does nothing, and the text no longer has an element: it is removed, with its lines', () => {
    const w = writing(doc([{ id: 'mine', x: 0, y: 0 }]));
    w.merge(mermaid('flowchart TD\n  A --> B\n  B --> C\n'));
    const r = w.merge(mermaid('flowchart TD\n  A --> C\n'));
    // The line the text still has is pointed at C first, then B goes, and
    // its other line with it.
    expect(r.ops).toEqual([
      { op: 'update', id: 'link:0', set: { to: 'C' } },
      { op: 'remove', id: 'B' },
    ]);
    expect(w.canvas.edges).toEqual([{ id: 'link:0', from: 'A', to: 'C' }]);
    expect(w.canvas.nodes.map(n => n.id)).toEqual(['mine', 'A', 'C']);
    expect(w.node('mine')).toEqual({ id: 'mine', x: 0, y: 0 });
  });

  it('does nothing, and the text no longer gives a label: it is cleared', () => {
    const w = writing();
    w.merge(doc([{ id: 'a', label: 'A', style: { fill: '#336699' } }], [], {}));
    w.merge(doc([{ id: 'a' }]));
    expect(w.node('a')).toEqual({ id: 'a' });
  });
});

describe('what the text takes back', () => {
  it('leaves a node a person moved', () => {
    const w = writing();
    w.merge(doc([{ id: 'a' }, { id: 'b' }]));
    w.edit([{ op: 'update', id: 'a', set: { x: 40, y: 40 } }]);
    w.merge(doc([{ id: 'b' }]));
    expect(w.node('a')).toEqual({ id: 'a', x: 40, y: 40 });
  });

  it('leaves a node a person gave a fill', () => {
    const w = writing();
    w.merge(doc([{ id: 'a' }, { id: 'b' }]));
    w.edit([{ op: 'update', id: 'a', set: { style: { fill: '#993366' } } }]);
    w.merge(doc([{ id: 'b' }]));
    expect(w.node('a')).toBeDefined();
  });

  it('takes back a node the editor placed, since the place is not a person’s', () => {
    const w = writing();
    w.merge(doc([{ id: 'a' }, { id: 'b' }]));
    w.place([{ op: 'update', id: 'a', set: { x: 40, y: 40 } }]);
    w.merge(doc([{ id: 'b' }]));
    expect(w.node('a')).toBeUndefined();
  });

  it('leaves a locked node', () => {
    const w = writing();
    w.merge(doc([{ id: 'a' }, { id: 'b' }]));
    w.edit([{ op: 'update', id: 'a', set: { locked: true } }]);
    w.merge(doc([{ id: 'b' }]));
    expect(w.node('a')).toBeDefined();
  });

  it('waits for a held node, and takes it back once let go', () => {
    const w = writing();
    w.merge(doc([{ id: 'a' }, { id: 'b' }]));
    const r = w.merge(doc([{ id: 'b' }]), { held: new Set(['a']) });
    expect(r.waiting).toEqual(['a']);
    expect(w.node('a')).toBeDefined();
    w.merge(doc([{ id: 'b' }]));
    expect(w.node('a')).toBeUndefined();
  });

  it('keeps the two ends of a held line, and says the line is waited on', () => {
    const w = writing();
    w.merge(mermaid('flowchart TD\n  A --> B\n'));
    const r = w.merge(mermaid('flowchart TD\n  C\n'), {
      held: new Set(['link:0']),
    });
    expect(w.canvas.nodes.map(n => n.id)).toEqual(['A', 'B', 'C']);
    expect(r.waiting).toContain('link:0');
    w.merge(mermaid('flowchart TD\n  C\n'));
    expect(w.canvas.nodes.map(n => n.id)).toEqual(['C']);
    expect(w.canvas.edges).toEqual([]);
  });

  it('keeps a written frame that holds a person’s box, and takes back one that holds only its own', () => {
    const w = writing();
    w.merge(
      doc([{ id: 'a', group: 'f' }], [], {
        groups: [{ id: 'f' }, { id: 'g' }],
      })
    );
    w.edit([{ op: 'add', node: { id: 'mine', group: 'g', x: 0, y: 0 } }]);
    w.merge(doc([{ id: 'z' }]));
    expect(w.canvas.groups?.map(g => g.id)).toEqual(['g']);
    expect(w.canvas.nodes.map(n => n.id)).toEqual(['mine', 'z']);
  });

  it('clears a field it gave and keeps one a person changed', () => {
    const w = writing();
    w.merge(
      doc([
        {
          id: 'a',
          label: 'A',
          shape: 'round',
          style: { fill: '#336699', color: '#111111' },
        },
      ])
    );
    w.edit([{ op: 'update', id: 'a', set: { style: { fill: '#993366' } } }]);
    w.merge(doc([{ id: 'a', label: 'A' }]));
    expect(w.node('a')).toEqual({
      id: 'a',
      label: 'A',
      style: { fill: '#993366' },
    });
  });

  it('never clears a place the editor gave', () => {
    const w = writing();
    w.merge(doc([{ id: 'a', label: 'A' }]));
    w.place([{ op: 'update', id: 'a', set: { x: 10, y: 20 } }]);
    w.merge(doc([{ id: 'a' }]));
    expect(w.node('a')).toEqual({ id: 'a', x: 10, y: 20 });
  });

  it('gives a line colour while a person’s fill is on, and keeps it when the fill is undone', () => {
    // A person gives a box a red fill; the text gives it a line colour; the
    // fill's step is undone, which takes off only the fill.
    const w = writing();
    w.merge(doc([{ id: 'a' }]));
    w.edit([{ op: 'update', id: 'a', set: { style: { fill: '#cc3333' } } }]);
    w.merge(doc([{ id: 'a', style: { color: '#333333' } }]));
    w.edit([{ op: 'update', id: 'a', unset: ['style.fill'] }]);
    w.merge(doc([{ id: 'a', style: { color: '#333333' } }]));
    expect(w.node('a')?.style).toEqual({ color: '#333333' });
  });

  it('writes a new word at once after a dragged frame goes back on Escape', () => {
    const w = writing();
    const frame = (label: string) =>
      doc([{ id: 'm', label, group: 'f' }], [], { groups: [{ id: 'f' }] });
    w.merge(frame('M'));
    w.merge(frame('Member'), { held: new Set(['f', 'm']) });
    // Escape puts the frame back as it was, and nothing is held.
    w.merge(frame('Member'));
    expect(w.node('m')?.label).toBe('Member');
    expect(w.canvas.groups).toEqual([{ id: 'f' }]);
  });
});

describe('frames a person deleted', () => {
  const FRAMED = (more: DiagramNode[] = []) =>
    doc([{ id: 'a', group: 'f' }, { id: 'b', group: 'f' }, ...more], [], {
      groups: [{ id: 'f', label: 'F' }],
    });

  it('deletes a written frame with what was in it: a node the text adds to it is left out', () => {
    const w = writing();
    w.merge(FRAMED());
    w.edit([
      { op: 'remove', id: 'a' },
      { op: 'remove', id: 'b' },
      { op: 'remove', id: 'f' },
    ]);
    const r = w.merge(FRAMED([{ id: 'c', group: 'f' }]));
    expect(r.ops).toEqual([]);
    expect(w.canvas.nodes).toEqual([]);
  });

  it('deletes a written frame and keeps its members: a node the text adds to it arrives outside any frame', () => {
    const w = writing();
    w.merge(FRAMED());
    w.edit([{ op: 'remove', id: 'f' }]);
    w.merge(FRAMED([{ id: 'c', group: 'f' }]));
    expect(w.node('c')).toEqual({ id: 'c' });
  });

  it('moves the members out first, then deletes the frame: the same', () => {
    const w = writing();
    w.merge(FRAMED());
    w.edit([
      { op: 'update', id: 'a', unset: ['group'] },
      { op: 'update', id: 'b', unset: ['group'] },
      { op: 'remove', id: 'f' },
    ]);
    w.merge(FRAMED([{ id: 'c', group: 'f' }]));
    expect(w.node('c')).toEqual({ id: 'c' });
  });
});

describe('trees', () => {
  /** A tree written as `parent>child` pairs, each node labelled by id. */
  function tree(...pairs: string[]): DiagramDoc {
    const nodes: DiagramNode[] = [{ id: 'root' }];
    const edges: DiagramEdge[] = [];
    for (const pair of pairs) {
      const [from, to] = pair.split('>') as [string, string];
      nodes.push({ id: to });
      edges.push({ id: `to-${to}`, from, to });
    }
    return doc(nodes, edges, { layout: 'tree' });
  }

  it('deletes a branch while the text goes on writing its children: they are left out, and so on down', () => {
    const w = writing();
    w.merge(tree('root>a', 'root>b'));
    w.edit([{ op: 'remove', id: 'a' }]);
    w.merge(tree('root>a', 'root>b', 'a>a1', 'a1>a11', 'b>b1'));
    expect(w.canvas.nodes.map(n => n.id)).toEqual(['root', 'b', 'b1']);
  });

  it('writes the children as loose boxes where the document is not a tree', () => {
    const w = writing();
    const flow = (...pairs: string[]) => ({
      ...tree(...pairs),
      layout: undefined,
    });
    w.merge(flow('root>a'));
    w.edit([{ op: 'remove', id: 'a' }]);
    w.merge(flow('root>a', 'a>a1'));
    expect(w.canvas.nodes.map(n => n.id)).toEqual(['root', 'a1']);
  });

  it('deletes that branch and undoes: the branch and its children come back', () => {
    const w = writing();
    w.merge(tree('root>a', 'root>b'));
    const before = w.canvas;
    w.edit([{ op: 'remove', id: 'a' }]);
    const text = tree('root>a', 'root>b', 'a>a1', 'a1>a11');
    w.merge(text);
    expect(w.node('a1')).toBeUndefined();
    // Undo puts a and its line back.
    w.edit([
      { op: 'add', node: before.nodes[1] as DiagramNode, at: 1 },
      { op: 'add', edge: before.edges[0] as DiagramEdge, at: 0 },
    ]);
    w.merge(text);
    expect(w.canvas.nodes.map(n => n.id)).toEqual([
      'root',
      'a',
      'b',
      'a1',
      'a11',
    ]);
    expect(w.canvas.edges.map(e => e.id)).toEqual([
      'to-a',
      'to-b',
      'to-a1',
      'to-a11',
    ]);
  });
});

describe('order follows the text', () => {
  it('adds what arrives late after the element before it in the text', () => {
    const w = writing(doc([{ id: 'mine', x: 0, y: 0 }]));
    w.merge(mermaid('flowchart TD\n  A --> B\n  B --> C\n'));
    const before = w.canvas;
    w.edit([{ op: 'remove', id: 'B' }]);
    w.edit([{ op: 'add', node: { id: 'p', x: 0, y: 900 } }]);
    w.merge(mermaid('flowchart TD\n  A --> B\n  B --> C\n  C --> D\n'));
    // Undo of the delete puts B and its lines back where they were.
    w.edit([
      { op: 'add', node: before.nodes[2] as DiagramNode, at: 2 },
      { op: 'add', edge: before.edges[0] as DiagramEdge, at: 0 },
      { op: 'add', edge: before.edges[1] as DiagramEdge, at: 1 },
    ]);
    w.merge(
      mermaid('flowchart TD\n  A --> B\n  B --> C\n  C --> D\n  A --> D\n')
    );
    expect(w.canvas.nodes.map(n => n.id)).toEqual([
      'mine',
      'A',
      'B',
      'C',
      'D',
      'p',
    ]);
    expect(w.canvas.edges.map(e => e.id)).toEqual([
      'link:0',
      'link:1',
      'link:2',
      'link:3',
    ]);
  });

  it('puts a line left out for a deleted end back in its turn once the end is back', () => {
    const w = writing();
    w.merge(mermaid('flowchart TD\n  A --> B\n'));
    const before = w.canvas;
    w.edit([{ op: 'remove', id: 'B' }]);
    w.merge(mermaid('flowchart TD\n  A --> B\n  B --> C\n  A --> C\n'));
    expect(w.canvas.edges.map(e => e.id)).toEqual(['link:2']);
    w.edit([
      { op: 'add', node: before.nodes[1] as DiagramNode, at: 1 },
      { op: 'add', edge: before.edges[0] as DiagramEdge, at: 0 },
    ]);
    const r = w.merge(
      mermaid('flowchart TD\n  A --> B\n  B --> C\n  A --> C\n')
    );
    expect(r.ops).toEqual([
      { op: 'add', edge: { id: 'link:1', from: 'B', to: 'C' }, at: 1 },
    ]);
    expect(w.canvas.edges.map(e => e.id)).toEqual([
      'link:0',
      'link:1',
      'link:2',
    ]);
  });

  it('adds a member of a stack after the last of its stack the text gave before it', () => {
    const w = writing();
    const head = 'timeline\n  2020 : a : b\n';
    w.merge(mermaid(head));
    // The person moves the first event of the period to its end.
    w.edit([{ op: 'reorder', id: 'event:0', to: w.canvas.nodes.length - 1 }]);
    w.merge(mermaid(`${head.trimEnd()} : c\n`));
    const period = w.canvas.nodes
      .filter(n => n.group === 'period:0')
      .map(n => n.id);
    // The new event follows every event of its period the text gave
    // before it, wherever the person put them.
    expect(period).toEqual(['event:1', 'event:0', 'event:2']);
  });

  it('leaves a person’s order alone', () => {
    const w = writing();
    w.merge(doc([{ id: 'a' }, { id: 'b' }, { id: 'c' }]));
    w.edit([{ op: 'reorder', id: 'a', to: 2 }]);
    const r = w.merge(doc([{ id: 'a' }, { id: 'b' }, { id: 'c' }]));
    expect(r.ops).toEqual([]);
    expect(w.canvas.nodes.map(n => n.id)).toEqual(['b', 'c', 'a']);
  });
});

describe('fresh ids', () => {
  it('come from the id source given, past every id something else holds', () => {
    const w = writing(doc([{ id: 'A', x: 0, y: 0 }]));
    let n = 0;
    const r = w.merge(mermaid('flowchart TD\n  A --> B\n'), {
      ids: () => kind => `${kind}-${++n}`,
      named: new Set(['node-1']),
    });
    expect(r.added).toEqual(['node-2', 'B', 'link:0']);
    expect(w.edge('link:0')).toMatchObject({ from: 'node-2', to: 'B' });
  });
});

describe('what a kind’s things need', () => {
  const KINDS = [EDITED_TIMELINE];

  /** A writing of a timeline whose merges ask the kind what is needed. */
  function timeline() {
    const w = writing();
    const merge = (text: DiagramDoc) =>
      w.merge(text, { lacking: ops => unmetAfter(w.canvas, ops, KINDS) });
    merge(timelineDoc());
    return { w, merge };
  }
  const note = (about: string) => ({
    id: 'memo',
    label: 'Press day',
    meta: { about },
  });
  const without = (id: string, more: DiagramNode[] = []) => {
    const d = timelineDoc();
    return {
      ...d,
      nodes: [...d.nodes.filter(n => n.id !== id), ...more],
      edges: d.edges.filter(e => e.from !== id && e.to !== id),
    };
  };

  it('keeps an event a person’s note is about', () => {
    const { w, merge } = timeline();
    w.edit([{ op: 'add', node: note('launch') }]);
    merge(without('launch'));
    expect(w.node('launch')).toBeDefined();
    expect(w.node('memo')).toBeDefined();
  });

  it('keeps an event a written note the text still has is about', () => {
    const { w, merge } = timeline();
    merge({
      ...timelineDoc(),
      nodes: [...timelineDoc().nodes, note('launch')],
    });
    merge(without('launch', [note('launch')]));
    expect(w.node('launch')).toBeDefined();
  });

  it('takes an event back with the written note about it', () => {
    const { w, merge } = timeline();
    merge({
      ...timelineDoc(),
      nodes: [...timelineDoc().nodes, note('launch')],
    });
    merge(without('launch'));
    expect(w.canvas.nodes.map(n => n.id)).toEqual(['founded', 'today']);
  });
});

describe('through a store’s history', () => {
  /** A writing into a store's step, merged again after every change of
   *  the person's, as the editor merges after an undo or a redo. */
  function stored() {
    const store = createDiagramStore({
      doc: doc([{ id: 'mine', label: 'Mine', x: 0, y: 0 }]),
    });
    let base = startBase(store.getState().doc);
    let step: OpenStep | null = null;
    let text = EMPTY;
    const merge = (next = text) => {
      text = next;
      const r = mergeArriving(store.getState().doc, text, base, {
        held: new Set(),
        named: step?.named() ?? new Set(),
      });
      base = r.base;
      if (r.ops.length === 0) return;
      step ??= store.stream();
      expect(step.apply(r.ops).ok).toBe(true);
    };
    const has = (id: Id) => store.getState().doc.nodes.some(n => n.id === id);
    return { store, merge, has };
  }

  it('a person adds n1 and deletes it, the text names n1: Undo brings theirs back beside the writing’s', () => {
    const { store, merge, has } = stored();
    merge(mermaid('flowchart TD\n  A --> B\n'));
    store.apply([{ op: 'add', node: { id: 'n1', label: 'Theirs' } }]);
    store.apply([{ op: 'remove', id: 'n1' }]);
    merge(mermaid('flowchart TD\n  A --> B\n  n1[Model] --> A\n'));
    expect(has('n1')).toBe(false);
    expect(store.undo()).toBe(true);
    merge();
    const nodes = store.getState().doc.nodes;
    expect(nodes.find(n => n.id === 'n1')?.label).toBe('Theirs');
    expect(nodes.some(n => n.label === 'Model')).toBe(true);
  });

  it('a person draws a line to a written box and undoes it: the box stays while Redo can bring the line back, and goes after a new edit', () => {
    const { store, merge, has } = stored();
    merge(mermaid('flowchart TD\n  A --> X\n'));
    store.apply([{ op: 'add', edge: { id: 'their', from: 'mine', to: 'X' } }]);
    store.undo();
    merge(mermaid('flowchart TD\n  A\n'));
    expect(has('X')).toBe(true);
    expect(store.redo()).toBe(true);
    expect(store.undo()).toBe(true);
    // A new edit clears the redo list; nothing names X any more.
    store.apply([{ op: 'update', id: 'mine', set: { label: 'Mine too' } }]);
    merge();
    expect(has('X')).toBe(false);
  });

  it('a person renames a box the text then opens as a frame: Undo and Redo keep working on the box, and it goes after a new edit', () => {
    const { store, merge, has } = stored();
    const first = 'stateDiagram-v2\n  Idle --> Active\n';
    merge(mermaid(first));
    store.apply([{ op: 'update', id: 'Active', set: { label: 'Running' } }]);
    merge(mermaid(`${first}  state Active {\n    Ready --> Busy\n  }\n`));
    const groups = () => (store.getState().doc.groups ?? []).map(g => g.id);
    const [frame] = groups();
    expect(frame).not.toBe('Active');
    const label = () =>
      store.getState().doc.nodes.find(n => n.id === 'Active')?.label;
    expect(store.undo()).toBe(true);
    merge();
    expect(label()).toBe('Active');
    expect(store.redo()).toBe(true);
    merge();
    expect(label()).toBe('Running');
    expect(store.undo()).toBe(true);
    store.apply([{ op: 'update', id: 'mine', set: { label: 'Mine too' } }]);
    merge();
    expect(has('Active')).toBe(false);
    expect(groups()).toEqual([frame]);
  });

  it('a person nudges a written box right and back: it stays, and Undo applies', () => {
    const { store, merge, has } = stored();
    merge(
      doc([
        { id: 'x', x: 100, y: 0 },
        { id: 'y', x: 300, y: 0 },
      ])
    );
    store.apply([{ op: 'update', id: 'x', set: { x: 110 } }]);
    store.apply([{ op: 'update', id: 'x', set: { x: 100 } }]);
    merge(doc([{ id: 'y', x: 300, y: 0 }]));
    expect(has('x')).toBe(true);
    expect(store.undo()).toBe(true);
    expect(store.undo()).toBe(true);
    expect(has('x')).toBe(true);
  });
});

describe('the document’s own fields', () => {
  it('on an empty canvas takes the direction, kind and notation the reader gave', () => {
    const w = writing();
    w.merge(mermaid('flowchart LR\n  A --> B\n'));
    expect(w.canvas.direction).toBe('LR');
    expect(w.canvas.kind).toBe('flowchart');
    expect(w.canvas.notation).toEqual({ name: 'mermaid', type: 'flowchart' });
  });

  it('on a canvas that holds anything sets none of them', () => {
    const w = writing(doc([{ id: 'p', x: 0, y: 0 }]));
    w.merge(mermaid('flowchart LR\n  A --> B\n'));
    expect(w.canvas.direction).toBeUndefined();
    expect(w.canvas.notation).toBeUndefined();
  });

  it('keeps a direction a person changed', () => {
    const w = writing();
    w.merge(mermaid('flowchart LR\n  A --> B\n'));
    w.edit([{ op: 'document', set: { direction: 'TB' } }]);
    w.merge(mermaid('flowchart RL\n  A --> B\n'));
    expect(w.canvas.direction).toBe('TB');
  });
});

describe('a box the text opens as a frame', () => {
  const FIRST = 'stateDiagram-v2\n  Idle --> Active\n';
  const LATER = `${FIRST}  state Active {\n    Ready --> Busy\n  }\n`;

  it('becomes a frame under the same id, its lines with it', () => {
    const w = writing();
    w.merge(mermaid(FIRST));
    expect(w.node('Active')).toBeDefined();
    w.merge(mermaid(LATER));
    expect(w.node('Active')).toBeUndefined();
    expect(w.canvas.groups?.map(g => g.id)).toEqual(['Active']);
    expect(w.node('Ready')?.group).toBe('Active');
    expect(w.canvas.edges.find(e => e.from === 'Idle')?.to).toBe('Active');
  });

  it('stays a box when a person touched it, and the frame comes beside it under a fresh id', () => {
    const w = writing();
    w.merge(mermaid(FIRST));
    w.edit([{ op: 'update', id: 'Active', set: { label: 'Running' } }]);
    const r = w.merge(mermaid(LATER));
    expect(r.beside).toEqual(['Active']);
    expect(w.node('Active')?.label).toBe('Running');
    const frame = w.canvas.groups?.[0]?.id;
    expect(frame).toBeDefined();
    expect(frame).not.toBe('Active');
    expect(w.node('Ready')?.group).toBe(frame);
    expect(w.node('Busy')?.group).toBe(frame);
    // The writing's line goes to the frame, as it would with no person.
    expect(w.canvas.edges.find(e => e.from === 'Idle')?.to).toBe(frame);
    // Said once.
    expect(w.merge(mermaid(LATER)).beside).toBeUndefined();
  });

  it('keeps a box a step above names, and takes it away once nothing does', () => {
    const w = writing();
    w.merge(mermaid(FIRST));
    w.merge(mermaid(LATER), { named: new Set(['Active']) });
    expect(w.node('Active')).toBeDefined();
    const frame = w.canvas.groups?.[0]?.id as Id;
    expect(w.node('Ready')?.group).toBe(frame);
    w.merge(mermaid(LATER), { named: new Set(['Active']) });
    expect(w.node('Active')).toBeDefined();
    // The step is gone: the box was the writing's and nobody touched it.
    w.merge(mermaid(LATER));
    expect(w.node('Active')).toBeUndefined();
    expect(w.canvas.groups?.map(g => g.id)).toEqual([frame]);
    expect(w.canvas.edges.find(e => e.from === 'Idle')?.to).toBe(frame);
  });

  it('becomes the frame under its own id when a step above only refers to it, its named line coming back under its own id', () => {
    // A person deleted Idle and undid it: the step acts on Idle and its
    // line, and refers to Active through the line it puts back.
    const w = writing();
    w.merge(mermaid(FIRST));
    const line = w.canvas.edges[0]?.id as Id;
    const r = w.merge(mermaid(LATER), {
      named: new Set(['Idle', line, 'Active']),
      actedOn: new Set(['Idle', line]),
    });
    expect(r.beside).toBeUndefined();
    expect(w.node('Active')).toBeUndefined();
    expect(w.canvas.groups?.map(g => g.id)).toEqual(['Active']);
    expect(w.node('Ready')?.group).toBe('Active');
    expect(w.edge(line)).toEqual({ id: line, from: 'Idle', to: 'Active' });
  });

  it('stays a box when a step above names a line of it that the text no longer says', () => {
    const w = writing();
    w.merge(mermaid('stateDiagram-v2\n  Idle --> Active\n  Done --> Active\n'));
    const line = w.canvas.edges[1]?.id as Id;
    const r = w.merge(mermaid(LATER), {
      named: new Set([line]),
      actedOn: new Set([line]),
    });
    expect(r.beside).toEqual(['Active']);
    expect(w.edge(line)).toBeDefined();
  });

  it('waits while the box is held', () => {
    const w = writing();
    w.merge(mermaid(FIRST));
    const r = w.merge(mermaid(LATER), { held: new Set(['Active']) });
    expect(r.beside).toBeUndefined();
    expect(w.canvas.groups ?? []).toEqual([]);
    w.merge(mermaid(LATER));
    expect(w.node('Active')).toBeUndefined();
    expect(w.canvas.groups?.map(g => g.id)).toEqual(['Active']);
  });
});
