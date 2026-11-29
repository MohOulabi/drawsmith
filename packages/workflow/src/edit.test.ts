import type { DiagramDoc, DiagramNode } from '@drawsmith/core';
import {
  type CanConnect,
  type CommandEntry,
  createDiagramStore,
  runCommand,
} from '@drawsmith/core/edit';
import { defineStepKinds } from '@drawsmith/workflow';
import { DELETE_AND_JOIN, deleteAndJoin } from '@drawsmith/workflow/edit';
import { describe, expect, it } from 'vitest';

/** A start, actions with one way on, a branch and a final step. */
const kinds = defineStepKinds({
  start: { outs: [{ name: 'next', maxEdges: 1 }] },
  act: {
    ins: [{ name: 'in' }],
    outs: [
      { name: 'done', maxEdges: 1 },
      { name: 'failed', maxEdges: 1 },
    ],
  },
  end: { ins: [{ name: 'in' }] },
});

/** Kinds whose lines carry a type. */
const typed = defineStepKinds({
  read: { outs: [{ name: 'rows', type: 'rows' }] },
  filter: {
    ins: [{ name: 'in', accepts: 'rows', maxEdges: 1 }],
    outs: [{ name: 'rows', type: 'rows' }],
  },
  sum: {
    ins: [{ name: 'rows', accepts: 'rows' }],
    outs: [{ name: 'table', type: 'table' }],
  },
  sink: { ins: [{ name: 'data', accepts: ['rows', 'table'] }] },
});

const COMMANDS: readonly CommandEntry[] = [
  {
    name: DELETE_AND_JOIN,
    run: deleteAndJoin,
    label: 'Delete',
    needs: ['delete'],
  },
];

function step(id: string, kind: string, i: number): DiagramNode {
  return {
    id,
    shape: `custom:${kind}`,
    label: id,
    x: i * 300,
    y: 0,
    w: 200,
    h: 80,
  };
}

/** A start, `n` actions in a row by their `done` ports, and an end. */
function chain(n: number): DiagramDoc {
  const ids = ['t', ...Array.from({ length: n }, (_, i) => `a${i + 1}`), 'e'];
  return {
    version: 1,
    kind: 'flowchart',
    direction: 'LR',
    nodes: ids.map((id, i) =>
      step(id, id === 't' ? 'start' : id === 'e' ? 'end' : 'act', i)
    ),
    edges: ids.slice(1).map((id, i) => ({
      id: `l${i}`,
      from: ids[i] as string,
      fromPort: i === 0 ? 'next' : 'done',
      to: id,
      toPort: 'in',
      ...(i === 0 ? { label: 'go', style: { color: 'teal' as const } } : {}),
    })),
  };
}

/** Deletes `ids`, selected in the order given, through the command's
 *  entry. */
function deleted(
  doc: DiagramDoc,
  ids: string[],
  canConnect: CanConnect | null = kinds.canConnect
) {
  const store = createDiagramStore(canConnect ? { doc, canConnect } : { doc });
  store.select(ids);
  runCommand(store, COMMANDS, DELETE_AND_JOIN, {});
  return store;
}

