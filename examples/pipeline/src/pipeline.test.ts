import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore, runCommand } from '@drawsmith/core/edit';
import { runStepRules } from '@drawsmith/workflow';
import { DELETE_AND_JOIN, deleteAndJoin } from '@drawsmith/workflow/edit';
import { type RunEvent, runWorkflow } from '@drawsmith/workflow/run';
import { describe, expect, it } from 'vitest';
import {
  DATA,
  pipelineHandlers,
  type Row,
  RULES,
  STEP_TYPES,
  samplePipeline,
  type Table,
} from './pipeline.ts';

/** Runs a pipeline over the example data and gives what reached each
 *  sink, the events and how it ended. */
async function run(doc: DiagramDoc) {
  const out: Record<string, readonly Row[] | Table> = {};
  const events: RunEvent[] = [];
  const ended = await runWorkflow(
    STEP_TYPES,
    doc,
    pipelineHandlers(DATA, (name, value) => {
      out[name] = value;
    }),
    { onEvent: e => events.push(e) }
  ).ended;
  return { out, events, ended };
}

describe('the pipeline', () => {
  it('meets its rules and runs to its sinks', async () => {
    const doc = samplePipeline();
    expect(runStepRules(doc, RULES)).toEqual([]);
    const { out, ended } = await run(doc);
    expect(ended).toMatchObject({ outcome: 'completed', held: [] });
    expect(out['by country']).toEqual({
      by: 'country',
      counts: { SA: 2, EG: 1 },
    });
    expect(out['open orders']).toEqual([
      { order: 2, customer: 'c2', status: 'open', country: 'AE' },
    ]);
  });

  it('sends both of a split’s values, each along its own line', async () => {
    const { events } = await run(samplePipeline());
    const split = events.find(
      e => e.type === 'step-finished' && e.step === 'paid'
    );
    expect(split).toMatchObject({
      outs: ['matched', 'rest'],
      edges: ['e2', 'e6'],
    });
  });

  it('holds a join until both sides arrive, and keeps it held when one never does', async () => {
    const { events } = await run(samplePipeline());
    expect(
      events
        .filter(e => 'step' in e && e.step === 'join')
        .map(e => e.type)
        .filter(t => t === 'step-held' || t === 'step-finished')
    ).toEqual(['step-held', 'step-finished']);
    // When the customers' way has no rows, the join waits for ever.
    const doc = samplePipeline();
    doc.nodes.push({
      id: 'nobody',
      ...STEP_TYPES.newStep('split', {
        meta: { settings: { field: 'customer', equals: 'nobody' } },
      }),
    });
    doc.edges = doc.edges.filter(e => e.id !== 'e3');
    doc.edges.push(
      {
        id: 'cn',
        from: 'customers',
        fromPort: 'rows',
        to: 'nobody',
        toPort: 'rows',
      },
      {
        id: 'nj',
        from: 'nobody',
        fromPort: 'matched',
        to: 'join',
        toPort: 'rightRows',
      }
    );
    expect(runStepRules(doc, RULES)).toEqual([]);
    const lone = await run(doc);
    expect(lone.ended).toMatchObject({ outcome: 'completed', held: ['join'] });
    expect(lone.out['by country']).toBeUndefined();
    // With no line there at all, the rules say so before a run.
    doc.edges = doc.edges.filter(e => e.id !== 'nj');
    expect(runStepRules(doc, RULES).map(f => [f.code, f.step, f.port])).toEqual(
      [['port-unconnected', 'join', 'rightRows']]
    );
  });

  it('draws top to bottom, ins on the top and outs on the bottom', () => {
    const [split] = STEP_TYPES.pack.shapes.filter(
      s => s.name === 'custom:split'
    );
    expect(split?.ports).toEqual([
      { name: 'rows', x: 0.5, y: 0, dir: 'top' },
      { name: 'matched', x: 1 / 3, y: 1, dir: 'bottom' },
      { name: 'rest', x: 2 / 3, y: 1, dir: 'bottom' },
    ]);
  });

  it('refuses a table into a filter, and a loop', () => {
    const doc = samplePipeline();
    doc.nodes.push({ id: 'f', ...STEP_TYPES.newStep('filter') });
    expect(
      STEP_TYPES.canConnect({
        from: { id: 'count', port: 'table' },
        to: { id: 'f', port: 'in' },
        dragging: 'to',
        doc,
      })
    ).toEqual({
      allowed: false,
      reason: 'in on Filter does not take what table gives.',
    });
    // A sink takes a table.
    expect(
      STEP_TYPES.canConnect({
        from: { id: 'count', port: 'table' },
        to: { id: 'open', port: 'data' },
        dragging: 'to',
        doc,
      })
    ).toBe(true);
    // The join's rows back into the split would close a loop.
    doc.edges = doc.edges.filter(e => e.id !== 'e1');
    expect(
      STEP_TYPES.canConnect({
        from: { id: 'join', port: 'rows' },
        to: { id: 'paid', port: 'rows' },
        dragging: 'to',
        doc,
      })
    ).toEqual({ allowed: false, reason: 'That line would close a loop.' });
  });

  it('finds a source with no path by its own rule', () => {
    const doc = samplePipeline();
    for (const n of doc.nodes)
      if (n.id === 'customers') n.meta = { settings: { path: '' } };
    expect(runStepRules(doc, RULES)).toEqual([
      {
        rule: 'custom:pipeline/source-path',
        path: 'nodes[1]',
        code: 'no-path',
        message: 'Source reads from nowhere: give it a path.',
        step: 'customers',
      },
    ]);
  });
});

