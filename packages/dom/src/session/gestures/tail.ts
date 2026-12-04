// Dragging a lifeline's tail longer or shorter by the handle at its end:
// the one selected lifeline of a sequence diagram shows a square there,
// and a drag up or down runs `resize` with the tail's length once a frame
// inside one live edit, so the whole drag is one undo step that Escape
// takes back. The tail stops at the last thing on its lifeline
// (`sequenceSnap`), where a short bar across it and the words "Stops at"
// with that message's words show why; above it the words beside the
// handle give the length. With the grid shown the tail's end takes the nearest grid
// line, which Cmd (Ctrl elsewhere) turns off, as in every gesture. A
// locked lifeline takes the press and changes nothing, which is said at
// the drop.

import type { DiagramDoc, Id, Point, Rect } from '@drawsmith/core';
import {
  editorGrid,
  lookup,
  resize,
  type SequenceDrawn,
  type SequenceStop,
  sequenceOf,
  sequenceSnap,
} from '@drawsmith/core/edit';
import { lockedBy } from '@drawsmith/core/svg';
import type { GestureOverlay, ResizeHandle } from '../overlay';
import type { Picture } from '../picture';
import { alone, HANDLE_HIT } from './handles';
import type { GestureFactory, LiveEdit } from './types';

/** How far the bar that marks a stop reaches each side of the tail, in
 *  screen pixels. */
const STOP_REACH = 10;

/** The lifeline whose tail the handle drags: its header's box and the
 *  tail's length as drawn. */
interface Tail {
  id: Id;
  head: Rect;
  length: number;
  locked: boolean;
}

/** The one selected lifeline of a sequence diagram, as drawn. */
export function tailOf(
  picture: Picture | null,
  doc: DiagramDoc,
  selection: readonly Id[]
): Tail | null {
  if (!picture) return null;
  const id = alone(doc, selection);
  if (id === null) return null;
  const found = lookup(doc, id);
  if (found?.kind !== 'node' || found.el.shape !== 'lifeline') return null;
  if (!sequenceOf(doc, id)) return null;
  const b = picture.node(id);
  if (!b) return null;
  return {
    id,
    head: { x: b.x, y: b.y, w: b.w, h: b.h },
    length: b.stem ?? 0,
    locked: lockedBy(doc, id) !== undefined,
  };
}

/** What is drawn on lifeline `id`, as `sequenceSnap` reads it: its header,
 *  the bars on it and the lines of its messages. */
export function drawnOn(
  picture: Picture,
  doc: DiagramDoc,
  id: Id
): SequenceDrawn {
  const boxes: Record<Id, Rect> = {};
  const lines: Record<Id, readonly Point[]> = {};
  for (const n of doc.nodes) {
    if (n.id !== id && n.lifeline !== id) continue;
    const b = picture.node(n.id);
    if (b) boxes[n.id] = { x: b.x, y: b.y, w: b.w, h: b.h };
  }
  for (const e of doc.edges) {
    if (e.from !== id && e.to !== id) continue;
    const p = picture.edge(e.id);
    if (p) lines[e.id] = p.points;
  }
  return { boxes, lines };
}

