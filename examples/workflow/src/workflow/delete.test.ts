import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import { WORDS } from '../words';
import { workflowCanConnect } from './connections';
import { DELETE_STEPS, deleteSteps, workflowCommands } from './delete';
import { sampleWorkflow } from './sample';

const RULES = workflowCanConnect(WORDS.en.reasons);
const SIZE = { w: 216, h: 92 };

/** A trigger, `n` actions in a row by their `done` outputs, and an end. */
function chain(n: number): DiagramDoc {
  const ids = ['t', ...Array.from({ length: n }, (_, i) => `a${i + 1}`), 'e'];
  return {
    version: 1,
    kind: 'flowchart',
    direction: 'LR',
    nodes: ids.map((id, i) => ({
      id,
      shape: `custom:${id === 't' ? 'trigger' : id === 'e' ? 'end' : 'action'}`,
      label: id,
      x: i * 300,
      y: 0,
      ...SIZE,
    })),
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

/** A store over `doc` with the workflow's rules and its commands. */
function storeOf(doc: DiagramDoc, canConnect = RULES) {
  return createDiagramStore({ doc, canConnect });
}

/** Deletes `ids`, selected in the order given, and gives the document. */
function deleted(doc: DiagramDoc, ids: string[], canConnect = RULES) {
  const store = storeOf(doc, canConnect);
  store.select(ids);
  store.run(deleteSteps, {}, { command: DELETE_STEPS });
  return store;
}

describe('the workflow delete', () => {
  it('joins the line in to where the line out went, keeping its look and label', () => {
    const store = deleted(chain(3), ['a2']);
    const doc = store.getState().doc;
    expect(doc.nodes.map(n => n.id)).toEqual(['t', 'a1', 'a3', 'e']);
    expect(doc.edges.find(e => e.from === 'a1')).toEqual({
      id: 'l1',
      from: 'a1',
      fromPort: 'done',
      to: 'a3',
      toPort: 'in',
    });
    // The first line keeps its label and colour when it is the one joined.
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

  it('deletes as plain delete does where the rules refuse the join', () => {
    // Out of stock waits and asks again: without the wait, the stock check
    // would be joined to itself, which the rules refuse.
    const doc = sampleWorkflow('en');
    const doc2 = deleted(doc, ['restock']).getState().doc;
    expect(doc2.nodes.some(n => n.id === 'restock')).toBe(false);
    expect(doc2.edges.map(e => e.id)).toEqual([
      'placed-stock',
      'stock-payment',
      'payment-shipped',
      'payment-cancelled',
    ]);
  });

  it('deletes plainly a step with more than one line in or out', () => {
    // The payment has two outputs in use.
    const doc = deleted(sampleWorkflow('en'), ['payment']).getState().doc;
    expect(doc.edges.map(e => e.id)).toEqual([
      'placed-stock',
      'stock-restock',
      'restock-stock',
    ]);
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
    // Without the rules, which would refuse a second line from one output.
    const after = deleted(doc, ['a1'], undefined as never).getState().doc;
    expect(after.edges.map(e => e.id)).toEqual(['direct']);
  });

  it('does not join a line that was selected to go', () => {
    const doc = deleted(chain(3), ['a2', 'l2']).getState().doc;
    expect(doc.edges.map(e => e.id)).toEqual(['l0', 'l3']);
  });

  it('is offered to the editor as a command of the page’s own', () => {
    expect(workflowCommands('Delete').map(c => c.name)).toEqual([
      'custom:deleteSteps',
    ]);
  });
});
