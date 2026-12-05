// The handles a diagram kind shows by its things (`Kind.handles`), worked
// out for what is selected and what the pointer is over. A kind answers
// with data: this turns each answer into a mark the overlay draws, at the
// place the kind gave, with the kind's word for it, and keeps what the
// handle does beside it for the gesture that takes its press.

import type { Id, KindContext, KindHandle, Rect } from '@drawsmith/core';
import { type Ability, lookup } from '@drawsmith/core/edit';
import type { GestureContext } from './gestures/types';
import { type KindPlace, kindContext, kindPlaceOf } from './kind-landing';
import type { KindHandleMark } from './overlay';

/** One handle shown: its mark, what the kind said of it, and the unit
 *  its thing lies in. */
export interface ShownHandle {
  readonly mark: KindHandleMark;
  readonly handle: KindHandle;
  readonly place: KindPlace;
}

/** More selected things than this show no handles: a handle is for the
 *  few things a person is working on. */
const MOST_THINGS = 24;

const NONE: readonly ShownHandle[] = [];

/** The box round the points of a line. */
function round(points: readonly { x: number; y: number }[]): Rect {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Kinds already told of a handle with no word to say, by the key that
 *  lacks it, so each is told once. */
const TOLD = new Set<string>();

function finite(p: unknown): p is { x: number; y: number } {
  const q = p as { x?: unknown; y?: unknown } | null | undefined;
  return (
    typeof q?.x === 'number' &&
    typeof q.y === 'number' &&
    Number.isFinite(q.x) &&
    Number.isFinite(q.y)
  );
}

/** The overlay a handle is drawn by, which may be off: a square with the
 *  resize handles, a line's end with the line handles, any other with the
 *  kinds' own. */
const DRAWN_BY = {
  square: 'resizeHandles',
  end: 'lineHandles',
  plus: 'kindHandles',
  grip: 'kindHandles',
  up: 'kindHandles',
  down: 'kindHandles',
  left: 'kindHandles',
  right: 'kindHandles',
} as const;

/**
 * The handles shown now: those each selected node's or line's kind gives
 * for it, then those of the node under the pointer, `hovered`, when it is
 * not selected. None in a read-only editor or with nothing drawn, and
 * none of an overlay that is off. A handle is left out when it is not one
 * thing (it has both `run` and `grip`, or neither), has no place, has no
 * word of its kind's to say, since a handle a screen reader cannot name
 * is not offered to anyone, or is the grip of a move that needs a switch
 * the host turned off. Of the library's own kinds a button is shown only
 * where the host gives the kind.
 */
export function shownHandles(
  ctx: GestureContext,
  hovered: Id | null
): readonly ShownHandle[] {
  const st = ctx.store.getState();
  const picture = ctx.picture();
  if (!picture || st.policy?.readOnly) return NONE;
  const things: { id: Id; selected: boolean; hovered: boolean }[] = [];
  if (st.selection.length <= MOST_THINGS)
    for (const id of st.selection)
      things.push({ id, selected: true, hovered: id === hovered });
  if (hovered !== null && !st.selection.includes(hovered))
    things.push({ id: hovered, selected: false, hovered: true });
  if (things.length === 0) return NONE;
  const zoom = ctx.view.zoom();
  const units = new Map<string, KindContext | undefined>();
  const out: ShownHandle[] = [];
  for (const thing of things) {
    const found = lookup(st.doc, thing.id)?.kind;
    if (found !== 'node' && found !== 'edge') continue;
    const place = kindPlaceOf(ctx, st.doc, thing.id);
    const kind = place?.kind;
    if (!place || typeof kind?.handles !== 'function') continue;
    const key = `${kind.name} ${place.region ?? ''}`;
    if (!units.has(key)) units.set(key, kindContext(ctx, place, st.doc));
    const unit = units.get(key);
    const points = found === 'edge' ? unit?.lines.get(thing.id) : undefined;
    const box =
      found === 'edge' ? points && round(points) : unit?.boxes.get(thing.id);
    if (!unit || !box) continue;
    let given: readonly KindHandle[];
    try {
      given = kind.handles(unit, {
        ...thing,
        box,
        ...(points ? { points } : {}),
      });
    } catch {
      continue;
    }
    if (!Array.isArray(given)) continue;
    const seen = new Set<string>();
    for (const h of given as readonly KindHandle[]) {
      if (!h || typeof h.name !== 'string' || seen.has(h.name)) continue;
      if (!finite(h.at) || (h.run === undefined) === (h.grip === undefined))
        continue;
      const glyph = h.glyph ?? (h.run !== undefined ? 'plus' : 'grip');
      if (!ctx.shows(DRAWN_BY[glyph] ?? 'kindHandles')) continue;
      // One of the library's own kinds shows its buttons when the host
      // gives it.
      if (h.run !== undefined && !place.given) continue;
      // The grip of a move that needs a switch that is off.
      if (h.grip !== undefined) {
        const moves = Object.values(kind.editing?.moves ?? {});
        const needs = moves.find(m => m.grip === h.grip)?.needs;
        if (needs?.some(a => !ctx.allows(a as Ability))) continue;
      }
      // A button with no word of the kind's that runs a command the
      // editor names is called by that command's name.
      const word =
        unit.words[h.label ?? h.name] ??
        (typeof h.run === 'string' && !kind.commands?.[h.run]
          ? (ctx.labels().commands as Record<string, string | undefined>)[h.run]
          : undefined);
      if (typeof word !== 'string' || word.trim() === '') {
        const told = `${kind.name} ${h.label ?? h.name}`;
        if (!TOLD.has(told)) {
          TOLD.add(told);
          console.warn(
            `drawsmith: ${kind.name}: the handle "${h.name}" is not shown, because the kind has no word "${h.label ?? h.name}" to name it by.`
          );
        }
        continue;
      }
      seen.add(h.name);
      const off = finite(h.offset) ? h.offset : { x: 0, y: 0 };
      out.push({
        mark: {
          id: thing.id,
          name: h.name,
          x: h.at.x + off.x / zoom,
          y: h.at.y + off.y / zoom,
          glyph,
          type: h.run !== undefined ? 'run' : 'grip',
          word,
          focused: false,
        },
        handle: h,
        place,
      });
    }
  }
  return out.length > 0 ? out : NONE;
}
