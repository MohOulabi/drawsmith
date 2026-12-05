/* The room the layered layout leaves between nodes, by diagram kind: the
   ELK options are written from it, and the command that adds a connected
   node beside another keeps the same room, so a flow built by hand is
   spaced as a laid-out one. */

import type { DiagramKind, KindName } from '../model/types';

/** The room between two nodes, in canvas units. */
export interface LayerSpacing {
  /** Between two nodes of one rank, across the flow. */
  readonly node: number;
  /** Between two ranks, along the flow. */
  readonly rank: number;
}

/** The room in a diagram of no particular kind. */
export const BASE_SPACING: LayerSpacing = { node: 40, rank: 56 };

/** The kinds spaced otherwise, by what they set. */
export const KIND_SPACING: Partial<Record<DiagramKind, Partial<LayerSpacing>>> =
  {
    class: { node: 48, rank: 64 },
    er: { node: 44, rank: 72 },
    state: { rank: 48 },
    network: { node: 36, rank: 64 },
    org: { node: 28, rank: 48 },
  };

/** The room the layered layout leaves in a diagram of `kind`: a host's
 *  kind is spaced as a diagram of no particular kind is. */
export function layerSpacing(kind: KindName | undefined): LayerSpacing {
  return {
    ...BASE_SPACING,
    ...(kind ? KIND_SPACING[kind as DiagramKind] : undefined),
  };
}
