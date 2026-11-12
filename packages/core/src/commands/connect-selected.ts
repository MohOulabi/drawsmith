/* Connecting two selected nodes, the way to draw an edge without a
   pointer: select the start, then the end, and run it. */

import type { EdgeContent } from '../ops/types';
import { connect } from './elements';
import { lookup } from './model';
import type { Command, CommandResult } from './types';

const NOTHING: CommandResult = { ops: [] };

/** Arguments of `connectSelected`. */
export interface ConnectSelectedArgs {
  /** The edge's other fields (label, ports, style). */
  edge?: Omit<EdgeContent, 'from' | 'to'>;
}

/**
 * Draws an edge from the first selected node to the second, in the order
 * they were selected, and selects it, as `connect` does. Nothing happens
 * unless exactly two nodes, and nothing else, are selected.
 */
export const connectSelected: Command<ConnectSelectedArgs> = (ctx, args) => {
  const [from, to] = ctx.selection;
  if (ctx.selection.length !== 2 || from === undefined || to === undefined)
    return NOTHING;
  if (
    lookup(ctx.doc, from)?.kind !== 'node' ||
    lookup(ctx.doc, to)?.kind !== 'node'
  )
    return NOTHING;
  return connect(ctx, args.edge ? { from, to, edge: args.edge } : { from, to });
};
