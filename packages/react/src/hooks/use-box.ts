/* Where the canvas drew an element: its box from the session's geometry
   (a turned node's bounds for `useBox`, the box before turning for the
   commands that `useBoxes` feeds),
   read again only when that box changes. The session tells its listeners
   of every change, a hover included, so these hooks compare the boxes
   they read and keep the value they gave while the boxes are the same. */

import type { Geometry, Id, Rect } from '@drawsmith/core';
import {
  type Flips,
  flipFields,
  type Rotated,
  rotatedBounds,
  sameFlips,
} from '@drawsmith/core/svg';
import { useRef, useSyncExternalStore } from 'react';
import { useSessionOf } from './use-editor';

/** The boxes of a geometry by id, made once for each geometry. */
const INDEXES = new WeakMap<Geometry, Map<Id, Rect>>();

function indexOf(geometry: Geometry): Map<Id, Rect> {
  let index = INDEXES.get(geometry);
  if (!index) {
    index = new Map();
    for (const b of geometry.groups) index.set(b.id, b);
    for (const b of geometry.nodes) index.set(b.id, b);
    INDEXES.set(geometry, index);
  }
  return index;
}

function sameBox(
  a: (Rotated & Flips) | null,
  b: (Rotated & Flips) | null
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.x === b.x &&
    a.y === b.y &&
    a.w === b.w &&
    a.h === b.h &&
    (a.angle ?? 0) === (b.angle ?? 0) &&
    sameFlips(a, b)
  );
}

function plain(b: Rect): Rect {
  return { x: b.x, y: b.y, w: b.w, h: b.h };
}

/** `b` with its angle and flips, when it has them, for the commands that
 *  read them beside the box. */
function withAngle(b: Rotated & Flips): Rotated & Flips {
  return {
    ...plain(b),
    ...(b.angle ? { angle: b.angle } : {}),
    ...flipFields(b),
  };
}

const NO_SUBSCRIBE = (): (() => void) => () => {};

/** `get()`, read again whenever the session says something changed. */
function useSessionValue<T>(
  subscribe: (fn: () => void) => () => void,
  get: () => T
): T {
  return useSyncExternalStore(subscribe, get, get);
}

/**
 * Where the canvas under this `EditorRoot` drew the node or frame `id`, in
 * canvas units, or null when it is not drawn (an edge, a hidden element,
 * a group with no frame, or no canvas yet): for a turned node the bounds
 * of its turned box, the box it is drawn in on the page. Re-renders only
 * when that box changes: not on hover, a selection or a change elsewhere.
 */
export function useBox(id: Id | null): Rect | null {
  const editor = useSessionOf('useBox');
  const last = useRef<Rect | null>(null);
  return useSessionValue(editor?.subscribe ?? NO_SUBSCRIBE, () => {
    const g = editor?.getGeometry();
    const box = g && id !== null ? (indexOf(g).get(id) ?? null) : null;
    const found = box && rotatedBounds(box);
    if (sameBox(found, last.current)) return last.current;
    last.current = found ? plain(found) : null;
    return last.current;
  });
}

const NO_BOXES: Readonly<Record<Id, Rect>> = Object.freeze({});

/**
 * The boxes of several nodes and frames as the canvas drew them, by id,
 * for commands that line things up (`align`, `distribute`); ids not drawn
 * are left out. A turned or mirrored node's is its box before turning,
 * with its `angle` and flips, as the commands read them. The same object while every one of them stays where it
 * is, so it re-renders only when one of them moves or changes size.
 */
export function useBoxes(ids: readonly Id[]): Readonly<Record<Id, Rect>> {
  const editor = useSessionOf('useBoxes');
  const last = useRef<Readonly<Record<Id, Rect>>>(NO_BOXES);
  return useSessionValue(editor?.subscribe ?? NO_SUBSCRIBE, () => {
    const g = editor?.getGeometry();
    const index = g ? indexOf(g) : null;
    const was = last.current;
    let same = true;
    const next: Record<Id, Rect> = {};
    let count = 0;
    for (const id of new Set(ids)) {
      const b = index?.get(id);
      if (!b) continue;
      count++;
      const before = was[id] ?? null;
      if (same && !sameBox(b, before)) same = false;
      next[id] = before && sameBox(b, before) ? before : withAngle(b);
    }
    if (same && count === Object.keys(was).length) return was;
    last.current = count === 0 ? NO_BOXES : next;
    return last.current;
  });
}
