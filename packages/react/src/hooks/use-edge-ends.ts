/* The ends of the one selected line, as a panel shows them: for each end
   the side or port it is set to, its place along that side, and how it is
   held, with setters that run `reconnect` (one undo step each); and how
   many bends a person set, which `clearWaypoints` gives back. The
   inspector's rows are built on this, so a host's own panel can offer the
   same. */

import {
  type DiagramDoc,
  type DiagramEdge,
  type Id,
  nodeAnchors,
  type PortName,
  shapeRegistry,
} from '@drawsmith/core';
import { editingOf, lockedBy } from '@drawsmith/core/document';
import {
  abilitiesOf,
  isSide,
  lookup,
  type RunOptions,
  reconnect,
} from '@drawsmith/core/edit';
import { busesOf } from '@drawsmith/core/routing/edit';
import { type EndSetting, endFields, endSetting } from '@drawsmith/dom/edit';
import { useMemo } from 'react';
import { useRootContext, useStoreSelector } from './context';

/** One end of the selected line, as `useEdgeEnds` gives it. */
export interface EdgeEndValue {
  /** The node or group the end is on. */
  readonly target: Id;
  /** Whether it is on a node, whose sides and ports it can be set to; an
   *  end on a group or a frame has none, and neither has a message's,
   *  which always ends on its lifeline's stem. */
  readonly sided: boolean;
  /** The side or port it is set to; null when the router picks. */
  readonly port: PortName | null;
  /** Its place along that side, from 0 to 1; null at the middle of the
   *  side, shared with the other ends there. */
  readonly at: number | null;
  /** How the end is held. */
  readonly setting: EndSetting;
  /** The ports the node's shape names, beside its four sides. */
  readonly ports: readonly string[];
  /** How many other lines this end runs in with now, as one line with
   *  one mark: like ends written on the same point of the node. Zero when
   *  it is alone or does not merge. */
  readonly mergedWith: number;
}

/** What `useEdgeEnds` returns. */
export interface EdgeEndsValue {
  /** The one selected line, else null (and the rest says nothing). */
  readonly id: Id | null;
  /** Each end of the line, or null where the diagram sets no end
   *  (`editingOf(doc, id).ends` false: a mind map draws its branches its own
   *  way), so a panel shows nothing for them. */
  readonly from: EdgeEndValue | null;
  readonly to: EdgeEndValue | null;
  /** How many bends a person set on the line; the `clearWaypoints`
   *  command gives them back. */
  readonly bends: number;
  /** Whether the ends can be changed now: the line is not locked and the
   *  store's policy lets a person connect. */
  readonly enabled: boolean;
  /** Sets the side or port of an end, or with null gives it back to the
   *  router; the place along the side goes either way. */
  setPort(
    end: 'from' | 'to',
    port: PortName | null,
    options?: RunOptions
  ): void;
  /** Sets the place of an end along its side, from 0 to 1, or with null
   *  gives it back (the middle of the side). Does nothing for an end on
   *  no side. */
  setPlace(end: 'from' | 'to', at: number | null, options?: RunOptions): void;
  /** Gives both ends back to the router, as one undo step. */
  giveBack(options?: RunOptions): void;
}

const NONE: readonly [number, number] = [0, 0];

interface Slice {
  edge: DiagramEdge | null;
  doc: DiagramDoc;
  locked: boolean;
  connect: boolean;
  /** Whether the diagram draws a line's ends as the document says. */
  ends: boolean;
  /** How many other lines each end runs in with. */
  merged: readonly [number, number];
}

/** How many other lines each end of `edge` runs in with in `doc`. */
function mergedOf(
  doc: DiagramDoc,
  edge: DiagramEdge,
  shapes: ReturnType<typeof shapeRegistry>
): [number, number] {
  const buses = busesOf(doc, shapes);
  const own = buses.get(edge.id);
  const count = (bus: string | undefined): number => {
    if (bus === undefined) return 0;
    let n = -1;
    for (const b of buses.values()) n += +(b.from === bus) + +(b.to === bus);
    return n;
  };
  return [count(own?.from), count(own?.to)];
}

