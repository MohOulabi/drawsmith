// A data pipeline drawn as steps: a source reads rows, a filter keeps some,
// a split sends rows two ways, a join waits for both of its sides, an
// aggregate counts rows into a table, and a sink takes rows or a table.
// Lines carry a type, `rows` or `table`, and an in takes only what it
// accepts, so a table can never be drawn into a filter. The flow runs top
// to bottom and may not loop. Plain code with no page: the same types
// check and run a pipeline in a test, in Node and on a server.

import type { DiagramDoc, DiagramEdge, DiagramNode } from '@drawsmith/core';
import {
  defineSteps,
  hasStart,
  type StepRule,
  type StepSettings,
  type StepTypes,
} from '@drawsmith/workflow';
import { type StepHandlers, whenAll } from '@drawsmith/workflow/run';

/** One row of data. */
export type Row = Readonly<Record<string, string | number>>;

const PIPELINE_STEP_TYPES = {
  source: {
    outs: [{ name: 'rows', type: 'rows' }],
    settings: { path: '' },
  },
  filter: {
    ins: [{ name: 'in', accepts: 'rows', maxEdges: 1 }],
    outs: [{ name: 'rows', type: 'rows' }],
    settings: { field: '', equals: '' },
  },
  split: {
    ins: [{ name: 'rows', accepts: 'rows', maxEdges: 1 }],
    outs: [
      { name: 'matched', type: 'rows' },
      { name: 'rest', type: 'rows' },
    ],
    settings: { field: '', equals: '' },
  },
  join: {
    // A port may not be named after a side, so a join's two sides are
    // `leftRows` and `rightRows`, and their words say left and right.
    ins: [
      { name: 'leftRows', accepts: 'rows', maxEdges: 1, required: true },
      { name: 'rightRows', accepts: 'rows', maxEdges: 1, required: true },
    ],
    outs: [{ name: 'rows', type: 'rows' }],
    settings: { on: '' },
  },
  aggregate: {
    ins: [{ name: 'rows', accepts: 'rows', maxEdges: 1 }],
    outs: [{ name: 'table', type: 'table' }],
    settings: { by: '' },
  },
  sink: {
    ins: [{ name: 'data', accepts: ['rows', 'table'] }],
    settings: { name: 'out' },
  },
} as const;

/** The pipeline's types. */
export type PipelineStepTypes = StepTypes<typeof PIPELINE_STEP_TYPES>;

/** The types, top to bottom, with no loops, in plain rectangles. */
export const STEP_TYPES: PipelineStepTypes = defineSteps(PIPELINE_STEP_TYPES, {
  direction: 'TB',
  loops: 'none',
  labels: {
    stepTypes: {
      source: 'Source',
      filter: 'Filter',
      split: 'Split',
      join: 'Join',
      aggregate: 'Aggregate',
      sink: 'Sink',
    },
    ports: { leftRows: 'left', rightRows: 'right' },
  },
});

/** The pipeline's own rule: every source reads from somewhere. */
export const SOURCE_PATH: StepRule = {
  name: 'custom:pipeline/source-path',
  check(doc) {
    return doc.nodes.flatMap((node, i) =>
      STEP_TYPES.typeOf(node) === 'source' &&
      String(STEP_TYPES.settingsOf(node).path ?? '').trim() === ''
        ? [
            {
              path: `nodes[${i}]`,
              code: 'no-path',
              message: `${node.label || node.id} reads from nowhere: give it a path.`,
              step: node.id,
            },
          ]
        : []
    );
  },
};

/** Every rule a pipeline meets before it runs. */
export const RULES: readonly StepRule[] = [
  ...STEP_TYPES.pack.rules,
  hasStart(STEP_TYPES),
  SOURCE_PATH,
];

/** The rows of a table: a count for each value of a field. */
export interface Table {
  readonly by: string;
  readonly counts: Readonly<Record<string, number>>;
}

/**
 * The pipeline's handlers over `data`, rows by path. What reaches a sink
 * is given to `out` with the sink's name.
 */