describe('deleteAndJoin', () => {
  it('joins the line in to where the line out went, keeping its look and label', () => {
    const doc = deleted(chain(3), ['a2']).getState().doc;
    expect(doc.nodes.map(n => n.id)).toEqual(['t', 'a1', 'a3', 'e']);
    expect(doc.edges.find(e => e.from === 'a1')).toEqual({
      id: 'l1',
      from: 'a1',
      fromPort: 'done',
      to: 'a3',
      toPort: 'in',
    });
    const first = deleted(chain(3), ['a1']).getState().doc.edges[0];
    expect(first).toMatchObject({
      id: 'l0',
      from: 't',
      fromPort: 'next',
      to: 'a2',
      toPort: 'in',
      label: 'go',
      style: { color: 'teal' },
    });
  });

  it('is one undo step', () => {
    const doc = chain(3);
    const store = deleted(doc, ['a2']);
    expect(store.getState().history.undo.length).toBe(1);
    store.undo();
    expect(store.getState().doc).toEqual(doc);
  });

  it('joins across a chain of three, whatever order they were selected in', () => {
    const orders = [
      ['a1', 'a2', 'a3'],
      ['a3', 'a1', 'a2'],
      ['a2', 'a3', 'a1'],
    ];
    const docs = orders.map(o => deleted(chain(3), o).getState().doc);
    for (const d of docs) expect(d).toEqual(docs[0]);
    expect(docs[0]?.edges).toEqual([
      {
        id: 'l0',
        from: 't',
        fromPort: 'next',
        to: 'e',
        toPort: 'in',
        label: 'go',
        style: { color: 'teal' },
      },
    ]);
  });

  it('deletes plainly a step with more than one line in or out', () => {
    const doc = chain(2);
    doc.nodes.push(step('x', 'end', 9));
    doc.edges.push({
      id: 'f',
      from: 'a1',
      fromPort: 'failed',
      to: 'x',
      toPort: 'in',
    });
    const after = deleted(doc, ['a1']).getState().doc;
    expect(after.edges.map(e => e.id)).toEqual(['l2']);
  });

  it('does not join where the same line is there already', () => {
    const doc = chain(1);
    doc.edges.push({
      id: 'direct',
      from: 't',
      fromPort: 'next',
      to: 'e',
      toPort: 'in',
    });
    // Without the rule, which would refuse a second line from one port.
    const after = deleted(doc, ['a1'], null).getState().doc;
    expect(after.edges.map(e => e.id)).toEqual(['direct']);
  });

  it('does not join a line that was selected to go', () => {
    const doc = deleted(chain(3), ['a2', 'l2']).getState().doc;
    expect(doc.edges.map(e => e.id)).toEqual(['l0', 'l3']);
  });

  it('joins only where the types allow', () => {
    const base = (middle: string, last: string): DiagramDoc => ({
      version: 1,
      kind: 'flowchart',
      nodes: [step('r', 'read', 0), step('m', middle, 1), step('z', last, 2)],
      edges: [
        {
          id: 'in',
          from: 'r',
          fromPort: 'rows',
          to: 'm',
          toPort: middle === 'filter' ? 'in' : 'rows',
        },
        {
          id: 'out',
          from: 'm',
          fromPort: middle === 'sum' ? 'table' : 'rows',
          to: 'z',
          toPort: last === 'sink' ? 'data' : 'in',
        },
      ],
    });
    // Across a filter: rows into rows.
    const filter = deleted(base('filter', 'filter'), ['m'], typed.canConnect);
    expect(filter.getState().doc.edges).toEqual([
      { id: 'in', from: 'r', fromPort: 'rows', to: 'z', toPort: 'in' },
    ]);
    // Across a sum into a sink, which takes rows as well as a table.
    const sink = deleted(base('sum', 'sink'), ['m'], typed.canConnect);
    expect(sink.getState().doc.edges).toEqual([
      { id: 'in', from: 'r', fromPort: 'rows', to: 'z', toPort: 'data' },
    ]);
    // A table is never joined into a rows in.
    const table: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        step('s', 'sum', 0),
        step('m', 'filter', 1),
        step('z', 'filter', 2),
      ],
      edges: [
        { id: 'in', from: 's', fromPort: 'table', to: 'm', toPort: 'in' },
        { id: 'out', from: 'm', fromPort: 'rows', to: 'z', toPort: 'in' },
      ],
    };
    const refused = deleted(table, ['m'], typed.canConnect).getState().doc;
    expect(refused.edges).toEqual([]);
    expect(refused.nodes.map(n => n.id)).toEqual(['s', 'z']);
  });

  it('obeys the delete switch through its entry’s needs', () => {
    const store = createDiagramStore({
      doc: chain(2),
      canConnect: kinds.canConnect,
      abilities: { delete: false },
    });
    store.select(['a1']);
    runCommand(store, COMMANDS, DELETE_AND_JOIN, {});
    expect(store.getState().doc).toEqual(chain(2));
    expect(DELETE_AND_JOIN).toBe('custom:workflow/delete-and-join');
  });
});
