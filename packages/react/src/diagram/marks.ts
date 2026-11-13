// Marks: a host's own words on drawn elements, for live state such as a
// step that is running or a line that data is passing along. A mark reaches
// the page as `data-drawsmith-mark` on the element's drawn groups and on
// its content, and nowhere else: it is never part of the document, the
// scene, an export, the server's markup or `renderSvg`. Each element that
// draws a mark listens for its own id only, so changing marks at any rate
// renders those elements and nothing else, with no new layout and no new
// scene. No React here: the editing session holds a store too.

import type { Id } from '@drawsmith/core';

/** Marks by element id. A mark is one to eight words of letters, digits
 *  and hyphens, each at most 32 long, with one space between them, so a
 *  host's CSS can match a word with `[data-drawsmith-mark~="running"]`. */
export type Marks = Readonly<Record<Id, string>>;

/** Marks that change, held outside React; see `createMarks`. */
export interface MarkStore {
  /** The mark of one element, if it has one. */
  get(id: Id): string | undefined;
  /** Every mark, as one object that stays the same until a mark
   *  changes. */
  all(): Marks;
  /** Replaces every mark: elements missing from `marks` lose theirs. */
  set(marks: Marks): void;
  /** Changes some marks; null or undefined takes an element's away. */
  update(changes: Readonly<Record<Id, string | null | undefined>>): void;
  /** Calls `listener` when the mark of element `id` changes. */
  subscribe(id: Id, listener: () => void): () => void;
  /** Calls `listener` after any mark changes. */
  listen(listener: () => void): () => void;
}

/** The marks every consumer that can show them takes (`Diagram`,
 *  `createEditor`, `Canvas`, `EditorRoot` and the editors built on them),
 *  with one type everywhere. */
export interface MarkOptions {
  /** The host's own words on drawn elements, for live state (see
   *  `Marks`): each reaches the page as `data-drawsmith-mark` on the
   *  element's drawn groups and its content, and a renderer is told it as
   *  `state.mark`. Plain marks are given to the consumer's store whenever
   *  this object changes; a store from `createMarks`, changed with its
   *  `set` and `update`, is drawn from directly, rendering only the
   *  elements whose mark changed. Never drawn on a server, in the SVG
   *  string or in exports. */
  marks?: Marks | MarkStore | undefined;
}

const WORDS = /^[A-Za-z0-9-]{1,32}(?: [A-Za-z0-9-]{1,32}){0,7}$/;

/** Whether `value` may be a mark: see `Marks`. */
export function isMark(value: unknown): value is string {
  return typeof value === 'string' && WORDS.test(value);
}

/**
 * A store of marks, with `initial` in it. A value that is not a mark (see
 * `Marks`) is left out with one warning on the console, so nothing a host
 * passes reaches the page unchecked. Pass it to `Diagram` as `marks`, or
 * read the editing session's as `session.marks`.
 */
export function createMarks(initial?: Marks): MarkStore {
  const map = new Map<Id, string>();
  const byId = new Map<Id, Set<() => void>>();
  const every = new Set<() => void>();
  let all: Marks | null = null;
  let warned = false;

  const write = (id: Id, value: unknown, changed: Id[]): void => {
    let next: string | undefined;
    if (value != null) {
      if (isMark(value)) next = value;
      else if (!warned) {
        warned = true;
        console.warn(
          `drawsmith: the mark of "${id}" is left out: a mark is up to eight words of letters, digits and hyphens.`
        );
      }
    }
    if (map.get(id) === next) return;
    if (next === undefined) map.delete(id);
    else map.set(id, next);
    changed.push(id);
  };
  const tell = (changed: Id[]): void => {
    if (!changed.length) return;
    all = null;
    for (const id of changed) for (const l of [...(byId.get(id) ?? [])]) l();
    for (const l of [...every]) l();
  };
  const update: MarkStore['update'] = changes => {
    const changed: Id[] = [];
    for (const id of Object.keys(changes)) write(id, changes[id], changed);
    tell(changed);
  };
  if (initial) update(initial);
  return {
    get: id => map.get(id),
    all: () => {
      all ??= Object.freeze(Object.fromEntries(map));
      return all;
    },
    set(marks) {
      const changed: Id[] = [];
      for (const id of [...map.keys()])
        if (!Object.hasOwn(marks, id)) write(id, undefined, changed);
      for (const id of Object.keys(marks)) write(id, marks[id], changed);
      tell(changed);
    },
    update,
    subscribe(id, listener) {
      const set = byId.get(id) ?? new Set();
      byId.set(id, set);
      set.add(listener);
      return () => {
        set.delete(listener);
        if (!set.size) byId.delete(id);
      };
    },
    listen(listener) {
      every.add(listener);
      return () => every.delete(listener);
    },
  };
}

/** Whether `value` is a store rather than plain marks. */
export function isMarkStore(value: Marks | MarkStore): value is MarkStore {
  return typeof (value as MarkStore).subscribe === 'function';
}
