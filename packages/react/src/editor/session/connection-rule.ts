// Which connections a host allows. A host gives the session one function,
// asked about each connection the interface is about to offer or make:
// while an edge is dragged (the target under the pointer and every point
// the end may snap to, each at most once a frame), on the drop, for
// `connectSelected` and for an end moved to another node. Ops a host
// applies itself are never asked about: that is what a store's `rules`
// are for.

import type { DiagramDoc, DiagramEdge, Id } from '@drawsmith/core';

/** One end of a connection: a node, and the side or named port offered,
 *  or none for the node's body (routing then chooses). */
export interface ConnectionEnd {
  readonly id: Id;
  readonly port?: string | undefined;
}

/** A connection a host is asked about. */
export interface ConnectionQuestion {
  /** Where the edge leaves. */
  readonly from: ConnectionEnd;
  /** Where it arrives. */
  readonly to: ConnectionEnd;
  /** The end the person is choosing: `to` for a new edge (and for
   *  `connectSelected`), the end being moved when an edge is
   *  reconnected. */
  readonly dragging: 'from' | 'to';
  /** The edge whose end is being moved, when it is a reconnection. */
  readonly edge?: DiagramEdge | undefined;
  /** The document as it is now. */
  readonly doc: DiagramDoc;
}

/** A host's answer: true for yes; false, or `{ allowed: false, reason }`
 *  with a short reason to show, for no. */
export type ConnectionAnswer =
  | boolean
  | { readonly allowed: boolean; readonly reason?: string | undefined };

/** Decides whether a connection may be made; see `ConnectionQuestion`. */
export type ConnectionRule = (question: ConnectionQuestion) => ConnectionAnswer;

/** A connection refused at a drop or by `connectSelected`. */
export interface ConnectionRefusal {
  readonly from: ConnectionEnd;
  readonly to: ConnectionEnd;
  /** The host's reason, if it gave one. */
  readonly reason: string | undefined;
}

const WARNED = new WeakSet<ConnectionRule>();

/**
 * Asks `rule` about `question`: true for yes, else the reason (empty when
 * none was given). A rule that throws is taken as yes, with one warning on
 * the console for that rule.
 */
export function askRule(
  rule: ConnectionRule,
  question: ConnectionQuestion
): true | string {
  let answer: ConnectionAnswer;
  try {
    answer = rule(question);
  } catch (error) {
    if (!WARNED.has(rule)) {
      WARNED.add(rule);
      console.warn('drawsmith: a connection rule threw; taken as yes.', error);
    }
    return true;
  }
  if (answer === true || (typeof answer === 'object' && answer?.allowed))
    return true;
  return (typeof answer === 'object' && answer?.reason) || '';
}
