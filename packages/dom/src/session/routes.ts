// The pictures a session has shown, by the document they showed, so that
// undoing an edit, redoing it or a host setting the document back to an
// earlier state draws the routes that state had, point for point, and not
// a fresh routing of them. A route is part of the picture.

import type { DiagramDoc, Geometry } from '@drawsmith/core';

/** A picture shown: the document and where everything was drawn. */
export interface Shown {
  doc: DiagramDoc;
  geometry: Geometry;
}

/** Pictures remembered, newest last. */
export interface RouteMemory {
  /** Remembers the picture of `doc` as it is now; the newest picture of
   *  a document is the one recalled. */
  remember(doc: DiagramDoc, geometry: Geometry): void;
  /** The picture last shown of a document equal to `doc`, if any. */
  recall(doc: DiagramDoc): Shown | undefined;
  /** Forgets everything, as after a load. */
  clear(): void;
}

/** As many pictures as a store keeps undo steps by default. */
const KEEP = 100;

/** A document written with its keys sorted, so two documents with the same
 *  content give the same text whatever order their fields were set in. */
function keyOf(value: unknown): string {
  if (value === null || typeof value !== 'object')
    return value === undefined ? 'null' : JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(keyOf).join(',')}]`;
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec)
    .filter(k => rec[k] !== undefined)
    .sort();
  return `{${keys.map(k => `${JSON.stringify(k)}:${keyOf(rec[k])}`).join(',')}}`;
}

interface Entry extends Shown {
  /** Made when first needed. */
  key?: string;
}

/** A memory of the pictures a session shows. Keys are made only when a
 *  document is looked up, and only for pictures of the same size. */
export function createRouteMemory(): RouteMemory {
  let entries: Entry[] = [];
  const key = (e: Entry): string => {
    e.key ??= keyOf(e.doc);
    return e.key;
  };
  const sized = (a: DiagramDoc, b: DiagramDoc) =>
    a.nodes.length === b.nodes.length &&
    a.edges.length === b.edges.length &&
    (a.groups?.length ?? 0) === (b.groups?.length ?? 0);
  return {
    remember(doc, now) {
      // A picture changes its lists in place; what is kept must not.
      const geometry: Geometry = {
        nodes: now.nodes.slice(),
        groups: now.groups.slice(),
        edges: now.edges.slice(),
        bounds: now.bounds,
      };
      const last = entries.at(-1);
      if (last?.doc === doc) {
        last.geometry = geometry;
        return;
      }
      entries.push({ doc, geometry });
      if (entries.length > KEEP) entries = entries.slice(-KEEP);
    },
    recall(doc) {
      let k: string | undefined;
      for (let i = entries.length - 1; i >= 0; i--) {
        const e = entries[i] as Entry;
        if (e.doc === doc) return e;
        if (!sized(e.doc, doc)) continue;
        k ??= keyOf(doc);
        if (key(e) === k) return e;
      }
      return undefined;
    },
    clear() {
      entries = [];
    },
  };
}