export function pipelineHandlers(
  data: Readonly<Record<string, readonly Row[]>>,
  out: (name: string, value: readonly Row[] | Table) => void
): StepHandlers<typeof PIPELINE_STEP_TYPES> {
  const rowsOf = (value: unknown): readonly Row[] =>
    Array.isArray(value) ? (value as Row[]) : [];
  const matches = (row: Row, field: unknown, equals: unknown) =>
    String(row[String(field)] ?? '') === String(equals);
  return {
    source: ({ settings }) => {
      const rows = data[String(settings.path)];
      if (!rows) throw new Error(`no data at ${String(settings.path)}`);
      return { rows };
    },
    filter: ({ values, settings }) => ({
      rows: rowsOf(values.in).filter(r =>
        matches(r, settings.field, settings.equals)
      ),
    }),
    // A split sends rows only along a way that has some, so a join after
    // an empty way waits, and the run ends with it held.
    split: ({ values, settings }) => {
      const rows = rowsOf(values.rows);
      const yes = (r: Row) => matches(r, settings.field, settings.equals);
      const matched = rows.filter(yes);
      const rest = rows.filter(r => !yes(r));
      return {
        ...(matched.length ? { matched } : {}),
        ...(rest.length ? { rest } : {}),
      };
    },
    join: whenAll(({ values, settings }) => {
      const on = String(settings.on);
      const right = rowsOf(values.rightRows);
      return {
        rows: rowsOf(values.leftRows).flatMap(l =>
          right.filter(r => r[on] === l[on]).map(r => ({ ...r, ...l }))
        ),
      };
    }),
    aggregate: ({ values, settings }) => {
      const by = String(settings.by);
      const counts: Record<string, number> = {};
      for (const row of rowsOf(values.rows)) {
        const key = String(row[by] ?? '');
        counts[key] = (counts[key] ?? 0) + 1;
      }
      return { table: { by, counts } };
    },
    sink: ({ values, settings }) => {
      out(String(settings.name), values.data as readonly Row[] | Table);
    },
  };
}

/** Example data: orders, and the customers who placed them. */
export const DATA: Readonly<Record<string, readonly Row[]>> = {
  'orders.csv': [
    { order: 1, customer: 'c1', status: 'paid', country: 'SA' },
    { order: 2, customer: 'c2', status: 'open', country: 'AE' },
    { order: 3, customer: 'c1', status: 'paid', country: 'SA' },
    { order: 4, customer: 'c3', status: 'paid', country: 'EG' },
  ],
  'customers.csv': [
    { customer: 'c1', name: 'Huda' },
    { customer: 'c2', name: 'Omar' },
    { customer: 'c3', name: 'Lina' },
  ],
};

function step(
  id: string,
  stepType: keyof typeof PIPELINE_STEP_TYPES,
  x: number,
  y: number,
  settings: StepSettings
): DiagramNode {
  return { id, ...STEP_TYPES.newStep(stepType, { x, y, meta: { settings } }) };
}

function line(
  id: string,
  from: string,
  fromPort: string,
  to: string,
  toPort: string
): DiagramEdge {
  return { id, from, fromPort, to, toPort };
}

/**
 * Paid orders joined to their customers, counted by country, with the
 * open orders sent to a sink of their own:
 *
 *   orders -> split (paid?) -> matched -> join (left)  -> aggregate -> by country
 *                           -> rest    -> open orders
 *   customers --------------------------> join (right)
 */
export function samplePipeline(): DiagramDoc {
  return {
    version: 1,
    kind: 'flowchart',
    direction: 'TB',
    nodes: [
      step('orders', 'source', 0, 0, { path: 'orders.csv' }),
      step('customers', 'source', 320, 0, { path: 'customers.csv' }),
      step('paid', 'split', 0, 140, { field: 'status', equals: 'paid' }),
      step('join', 'join', 160, 280, { on: 'customer' }),
      step('count', 'aggregate', 160, 420, { by: 'country' }),
      step('report', 'sink', 160, 560, { name: 'by country' }),
      step('open', 'sink', -160, 280, { name: 'open orders' }),
    ],
    edges: [
      line('e1', 'orders', 'rows', 'paid', 'rows'),
      line('e2', 'paid', 'matched', 'join', 'leftRows'),
      line('e3', 'customers', 'rows', 'join', 'rightRows'),
      line('e4', 'join', 'rows', 'count', 'rows'),
      line('e5', 'count', 'table', 'report', 'data'),
      line('e6', 'paid', 'rest', 'open', 'data'),
    ],
  };
}