describe('deleting a step of the pipeline', () => {
  const COMMANDS = [
    { name: DELETE_AND_JOIN, run: deleteAndJoin, needs: ['delete' as const] },
  ];
  function deleted(doc: DiagramDoc, ids: string[]): DiagramDoc {
    const store = createDiagramStore({
      doc,
      canConnect: STEP_TYPES.canConnect,
    });
    store.select(ids);
    runCommand(store, COMMANDS, DELETE_AND_JOIN, {});
    return store.getState().doc;
  }

  it('joins across a filter', () => {
    const doc = samplePipeline();
    doc.nodes.push({ id: 'f', ...STEP_TYPES.newStep('filter') });
    doc.edges = doc.edges.map(e =>
      e.id === 'e1' ? { ...e, to: 'f', toPort: 'in' } : e
    );
    doc.edges.push({
      id: 'fe',
      from: 'f',
      fromPort: 'rows',
      to: 'paid',
      toPort: 'rows',
    });
    const after = deleted(doc, ['f']);
    expect(after.edges.find(e => e.id === 'e1')).toEqual({
      id: 'e1',
      from: 'orders',
      fromPort: 'rows',
      to: 'paid',
      toPort: 'rows',
    });
  });

  it('joins across an aggregate into a sink, and never a table into a rows in', () => {
    const into = deleted(samplePipeline(), ['count']);
    expect(into.edges.find(e => e.id === 'e4')).toEqual({
      id: 'e4',
      from: 'join',
      fromPort: 'rows',
      to: 'report',
      toPort: 'data',
    });
    // An aggregate's table that reached a filter, as a file may hold: with
    // the filter gone, the table is not joined into the split's rows.
    const doc = samplePipeline();
    doc.nodes.push({ id: 'f', ...STEP_TYPES.newStep('filter') });
    doc.edges = doc.edges.filter(e => e.id !== 'e1' && e.id !== 'e5');
    doc.edges.push(
      { id: 'tf', from: 'count', fromPort: 'table', to: 'f', toPort: 'in' },
      { id: 'fs', from: 'f', fromPort: 'rows', to: 'paid', toPort: 'rows' }
    );
    const kept = deleted(doc, ['f']);
    expect(kept.edges.some(e => e.id === 'tf')).toBe(false);
    expect(kept.edges.some(e => e.to === 'paid')).toBe(false);
  });
});
