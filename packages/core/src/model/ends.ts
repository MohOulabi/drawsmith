/* The fields of a line that belong to one of its ends. Everything that
   reads, swaps, drops or compares one end's fields reads them from here,
   so a field added to the format for both ends is one line in
   `END_FIELDS`. */

import type { DiagramEdge, Id, PortName } from './types';

/** The two ends of a line, `from` first. */
export const ENDS: readonly ['from', 'to'] = ['from', 'to'];

/** One end of a line. */
export type EndName = 'from' | 'to';

/** The names of the fields of a line that belong to one end, by what each
 *  says: what the end is on, the side or named port, the place along the
 *  side, the head and the end's own label. */
export interface EndFieldNames<E extends EndName> {
  id: E;
  port: `${E}Port`;
  at: `${E}At`;
  head: `${E}Head`;
  label: `${E}Label`;
}

/** The fields of each end of a line. */
export const END_FIELDS: {
  readonly from: EndFieldNames<'from'>;
  readonly to: EndFieldNames<'to'>;
} = {
  from: {
    id: 'from',
    port: 'fromPort',
    at: 'fromAt',
    head: 'fromHead',
    label: 'fromLabel',
  },
  to: {
    id: 'to',
    port: 'toPort',
    at: 'toAt',
    head: 'toHead',
    label: 'toLabel',
  },
};

/** Where one end of a line is, as written: what it is on, the side or
 *  named port, and the place along the side. */
export interface EdgeEndFields {
  id: Id;
  port?: PortName;
  at?: number;
}

/** Where end `which` of `edge` is, as written. */
export function endOf(edge: DiagramEdge, which: EndName): EdgeEndFields {
  const f = END_FIELDS[which];
  return { id: edge[f.id], port: edge[f.port], at: edge[f.at] };
}