function endOf(
  doc: DiagramDoc,
  edge: DiagramEdge,
  end: 'from' | 'to',
  shapes: ReturnType<typeof shapeRegistry>,
  mergedWith: number
): EdgeEndValue {
  const target = end === 'from' ? edge.from : edge.to;
  const found = lookup(doc, target);
  const { port, at } = endFields(edge, end);
  const sided = found?.kind === 'node' && edge.variant !== 'message';
  const ports = sided
    ? nodeAnchors(shapes, found.el)
        .map(a => a.name)
        .filter(n => !isSide(n))
    : [];
  return {
    target,
    sided,
    port: port ?? null,
    at: port !== undefined && isSide(port) ? (at ?? null) : null,
    setting: endSetting(edge, end),
    ports,
    mergedWith,
  };
}

/**
 * The ends and bends of the one selected line, with setters. Re-renders
 * when that line, its end nodes, how many lines it merges with or the
 * policy change. Each setter is one
 * `reconnect` (`giveBack` two in one undo step); give `options` from
 * `useUndoStep` to join a run of changes into one step.
 */
export function useEdgeEnds(): EdgeEndsValue {
  const root = useRootContext('useEdgeEnds');
  const { store } = root;
  const shapes = root.shapes ?? shapeRegistry();
  const slice = useStoreSelector(
    store,
    (s): Slice => {
      const one = s.selection.length === 1 ? s.selection[0] : undefined;
      const found = one !== undefined ? lookup(s.doc, one) : undefined;
      const edge = found?.kind === 'edge' ? found.el : null;
      return {
        edge,
        doc: s.doc,
        locked: edge !== null && lockedBy(s.doc, edge.id) !== undefined,
        connect: abilitiesOf(s.policy).connect,
        ends: edge !== null && editingOf(s.doc, edge.id, s).ends,
        merged: edge ? mergedOf(s.doc, edge, shapes) : NONE,
      };
    },
    [shapes],
    (a, b) =>
      a.edge === b.edge &&
      a.locked === b.locked &&
      a.connect === b.connect &&
      a.ends === b.ends &&
      a.merged[0] === b.merged[0] &&
      a.merged[1] === b.merged[1] &&
      (a.edge === null ||
        (lookup(a.doc, a.edge.from)?.el === lookup(b.doc, a.edge.from)?.el &&
          lookup(a.doc, a.edge.to)?.el === lookup(b.doc, a.edge.to)?.el))
  );
  return useMemo((): EdgeEndsValue => {
    const { edge, doc } = slice;
    const run = (
      end: 'from' | 'to',
      port: PortName | null,
      at: number | null,
      options?: RunOptions
    ): void => {
      if (!edge) return;
      store.run(
        reconnect,
        {
          id: edge.id,
          end,
          target: end === 'from' ? edge.from : edge.to,
          ...(port !== null ? { port } : {}),
          ...(at !== null ? { at } : {}),
        },
        options
      );
    };
    const fields = (end: 'from' | 'to') =>
      edge ? endFields(edge, end) : { port: undefined, at: undefined };
    return {
      id: edge?.id ?? null,
      from:
        edge && slice.ends
          ? endOf(doc, edge, 'from', shapes, slice.merged[0])
          : null,
      to:
        edge && slice.ends
          ? endOf(doc, edge, 'to', shapes, slice.merged[1])
          : null,
      bends: edge?.waypoints?.length ?? 0,
      enabled: edge !== null && !slice.locked && slice.connect,
      setPort(end, port, options) {
        run(end, port, null, options);
      },
      setPlace(end, at, options) {
        const { port } = fields(end);
        if (port === undefined || !isSide(port)) return;
        run(
          end,
          port,
          at === null ? null : Math.min(1, Math.max(0, at)),
          options
        );
      },
      giveBack(options) {
        if (!edge) return;
        store.transact(() => {
          run('from', null, null, options);
          run('to', null, null, options);
        });
      },
    };
  }, [slice, store, shapes]);
}
