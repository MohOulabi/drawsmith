// A connection the store's `canConnect` refused, as the session keeps it
// for a host to show: at a drop, or for a command such as
// `connectSelected`. Ops a host applies itself are never asked about;
// `rules` are what checks a document as it is.

import type { ConnectionEnd } from '@drawsmith/core/edit';

/** A connection refused at a drop or by a command. */
export interface ConnectionRefusal {
  readonly from: ConnectionEnd;
  readonly to: ConnectionEnd;
  /** The host's reason, if it gave one. */
  readonly reason: string | undefined;
}