/** The words of element `id`: its name, else its label, on one line. */
export function partWords(doc: DiagramDoc, id: Id): string {
  const el = lookup(doc, id)?.el as { name?: string; label?: string };
  return String(el?.name ?? el?.label ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

interface Run {
  tail: Tail;
  drawn: SequenceDrawn;
  /** Where the press went down, and where the pointer is now. */
  origin: Point;
  last: Point;
  edit: LiveEdit | null;
  /** The length last applied, and the stop it is held at. */
  length: number;
  stop: SequenceStop | null;
  pending: boolean;
}

export const createTailDrag: GestureFactory = ctx => {
  let run: Run | null = null;
  /** Cmd (Ctrl) held: no grid. */
  let mod = false;

  function target(): Tail | null {
    if (!ctx.allows('resize')) return null;
    const st = ctx.store.getState();
    return tailOf(ctx.picture(), st.doc, st.selection);
  }

  /** The handle at the end of `t`'s tail. */
  function handle(t: Tail, length = t.length): ResizeHandle {
    return {
      handle: 'tail',
      x: t.head.x + t.head.w / 2,
      y: t.head.y + t.head.h + length,
    };
  }

  /** The length for the pointer at `p`, and the stop it meets. */
  function lengthAt(r: Run, p: Point): void {
    const top = r.tail.head.y + r.tail.head.h;
    let length = r.tail.length + p.y - r.origin.y;
    const grid = editorGrid(ctx.store.getState().doc);
    if (!mod && grid.style !== 'none' && grid.size > 0)
      length = Math.round((top + length) / grid.size) * grid.size - top;
    const doc = ctx.store.getState().doc;
    const snapped = sequenceSnap(
      doc,
      { kind: 'tail', id: r.tail.id, length },
      r.drawn
    );
    r.stop = snapped.stop;
    if (snapped.length === r.length || r.tail.locked) return;
    r.length = snapped.length;
    if (!r.edit) r.edit = ctx.edit();
    r.edit?.run(resize, { id: r.tail.id, stem: r.length });
  }

  return {
    hit(at) {
      const t = target();
      if (!t || run) return null;
      const h = handle(t);
      const reach = HANDLE_HIT / 2 / ctx.view.zoom();
      return Math.abs(at.x - h.x) <= reach && Math.abs(at.y - h.y) <= reach
        ? { kind: 'tail', id: t.id }
        : null;
    },
    press(input) {
      const t = input.target;
      if (input.tool !== 'select' || t.kind !== 'tail') return false;
      const now = target();
      const picture = ctx.picture();
      if (!now || now.id !== t.id || !picture) return false;
      run = {
        tail: now,
        drawn: drawnOn(picture, ctx.store.getState().doc, now.id),
        origin: input.at,
        last: input.at,
        edit: null,
        length: now.length,
        stop: null,
        pending: false,
      };
      mod = input.mod;
      return true;
    },
    move(input) {
      const r = run;
      if (!r) return;
      mod = input.mod;
      r.last = input.at;
      r.pending = true;
      ctx.schedule();
    },
    frame() {
      const r = run;
      if (!r?.pending) return;
      r.pending = false;
      lengthAt(r, r.last);
      ctx.changed();
    },
    end(_input, moved) {
      const r = run;
      run = null;
      if (!r) return;
      if (r.pending) lengthAt(r, r.last);
      ctx.changed();
      if (r.tail.locked) {
        if (moved) ctx.announce(ctx.labels().sequenceLocked);
        return;
      }
      if (!r.edit) return;
      r.edit.commit();
      const words = ctx.labels().hints;
      ctx.announce(
        r.stop
          ? words.stopsAt(partWords(ctx.store.getState().doc, r.stop.at))
          : words.tail(r.length)
      );
    },
    cancel() {
      const r = run;
      run = null;
      r?.edit?.cancel();
      ctx.changed();
    },
    key(e, down) {
      const r = run;
      if (!r || (e.key !== 'Meta' && e.key !== 'Control')) return false;
      e.preventDefault();
      mod = down;
      r.pending = true;
      ctx.schedule();
      return true;
    },
    overlay(): GestureOverlay | null {
      const r = run;
      const t = r?.tail ?? target();
      if (!t) return null;
      const length = r ? r.length : t.length;
      const out: GestureOverlay = { handles: [handle(t, length)] };
      if (!r || r.last === r.origin) return out;
      const x = t.head.x + t.head.w / 2;
      const reach = STOP_REACH / ctx.view.zoom();
      const words = ctx.labels().hints;
      const doc = ctx.store.getState().doc;
      const stop = r.stop;
      return {
        ...out,
        stop: stop
          ? {
              from: { x: x - reach, y: stop.y },
              to: { x: x + reach, y: stop.y },
            }
          : null,
        // Beside the handle, which a stop holds while the pointer goes on.
        hint: {
          x,
          y: t.head.y + t.head.h + length,
          text: stop
            ? words.stopsAt(partWords(doc, stop.at))
            : words.tail(length),
          back: null,
        },
        dragging: true,
      };
    },
    cursor(t) {
      return run || t?.kind === 'tail' ? 'ns-resize' : null;
    },
  };
};
